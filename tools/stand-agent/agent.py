"""Агент стенда: забирает заявку, гоняет vllm bench serve, отдаёт результат.

Контракт с бэкендом — docs/stand-api.md. Настройки — переменные окружения (см. load_config).
Запуск: python3 agent.py
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time
from typing import Mapping, Optional
import urllib.error
import urllib.parse
import urllib.request

# Поддержка импорта общего ядра stand_common как из репозитория, так и внутри контейнера (/app)
_THIS_DIR = Path(__file__).resolve().parent
_TOOLS_DIR = _THIS_DIR.parent
for _candidate in (str(_THIS_DIR), str(_TOOLS_DIR)):
    if _candidate not in sys.path:
        sys.path.insert(0, _candidate)

from stand_common.bench_core import (
    bench_json_to_result_payload,
    build_vllm_bench_command,
    discover_openai_models,
    measure_http_rtt_ms,
    now_iso,
    run_interruptible_command,
    sample_local_gpu_telemetry,
)

try:
    from prometheus_client import Counter, Gauge, Histogram, start_http_server
except ImportError:
    class _NoOpMetric:
        """No-op shim when prometheus_client is not installed on bare GPU hosts."""

        def __init__(self, *args, **kwargs):
            pass

        def labels(self, *args, **kwargs):
            return self

        def inc(self, *args, **kwargs):
            pass

        def observe(self, *args, **kwargs):
            pass

        def set_to_current_time(self, *args, **kwargs):
            pass

        def set(self, *args, **kwargs):
            pass

    Counter = Gauge = Histogram = _NoOpMetric

    def start_http_server(*args, **kwargs):
        pass


# --- Метрики агента для Prometheus -------------------------------------------

JOBS = Counter("stand_agent_jobs_total", "Заявки, обработанные агентом", ["status"])
RUN_SECONDS = Histogram(
    "stand_agent_run_duration_seconds",
    "Длительность прогона",
    buckets=[10, 30, 60, 120, 300, 600, 900],
)
LAST_SUCCESS = Gauge(
    "stand_agent_last_success_timestamp_seconds",
    "Время последнего успешного прогона",
)


@dataclass(frozen=True)
class AgentConfig:
    """Конфигурация агента стенда, загруженная из переменных окружения."""

    api_url: str
    agent_token: str
    engine_url: Optional[str]
    simulators: dict[str, dict[str, str]]
    tokenizer: Optional[str]
    sync_models: bool
    agent_version: str
    runtime: str
    runtime_version: str
    poll_seconds: int
    heartbeat_seconds: int
    run_timeout: int
    num_warmups: int
    metrics_port: int


def _parse_bool(raw: Optional[str], default: bool) -> bool:
    if raw is None or not raw.strip():
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


def _parse_int(raw: Optional[str], default: int) -> int:
    if raw is None or not raw.strip():
        return default
    return int(raw.strip())


def load_config(environ: Optional[Mapping[str, str]] = None) -> AgentConfig:
    """Загружает конфигурацию агента из переменных окружения без побочных эффектов при импорте."""
    env = os.environ if environ is None else environ
    api_url = env["API_URL"].rstrip("/")
    agent_token = env["AGENT_TOKEN"]
    engine_url = env.get("ENGINE_URL", "").strip().rstrip("/") or None

    if engine_url is not None:
        simulators: dict[str, dict[str, str]] = {}
    else:
        simulators_path = env.get("SIMULATORS_FILE") or "/config/simulators.json"
        with open(simulators_path, encoding="utf-8") as file:
            simulators = json.load(file)

    tokenizer = env.get("TOKENIZER", "").strip() or None
    sync_models = _parse_bool(env.get("SYNC_MODELS"), default=(engine_url is not None))
    agent_version = env.get("AGENT_VERSION", "1.1.0")
    runtime = env.get("RUNTIME") or ("vLLM" if engine_url is not None else "llm-d-inference-sim")
    raw_runtime_version = env.get("RUNTIME_VERSION")
    if raw_runtime_version is None:
        runtime_version = "" if engine_url is not None else "v1.2.0"
    else:
        runtime_version = raw_runtime_version

    poll_seconds = _parse_int(env.get("POLL_SECONDS"), 10)
    heartbeat_seconds = _parse_int(env.get("HEARTBEAT_SECONDS"), poll_seconds)
    run_timeout = _parse_int(env.get("RUN_TIMEOUT"), 900)
    num_warmups = _parse_int(env.get("NUM_WARMUPS"), 16)
    metrics_port = _parse_int(env.get("METRICS_PORT"), 9100)

    return AgentConfig(
        api_url=api_url,
        agent_token=agent_token,
        engine_url=engine_url,
        simulators=simulators,
        tokenizer=tokenizer,
        sync_models=sync_models,
        agent_version=agent_version,
        runtime=runtime,
        runtime_version=runtime_version,
        poll_seconds=poll_seconds,
        heartbeat_seconds=heartbeat_seconds,
        run_timeout=run_timeout,
        num_warmups=num_warmups,
        metrics_port=metrics_port,
    )


def log(message: str) -> None:
    print(f"{datetime.now():%H:%M:%S} {message}", flush=True)


# --- Разговор с бэкендом и движком -------------------------------------------

def api(method: str, path: str, body=None, config: Optional[AgentConfig] = None):
    """Запрос к API бэкенда. Возвращает (код ответа, тело как dict или None)."""
    if config is None:
        raise ValueError("config is required")
    data = json.dumps(body, ensure_ascii=False).encode() if body is not None else None
    request = urllib.request.Request(config.api_url + path, data=data, method=method)
    request.add_header("Authorization", f"Bearer {config.agent_token}")
    if data is not None:
        request.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            raw = response.read()
            if not raw:
                return response.status, None
            try:
                return response.status, json.loads(raw)
            except ValueError:
                return response.status, None
    except urllib.error.HTTPError as error:
        return error.code, None


def discover_engine_models(engine_url: Optional[str], timeout: int = 10) -> list[str]:
    """Опрашивает OpenAI-совместимый GET /v1/models и возвращает список id моделей."""
    return discover_openai_models(engine_url, timeout=timeout)


def resolve_target(
    hf_id: Optional[str],
    config: AgentConfig,
    discovered_models: Optional[list[str]] = None,
) -> tuple[str, str]:
    """Возвращает (base_url, tokenizer) для модели из ENGINE_URL или SIMULATORS_FILE."""
    if not hf_id:
        raise ValueError("в заявке не указан hfId модели")

    if config.engine_url is not None:
        models = (
            discover_engine_models(config.engine_url)
            if discovered_models is None
            else discovered_models
        )
        if not models:
            raise ValueError(
                f"движок {config.engine_url} не вернул ни одной модели в /v1/models; "
                f"требуется {hf_id}"
            )
        if hf_id not in models:
            raise ValueError(
                f"модель не развёрнута на движке {config.engine_url}: {hf_id} "
                f"(доступны: {', '.join(models)})"
            )
        return config.engine_url, config.tokenizer or hf_id

    simulator = config.simulators.get(hf_id)
    if simulator is None:
        raise ValueError(f"модель не развёрнута на стенде: {hf_id}")
    return simulator["baseUrl"], simulator["tokenizer"]


def available_model_hf_ids(config: AgentConfig) -> list[str]:
    if config.engine_url is not None:
        return discover_engine_models(config.engine_url)
    return list(config.simulators.keys())


def next_job_path(model_hf_ids: Optional[list[str]] = None) -> str:
    cleaned = [m.strip() for m in (model_hf_ids or []) if m and m.strip()]
    if not cleaned:
        return "/stand/jobs/next"
    query = urllib.parse.urlencode([("model", m) for m in cleaned])
    return f"/stand/jobs/next?{query}"


def send_heartbeat(
    config: AgentConfig,
    model_hf_ids: Optional[list[str]] = None,
    active_job_id: Optional[int] = None,
):
    """Отправляет heartbeat агента и список доступных моделей на бэкенд."""
    if model_hf_ids is None:
        model_hf_ids = available_model_hf_ids(config)

    payload = {
        "runtime": config.runtime,
        "runtimeVersion": config.runtime_version,
        "agentVersion": config.agent_version,
        "modelHfIds": list(model_hf_ids),
        "syncModels": config.sync_models,
    }
    if active_job_id is not None:
        payload["activeJobId"] = active_job_id
    try:
        code, body = api("POST", "/stands/agent/heartbeat", payload, config=config)
    except (urllib.error.URLError, OSError) as error:
        log(f"heartbeat не отправлен: {error}")
        return None, None
    if code not in (200, 204):
        log(f"heartbeat ответил кодом {code}")
    return code, body


def send_fail(job_id, error: str, log_tail: Optional[str] = None, config: Optional[AgentConfig] = None):
    try:
        code, _ = api(
            "POST",
            f"/stand/jobs/{job_id}/fail",
            {"error": error, "log": log_tail},
            config=config,
        )
    except (urllib.error.URLError, OSError) as api_error:
        log(f"заявка {job_id}: не удалось отправить ошибку «{error}»: {api_error}")
        return
    log(f"заявка {job_id}: ошибка «{error}», сервер ответил {code}")
    JOBS.labels(status="failed").inc()


# --- Прогон ------------------------------------------------------------------

def build_command(
    job: dict,
    base_url: str,
    tokenizer: str,
    result_dir: str,
    num_warmups: int = 16,
) -> list[str]:
    return build_vllm_bench_command(
        job=job,
        base_url=base_url,
        tokenizer=tokenizer,
        result_dir=result_dir,
        num_warmups=num_warmups,
    )


def to_contract(
    bench: dict,
    command: list[str],
    started_at: str,
    finished_at: str,
    config: AgentConfig,
    network_rtt_ms: Optional[float] = None,
    telemetry: Optional[dict[str, Optional[float]]] = None,
) -> dict:
    return bench_json_to_result_payload(
        bench=bench,
        command=command,
        started_at=started_at,
        finished_at=finished_at,
        runtime=config.runtime,
        runtime_version=config.runtime_version,
        num_warmups=config.num_warmups,
        execution_mode="AGENT",
        network_rtt_ms=network_rtt_ms,
        telemetry=telemetry,
    )


def run_job(job: dict, config: AgentConfig, live_interruptible: bool = False) -> None:
    job_id = job["id"]
    hf_id = job["variant"]["model"].get("hfId")
    try:
        base_url, tokenizer = resolve_target(hf_id, config)
    except ValueError as error:
        return send_fail(job_id, str(error), config=config)

    rtt_ms = measure_http_rtt_ms(base_url, samples=2, timeout=3) if live_interruptible else None
    telemetry_samples: list[dict[str, float]] = []
    cancel_requested = threading.Event()
    stop_bg = threading.Event()
    bg_thread: Optional[threading.Thread] = None

    if live_interruptible:
        def _active_heartbeat_and_telemetry() -> None:
            interval = min(5.0, float(max(1, config.heartbeat_seconds)))
            while not stop_bg.wait(interval):
                _, hb_body = send_heartbeat(config, active_job_id=job_id)
                if isinstance(hb_body, dict) and job_id in (hb_body.get("cancelJobIds") or []):
                    cancel_requested.set()
                    return
                sample = sample_local_gpu_telemetry()
                if sample:
                    telemetry_samples.append(sample)

        bg_thread = threading.Thread(target=_active_heartbeat_and_telemetry, daemon=True)
        bg_thread.start()

    try:
        with tempfile.TemporaryDirectory() as result_dir:
            command = build_command(
                job,
                base_url=base_url,
                tokenizer=tokenizer,
                result_dir=result_dir,
                num_warmups=config.num_warmups,
            )
            log(f"заявка {job_id}: запускаю {' '.join(command)}")
            started_at, start = now_iso(), time.monotonic()
            if live_interruptible:
                outcome = run_interruptible_command(
                    command=command,
                    env=dict(os.environ),
                    timeout=config.run_timeout,
                    should_cancel=cancel_requested.is_set,
                )
                RUN_SECONDS.observe(outcome.duration_s)
                if outcome.cancelled:
                    return send_fail(job_id, "Тест остановлен пользователем", config=config)
                if outcome.timed_out:
                    return send_fail(
                        job_id,
                        f"таймаут: прогон дольше {config.run_timeout // 60} минут",
                        config=config,
                    )
                if outcome.returncode != 0:
                    return send_fail(
                        job_id,
                        f"vllm bench завершился с кодом {outcome.returncode}",
                        outcome.stderr[-10000:],
                        config=config,
                    )
            else:
                try:
                    process = subprocess.run(
                        command,
                        capture_output=True,
                        text=True,
                        timeout=config.run_timeout,
                    )
                except subprocess.TimeoutExpired:
                    return send_fail(
                        job_id,
                        f"таймаут: прогон дольше {config.run_timeout // 60} минут",
                        config=config,
                    )
                RUN_SECONDS.observe(time.monotonic() - start)

                if process.returncode != 0:
                    return send_fail(
                        job_id,
                        f"vllm bench завершился с кодом {process.returncode}",
                        process.stderr[-10000:],
                        config=config,
                    )
            with open(os.path.join(result_dir, "result.json"), encoding="utf-8") as file:
                bench = json.load(file)
    finally:
        stop_bg.set()
        if bg_thread is not None:
            bg_thread.join(timeout=2.0)

    if bench["completed"] == 0:
        return send_fail(
            job_id,
            f"ни один запрос не выполнен, ошибок: {bench['failed']}",
            config=config,
        )

    telemetry = None
    if telemetry_samples:
        vrams = [s["peakVramGb"] for s in telemetry_samples if "peakVramGb" in s]
        utils = [s["gpuUtilizationPct"] for s in telemetry_samples if "gpuUtilizationPct" in s]
        powers = [s["gpuPowerWatts"] for s in telemetry_samples if "gpuPowerWatts" in s]
        telemetry = {
            **({"peakVramGb": round(max(vrams), 2)} if vrams else {}),
            **({"gpuUtilizationPct": round(sum(utils) / len(utils), 2)} if utils else {}),
            **({"gpuPowerWatts": round(sum(powers) / len(powers), 2)} if powers else {}),
        } or None
    else:
        telemetry = sample_local_gpu_telemetry()

    result = to_contract(
        bench,
        command,
        started_at,
        now_iso(),
        config,
        network_rtt_ms=rtt_ms,
        telemetry=telemetry,
    )
    try:
        code, body = api("POST", f"/stand/jobs/{job_id}/result", result, config=config)
    except (urllib.error.URLError, OSError) as error:
        log(f"заявка {job_id}: не удалось отправить результат: {error}")
        return
    log(
        f"заявка {job_id}: TTFT p50 {result['metrics']['ttftMs']['p50']:.1f} ms, "
        f"TPOT p50 {result['metrics']['tpotMs']['p50']:.2f} ms, сервер ответил {code} {body}"
    )
    if code == 200:
        JOBS.labels(status="done").inc()
        LAST_SUCCESS.set_to_current_time()


# --- Главный цикл ------------------------------------------------------------

def main() -> None:
    config = load_config()
    start_http_server(config.metrics_port)
    target_desc = (
        f"ENGINE_URL {config.engine_url}"
        if config.engine_url is not None
        else f"модели {list(config.simulators)}"
    )
    log(
        f"агент {config.agent_version} запущен: API {config.api_url}, "
        f"runtime={config.runtime}, {target_desc}, метрики на :{config.metrics_port}/metrics"
    )

    current_models = available_model_hf_ids(config)
    send_heartbeat(config, model_hf_ids=current_models)
    last_heartbeat = time.monotonic()

    while True:
        if time.monotonic() - last_heartbeat >= max(0.0, config.heartbeat_seconds - 0.5):
            current_models = available_model_hf_ids(config)
            send_heartbeat(config, model_hf_ids=current_models)
            last_heartbeat = time.monotonic()

        try:
            code, job = api("GET", next_job_path(current_models), config=config)
        except (urllib.error.URLError, OSError) as error:
            log(f"нет связи с API: {error}")
            code, job = None, None

        if code == 200 and job is not None:
            try:
                run_job(job, config, live_interruptible=True)
            except Exception as error:
                send_fail(job["id"], f"ошибка агента: {error}", config=config)
            continue

        if code not in (204, None):
            log(f"API ответил {code}")
        time.sleep(config.poll_seconds)


if __name__ == "__main__":
    main()
