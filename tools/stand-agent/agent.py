"""Агент стенда: забирает заявку, гоняет vllm bench serve, отдаёт результат.

Контракт с бэкендом — docs/stand-api.md. Настройки — переменные окружения (см. ниже).
Запуск: python3 agent.py
"""
import json
import os
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from importlib.metadata import version

from prometheus_client import Counter, Gauge, Histogram, start_http_server

# --- Настройки из окружения -------------------------------------------------

API_URL = os.environ["API_URL"]                 # http://backend.dev:8080/api
TOKEN = os.environ["AGENT_TOKEN"]               # из Secret
SIMULATORS = json.load(open(os.environ.get("SIMULATORS_FILE", "/config/simulators.json")))
POLL_SECONDS = int(os.environ.get("POLL_SECONDS", "10"))
RUN_TIMEOUT = int(os.environ.get("RUN_TIMEOUT", "900"))        # 15 минут
NUM_WARMUPS = int(os.environ.get("NUM_WARMUPS", "16"))
RUNTIME = os.environ.get("RUNTIME", "llm-d-inference-sim")
RUNTIME_VERSION = os.environ.get("RUNTIME_VERSION", "v1.2.0")
METRICS_PORT = int(os.environ.get("METRICS_PORT", "9100"))

# --- Метрики агента для Prometheus -------------------------------------------

JOBS = Counter("stand_agent_jobs_total", "Заявки, обработанные агентом", ["status"])
RUN_SECONDS = Histogram("stand_agent_run_duration_seconds", "Длительность прогона",
                        buckets=[10, 30, 60, 120, 300, 600, 900])
LAST_SUCCESS = Gauge("stand_agent_last_success_timestamp_seconds", "Время последнего успешного прогона")


def log(message):
    print(f"{datetime.now():%H:%M:%S} {message}", flush=True)


def now_iso():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


# --- Разговор с бэкендом -----------------------------------------------------

def api(method, path, body=None):
    """Запрос к API бэкенда. Возвращает (код ответа, тело как dict или None)."""
    data = json.dumps(body, ensure_ascii=False).encode() if body is not None else None
    request = urllib.request.Request(API_URL + path, data=data, method=method)
    request.add_header("Authorization", f"Bearer {TOKEN}")
    if data is not None:
        request.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            raw = response.read()
            return response.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as error:          # 4xx и 5xx
        return error.code, None


def send_fail(job_id, error, log_tail=None):
    code, _ = api("POST", f"/stand/jobs/{job_id}/fail", {"error": error, "log": log_tail})
    log(f"заявка {job_id}: ошибка «{error}», сервер ответил {code}")
    JOBS.labels(status="failed").inc()


# --- Прогон ------------------------------------------------------------------

def build_command(job, simulator, result_dir):
    """Собирает команду vllm bench serve из заявки."""
    load = job["load"]
    concurrency = load["concurrency"]
    rate = load["requestRate"]
    return [
        "vllm", "bench", "serve",
        "--backend", "openai-chat",
        "--endpoint", "/v1/chat/completions",
        "--base-url", simulator["baseUrl"],
        "--model", job["variant"]["model"]["hfId"],
        "--tokenizer", simulator["tokenizer"],
        "--dataset-name", "random",
        "--random-input-len", str(load["inputTokens"]),
        "--random-output-len", str(load["outputTokens"]),
        "--ignore-eos",
        "--max-concurrency", str(concurrency),
        "--request-rate", "inf" if rate is None else str(rate),
        "--num-prompts", str(max(200, 10 * concurrency)),
        "--num-warmups", str(NUM_WARMUPS),
        "--percentile-metrics", "ttft,tpot,itl,e2el",
        "--metric-percentiles", "50,90,95,99",
        "--save-result",
        "--result-dir", result_dir,
        "--result-filename", "result.json",
        "--metadata", f"job_id={job['id']}",
    ]


def to_contract(bench, command, started_at, finished_at):
    """Переводит JSON vllm bench в формат результата из docs/stand-api.md."""
    return {
        "metrics": {
            "ttftMs": {p: bench[f"{p}_ttft_ms"] for p in ("p50", "p90", "p99")},
            "tpotMs": {p: bench[f"{p}_tpot_ms"] for p in ("p50", "p90", "p99")},
            "itlP99Ms": bench.get("p99_itl_ms"),
            "e2eP99Ms": bench.get("p99_e2el_ms"),
            "outputThroughput": bench["output_throughput"],
            "requestThroughput": bench["request_throughput"],
            "completedRequests": bench["completed"],
            "failedRequests": bench["failed"],
            "durationS": bench["duration"],
        },
        "run": {
            "runtime": RUNTIME,
            "runtimeVersion": RUNTIME_VERSION,
            "tool": "vllm bench serve",
            "toolVersion": version("vllm"),
            "command": " ".join(command),
            "numPrompts": bench["num_prompts"],
            "numWarmups": NUM_WARMUPS,
            "startedAt": started_at,
            "finishedAt": finished_at,
        },
        # исходник без длинных списков по каждому запросу, чтобы тело было небольшим
        "raw": {k: v for k, v in bench.items() if not isinstance(v, list)},
    }


def run_job(job):
    job_id = job["id"]
    hf_id = job["variant"]["model"].get("hfId")
    simulator = SIMULATORS.get(hf_id)
    if simulator is None:
        return send_fail(job_id, f"модель не развёрнута на стенде: {hf_id}")

    with tempfile.TemporaryDirectory() as result_dir:
        command = build_command(job, simulator, result_dir)
        log(f"заявка {job_id}: запускаю {' '.join(command)}")
        started_at, start = now_iso(), time.monotonic()
        try:
            process = subprocess.run(command, capture_output=True, text=True, timeout=RUN_TIMEOUT)
        except subprocess.TimeoutExpired:
            return send_fail(job_id, f"таймаут: прогон дольше {RUN_TIMEOUT // 60} минут")
        RUN_SECONDS.observe(time.monotonic() - start)

        if process.returncode != 0:
            return send_fail(job_id, f"vllm bench завершился с кодом {process.returncode}",
                             process.stderr[-10000:])
        with open(os.path.join(result_dir, "result.json")) as file:
            bench = json.load(file)

    if bench["completed"] == 0:
        return send_fail(job_id, f"ни один запрос не выполнен, ошибок: {bench['failed']}")

    result = to_contract(bench, command, started_at, now_iso())
    code, body = api("POST", f"/stand/jobs/{job_id}/result", result)
    log(f"заявка {job_id}: TTFT p50 {result['metrics']['ttftMs']['p50']:.1f} ms, "
        f"TPOT p50 {result['metrics']['tpotMs']['p50']:.2f} ms, сервер ответил {code} {body}")
    if code == 200:
        JOBS.labels(status="done").inc()
        LAST_SUCCESS.set_to_current_time()


# --- Главный цикл ------------------------------------------------------------

def main():
    start_http_server(METRICS_PORT)
    log(f"агент запущен: API {API_URL}, модели {list(SIMULATORS)}, метрики на :{METRICS_PORT}/metrics")
    while True:
        try:
            code, job = api("GET", "/stand/jobs/next")
        except (urllib.error.URLError, OSError) as error:   # бэкенд недоступен
            log(f"нет связи с API: {error}")
            code = None
        if code == 200:
            try:
                run_job(job)
            except Exception as error:                       # что угодно непредвиденное
                send_fail(job["id"], f"ошибка агента: {error}")
            continue                                          # сразу спросить следующую
        if code not in (204, None):
            log(f"API ответил {code}")
        time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    main()
