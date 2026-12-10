"""Общие функции запуска vllm bench serve, замера RTT, телеметрии и формирования контракта результата."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from importlib.metadata import PackageNotFoundError, version
import json
import os
import signal
import statistics
import subprocess
import re
import threading
import time
from typing import Callable, Iterable, Optional
import urllib.error
import urllib.request


@dataclass(frozen=True)
class RunOutcome:
    returncode: int
    stdout: str
    stderr: str
    timed_out: bool = False
    cancelled: bool = False
    duration_s: float = 0.0



def bench_num_prompts(concurrency: int) -> int:
    """Сколько запросов слать в бенчмарке: по 5 на каждый параллельный поток, но не меньше 20.

    Раньше было max(200, 10 × c): при c=1 это 200 последовательных ответов — больше 15 минут
    на типичной 8–9B модели, и тест падал по таймауту.
    """
    return max(20, 5 * max(1, int(concurrency)))

def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def vllm_tool_version() -> str:
    try:
        return version("vllm")
    except PackageNotFoundError:
        return "unknown"


def redact_secrets(text: Optional[str], secrets: Iterable[Optional[str]]) -> str:
    if not text:
        return ""
    out = text
    for secret in secrets:
        if secret and len(secret) >= 4:
            out = out.replace(secret, "***REDACTED***")
    return out


_TOKENIZER_PATTERNS = [
    "tokenizer*", "vocab*", "merges.txt", "special_tokens_map.json", "*.tiktoken", "*.model",
    "config.json", "generation_config.json",
]


def resolve_tokenizer(hf_id: Optional[str], fallback: Optional[str], work_dir: str, timeout_s: int = 90) -> tuple[str, bool]:
    """Токенизатор именно этой модели: длины запросов в токенах и TTFT/TPOT считаются честно.

    Качаем только файлы токенизатора (мегабайты) во временный каталог заявки. Если не вышло —
    закрытая модель без HF_TOKEN или нет сети — берём запасной (вшитый Qwen3) и сообщаем об этом.
    Возвращает (путь, точный ли токенизатор).
    """
    if not hf_id:
        return fallback or "", False
    target = os.path.join(work_dir, "tokenizer")
    script = (
        "import sys\n"
        "from huggingface_hub import snapshot_download\n"
        "snapshot_download(repo_id=sys.argv[1], local_dir=sys.argv[2], allow_patterns=sys.argv[3].split(','))\n"
    )
    try:
        proc = subprocess.run(
            ["python3", "-c", script, hf_id, target, ",".join(_TOKENIZER_PATTERNS)],
            capture_output=True,
            text=True,
            timeout=timeout_s,
        )
        if proc.returncode == 0 and os.path.isdir(target) and any(
            name.startswith(("tokenizer", "vocab")) or name.endswith((".model", ".tiktoken"))
            for name in os.listdir(target)
        ):
            return target, True
    except (subprocess.TimeoutExpired, OSError):
        pass
    return fallback or hf_id, False


def fetch_engine_version(base_url: Optional[str], api_key: Optional[str] = None, timeout: int = 5) -> Optional[str]:
    """Версия движка с самого стенда: vLLM отдаёт GET /version, SGLang — GET /get_server_info."""
    if not base_url:
        return None
    for path in ("/version", "/get_server_info"):
        request = urllib.request.Request(base_url.rstrip("/") + path, method="GET")
        if api_key:
            request.add_header("Authorization", f"Bearer {api_key}")
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                payload = json.loads(response.read() or b"{}")
        except (urllib.error.URLError, urllib.error.HTTPError, OSError, ValueError, TypeError):
            continue
        version = payload.get("version") if isinstance(payload, dict) else None
        if isinstance(version, str) and version.strip():
            return version.strip()[:50]
    return None


def discover_openai_models(
    base_url: Optional[str],
    api_key: Optional[str] = None,
    timeout: int = 10,
) -> list[str]:
    """Опрашивает OpenAI-совместимый GET /v1/models и возвращает список id моделей."""
    if not base_url:
        return []
    url = base_url.rstrip("/") + "/v1/models"
    request = urllib.request.Request(url, method="GET")
    if api_key:
        request.add_header("Authorization", f"Bearer {api_key}")
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            raw = response.read()
        payload = json.loads(raw) if raw else {}
    except (urllib.error.URLError, urllib.error.HTTPError, OSError, ValueError, TypeError):
        return []

    if not isinstance(payload, dict) or not isinstance(payload.get("data"), list):
        return []
    models: list[str] = []
    for item in payload["data"]:
        if isinstance(item, dict):
            model_id = item.get("id")
            if isinstance(model_id, str) and model_id:
                models.append(model_id)
    return models


# Очередь движка из Prometheus-метрик: vLLM и llm-d-inference-sim отдают их всегда, SGLang – с --enable-metrics
_ENGINE_LOAD_METRICS = {
    "vllm:num_requests_running": "running",
    "vllm:num_requests_waiting": "waiting",
    "sglang:num_running_reqs": "running",
    "sglang:num_queue_reqs": "waiting",
}


def parse_engine_load(text: str) -> Optional[dict[str, int]]:
    """Сколько запросов движок выполняет и держит в очереди – сумма по всем моделям.

    None – нужных метрик нет (не vLLM/SGLang или метрики выключены).
    """
    load = {"running": 0, "waiting": 0}
    found = False
    for line in text.splitlines():
        if not line or line.startswith("#"):
            continue
        name = line.split("{", 1)[0].split(" ", 1)[0]
        key = _ENGINE_LOAD_METRICS.get(name)
        if not key:
            continue
        try:
            load[key] += int(float(line.rsplit(" ", 1)[1]))
            found = True
        except (IndexError, ValueError):
            continue
    return load if found else None


def fetch_engine_load(
    base_url: Optional[str], api_key: Optional[str] = None, timeout: int = 5
) -> Optional[dict[str, int]]:
    """GET /metrics. None – метрики недоступны (закрыты прокси, выключены): проверку пропускаем."""
    if not base_url:
        return None
    request = urllib.request.Request(base_url.rstrip("/") + "/metrics", method="GET")
    if api_key:
        request.add_header("Authorization", f"Bearer {api_key}")
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            text = response.read(2_000_000).decode("utf-8", errors="replace")
    except (urllib.error.URLError, urllib.error.HTTPError, OSError, ValueError):
        return None
    return parse_engine_load(text)


def engine_busy_reason(
    base_url: Optional[str],
    api_key: Optional[str] = None,
    samples: int = 3,
    interval_s: float = 1.0,
) -> Optional[str]:
    """Перед тестом: движок уже занят чужими запросами – замер был бы занижен.

    Занят, только если запросы есть в каждом из замеров: одиночный запрос, который вот-вот
    закончится, не повод откладывать тест. По API видно только этот движок – чужую задачу
    на той же карте так не увидеть, это умеет лишь проверка по SSH.
    """
    seen: list[dict[str, int]] = []
    for index in range(max(1, samples)):
        if index:
            time.sleep(interval_s)
        load = fetch_engine_load(base_url, api_key)
        if load is None:
            return None
        if load["running"] + load["waiting"] == 0:
            return None
        seen.append(load)
    least = min(seen, key=lambda item: item["running"] + item["waiting"])
    return (
        f"движок уже обрабатывает чужие запросы: выполняется {least['running']}, "
        f"в очереди {least['waiting']}"
    )


def measure_http_rtt_ms(
    base_url: Optional[str],
    api_key: Optional[str] = None,
    samples: int = 3,
    timeout: int = 5,
) -> Optional[float]:
    """Замеряет медианный сетевой HTTP RTT (мс) до /v1/models перед стартом бенчмарка."""
    if not base_url:
        return None
    url = base_url.rstrip("/") + "/v1/models"
    measurements: list[float] = []
    for _ in range(max(1, samples)):
        request = urllib.request.Request(url, method="GET")
        if api_key:
            request.add_header("Authorization", f"Bearer {api_key}")
        start = time.perf_counter()
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                response.read(256)
            measurements.append((time.perf_counter() - start) * 1000.0)
        except (urllib.error.URLError, urllib.error.HTTPError, OSError):
            continue
    if not measurements:
        return None
    return round(statistics.median(measurements), 2)


def sample_local_gpu_telemetry() -> Optional[dict[str, float]]:
    """Снимает мгновенную локальную телеметрию GPU через nvidia-smi, если доступна."""
    import shutil
    if shutil.which("nvidia-smi") is None:
        return None
    try:
        proc = subprocess.run(
            [
                "nvidia-smi",
                "--query-gpu=memory.used,utilization.gpu,power.draw",
                "--format=csv,noheader,nounits",
            ],
            capture_output=True,
            text=True,
            timeout=5,
        )
    except Exception:
        return None
    if proc.returncode != 0 or not proc.stdout.strip():
        return None
    return parse_nvidia_smi_csv(proc.stdout)


def parse_nvidia_smi_csv(stdout: str) -> Optional[dict[str, float]]:
    vram_mib: list[float] = []
    utils: list[float] = []
    powers: list[float] = []
    for raw_line in stdout.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        parts = [p.strip() for p in line.split(",")]
        if len(parts) < 3:
            continue
        try:
            vram_mib.append(float(parts[0]))
        except ValueError:
            pass
        try:
            utils.append(float(parts[1]))
        except ValueError:
            pass
        try:
            p = float(parts[2])
            if p > 0:
                powers.append(p)
        except ValueError:
            pass
    result: dict[str, float] = {}
    if vram_mib:
        result["peakVramGb"] = round(sum(vram_mib) / 1024.0, 2)
    if utils:
        result["gpuUtilizationPct"] = round(sum(utils) / len(utils), 2)
    if powers:
        result["gpuPowerWatts"] = round(sum(powers), 2)
    return result or None


def build_vllm_bench_command(
    job: dict,
    base_url: str,
    tokenizer: str,
    result_dir: str,
    num_warmups: int = 16,
) -> list[str]:
    """Собирает команду vllm bench serve из заявки, целевого URL и токенизатора."""
    load = job["load"]
    concurrency = load["concurrency"]
    rate = load.get("requestRate")
    return [
        "vllm", "bench", "serve",
        "--backend", "openai-chat",
        "--endpoint", "/v1/chat/completions",
        "--base-url", base_url,
        "--model", job["variant"]["model"]["hfId"],
        "--tokenizer", tokenizer,
        "--dataset-name", "random",
        "--random-input-len", str(load["inputTokens"]),
        "--random-output-len", str(load["outputTokens"]),
        "--ignore-eos",
        "--max-concurrency", str(concurrency),
        "--request-rate", "inf" if rate is None else str(rate),
        "--num-prompts", str(bench_num_prompts(concurrency)),
        "--num-warmups", str(num_warmups),
        "--percentile-metrics", "ttft,tpot,itl,e2el",
        "--metric-percentiles", "50,90,95,99",
        "--save-result",
        "--result-dir", result_dir,
        "--result-filename", "result.json",
        "--metadata", f"job_id={job['id']}",
    ]


def stop_process_group(proc: subprocess.Popen, grace_seconds: float = 3.0) -> None:
    if proc.poll() is not None:
        return
    try:
        os.killpg(proc.pid, signal.SIGTERM)
    except ProcessLookupError:
        return
    deadline = time.monotonic() + grace_seconds
    while time.monotonic() < deadline:
        if proc.poll() is not None:
            return
        time.sleep(0.1)
    try:
        os.killpg(proc.pid, signal.SIGKILL)
    except ProcessLookupError:
        pass


_TQDM_PROGRESS_RE = re.compile(r"(\d+)/(\d+) \[")


def parse_bench_progress(text: str) -> Optional[tuple[int, int]]:
    """Последнее «выполнено/всего» из полосы прогресса tqdm, которую печатает vllm bench."""
    matches = _TQDM_PROGRESS_RE.findall(text[-4000:])
    if not matches:
        return None
    done, total = (int(x) for x in matches[-1])
    return (done, total) if total > 0 else None


def run_interruptible_command(
    command: list[str],
    env: Optional[dict[str, str]] = None,
    timeout: int = 900,
    should_cancel: Optional[Callable[[], bool]] = None,
    on_tick: Optional[Callable[[float], None]] = None,
    tick_interval_s: float = 2.0,
    on_progress: Optional[Callable[[int, int], None]] = None,
) -> RunOutcome:
    """Запускает процесс в отдельной группе процессов с поддержкой отмены и таймаута.

    stdout и stderr читаются фоновыми потоками по мере вывода: так буфер канала не переполняется,
    а из полосы tqdm в stderr берём реальный прогресс бенчмарка (on_progress).
    """
    start = time.monotonic()
    deadline = start + timeout
    next_tick = start + tick_interval_s
    proc = subprocess.Popen(
        command,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        start_new_session=True,
        env=env,
    )
    out_chunks: list[str] = []
    err_chunks: list[str] = []

    def _drain(stream, sink: list[str]) -> None:
        # os.read отдаёт то, что уже есть в канале, не дожидаясь полного буфера —
        # иначе полоса прогресса tqdm доходила бы только в конце
        fd = stream.fileno()
        try:
            while True:
                chunk = os.read(fd, 4096)
                if not chunk:
                    break
                sink.append(chunk.decode("utf-8", errors="replace"))
        except (OSError, ValueError):
            pass

    readers = [
        threading.Thread(target=_drain, args=(proc.stdout, out_chunks), daemon=True),
        threading.Thread(target=_drain, args=(proc.stderr, err_chunks), daemon=True),
    ]
    for reader in readers:
        reader.start()

    cancelled = False
    timed_out = False
    last_progress: Optional[tuple[int, int]] = None
    while proc.poll() is None:
        now = time.monotonic()
        if now >= deadline:
            timed_out = True
            stop_process_group(proc)
            break
        if should_cancel is not None and should_cancel():
            cancelled = True
            stop_process_group(proc)
            break
        if on_progress is not None:
            progress = parse_bench_progress("".join(err_chunks[-16:]))
            if progress is not None and progress != last_progress:
                last_progress = progress
                on_progress(*progress)
        if on_tick is not None and now >= next_tick:
            on_tick(now - start)
            next_tick = now + tick_interval_s
        time.sleep(0.25)

    try:
        proc.wait(timeout=10)
    except subprocess.TimeoutExpired:
        stop_process_group(proc, grace_seconds=1.0)
        proc.wait()
    for reader in readers:
        reader.join(timeout=5)
    duration_s = time.monotonic() - start
    return RunOutcome(
        returncode=proc.returncode if proc.returncode is not None else -1,
        stdout="".join(out_chunks),
        stderr="".join(err_chunks),
        timed_out=timed_out,
        cancelled=cancelled,
        duration_s=duration_s,
    )


def _positive_or_none(value) -> Optional[float]:
    if value is None:
        return None
    try:
        num = float(value)
        return num if num > 0 else None
    except (TypeError, ValueError):
        return None


def _optional_percentiles(bench: dict, metric_suffix: str) -> Optional[dict[str, float]]:
    out: dict[str, float] = {}
    for p in ("p50", "p90", "p99"):
        val = _positive_or_none(bench.get(f"{p}_{metric_suffix}"))
        if val is not None:
            out[p] = val
    return out or None


def bench_json_to_result_payload(
    bench: dict,
    command: list[str],
    started_at: str,
    finished_at: str,
    runtime: str,
    runtime_version: str,
    num_warmups: int,
    execution_mode: Optional[str] = None,
    network_rtt_ms: Optional[float] = None,
    telemetry: Optional[dict[str, Optional[float]]] = None,
    tool: str = "vllm bench serve",
    tool_version: Optional[str] = None,
) -> dict:
    """Переводит JSON от vllm bench serve (или приведённый к нему отчёт GuideLLM) в контракт результата бэкенда."""
    completed = int(bench["completed"])
    num_prompts = int(bench["num_prompts"])
    failed = int(bench.get("failed", max(0, num_prompts - completed)))
    total = completed + failed
    success_rate = round((completed * 100.0) / total, 2) if total > 0 else None

    itl_percentiles = _optional_percentiles(bench, "itl_ms")
    e2e_percentiles = _optional_percentiles(bench, "e2el_ms")

    metrics: dict = {
        "ttftMs": {p: bench[f"{p}_ttft_ms"] for p in ("p50", "p90", "p99")},
        "tpotMs": {p: bench[f"{p}_tpot_ms"] for p in ("p50", "p90", "p99")},
        "itlP99Ms": _positive_or_none(bench.get("p99_itl_ms")),
        "e2eP99Ms": _positive_or_none(bench.get("p99_e2el_ms")),
        "outputThroughput": bench["output_throughput"],
        "requestThroughput": bench["request_throughput"],
        "completedRequests": completed,
        "failedRequests": failed,
        "successRate": success_rate,
        "durationS": bench["duration"],
    }
    if itl_percentiles is not None:
        metrics["itlMs"] = itl_percentiles
    if e2e_percentiles is not None:
        metrics["e2eMs"] = e2e_percentiles

    telemetry_payload: dict[str, float] = {}
    if telemetry:
        if _positive_or_none(telemetry.get("peakVramGb")) is not None:
            telemetry_payload["peakVramGb"] = float(telemetry["peakVramGb"])
        if telemetry.get("gpuUtilizationPct") is not None:
            util = float(telemetry["gpuUtilizationPct"])
            if 0.0 <= util <= 100.0:
                telemetry_payload["gpuUtilizationPct"] = util
        if _positive_or_none(telemetry.get("gpuPowerWatts")) is not None:
            telemetry_payload["gpuPowerWatts"] = float(telemetry["gpuPowerWatts"])
    if network_rtt_ms is not None and network_rtt_ms >= 0:
        telemetry_payload["networkRttMs"] = round(float(network_rtt_ms), 2)

    payload: dict = {
        "metrics": metrics,
        "run": {
            "runtime": runtime,
            "runtimeVersion": runtime_version,
            "tool": tool,
            "toolVersion": tool_version or vllm_tool_version(),
            "command": " ".join(command),
            "numPrompts": num_prompts,
            "numWarmups": num_warmups,
            "startedAt": started_at,
            "finishedAt": finished_at,
        },
        "raw": {k: v for k, v in bench.items() if not isinstance(v, list)},
    }
    if telemetry_payload:
        payload["telemetry"] = telemetry_payload
    if execution_mode:
        payload["executionMode"] = execution_mode
    return payload


# Чем мерить – выбирают в заявке. Без поля – vllm bench, как было до появления выбора
BENCH_TOOL_VLLM = "VLLM_BENCH"
BENCH_TOOL_GUIDELLM = "GUIDELLM"


def job_bench_tool(job: dict) -> str:
    return (job.get("benchTool") or BENCH_TOOL_VLLM).strip().upper()


def build_bench_command(
    job: dict,
    base_url: str,
    tokenizer: str,
    result_dir: str,
    num_warmups: int = 16,
    api_key: Optional[str] = None,
) -> list[str]:
    """Команда замера выбранным в заявке инструментом."""
    if job_bench_tool(job) == BENCH_TOOL_GUIDELLM:
        from .guidellm_core import build_guidellm_command

        return build_guidellm_command(
            job=job,
            base_url=base_url,
            tokenizer=tokenizer,
            result_dir=result_dir,
            num_prompts=bench_num_prompts(job["load"]["concurrency"]),
            num_warmups=num_warmups,
            api_key=api_key,
        )
    return build_vllm_bench_command(
        job=job, base_url=base_url, tokenizer=tokenizer, result_dir=result_dir, num_warmups=num_warmups
    )


def read_bench_result(job: dict, result_dir: str) -> dict:
    """Результат замера в форме JSON от vllm bench serve – для обоих инструментов."""
    if job_bench_tool(job) == BENCH_TOOL_GUIDELLM:
        from .guidellm_core import RESULT_FILE, guidellm_report_to_bench

        with open(os.path.join(result_dir, RESULT_FILE), encoding="utf-8") as f:
            report = json.load(f)
        return guidellm_report_to_bench(report, bench_num_prompts(job["load"]["concurrency"]))
    with open(os.path.join(result_dir, "result.json"), encoding="utf-8") as f:
        return json.load(f)


def bench_tool_info(job: dict) -> tuple[str, str]:
    """Название и версия инструмента – пишутся в тест."""
    if job_bench_tool(job) == BENCH_TOOL_GUIDELLM:
        from .guidellm_core import guidellm_version

        return "guidellm", guidellm_version()
    return "vllm bench serve", vllm_tool_version()
