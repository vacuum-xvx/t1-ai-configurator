"""Benchmark Worker: централизованный сервис выполнения бенчмарков без агента (SSH Executor + HTTP Executor).

Запуск: python3 worker.py
Метрики и пробы: http://0.0.0.0:${METRICS_PORT:-9101} (/metrics, /health/live, /health/ready)
"""
from __future__ import annotations

from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import signal
import socket
import sys
import threading
import time
from typing import Mapping, Optional
import urllib.error
import urllib.parse
import urllib.request

# Поддержка импорта stand_common и локально из tools/, и в образе (/app)
_THIS_DIR = Path(__file__).resolve().parent
_TOOLS_DIR = _THIS_DIR.parent
for _candidate in (str(_THIS_DIR), str(_TOOLS_DIR)):
    if _candidate not in sys.path:
        sys.path.insert(0, _candidate)

from http_executor import execute_http_job
from ssh_executor import execute_ssh_job, execute_stand_task, hf_token
from stand_common.tunnel_manager import TunnelManager

try:
    from prometheus_client import CONTENT_TYPE_LATEST, Counter, Gauge, Histogram, generate_latest
except ImportError:
    CONTENT_TYPE_LATEST = "text/plain; version=0.0.4; charset=utf-8"

    class _NoOpMetric:
        def __init__(self, *args, **kwargs):
            pass

        def labels(self, *args, **kwargs):
            return self

        def inc(self, *args, **kwargs):
            pass

        def dec(self, *args, **kwargs):
            pass

        def set(self, *args, **kwargs):
            pass

        def observe(self, *args, **kwargs):
            pass

    Counter = Gauge = Histogram = _NoOpMetric

    def generate_latest():
        return b""


WORKER_JOBS = Counter(
    "benchmark_worker_jobs_total",
    "Заявки, обработанные Benchmark Worker",
    ["executor", "status"],
)
WORKER_ACTIVE_JOBS = Gauge(
    "benchmark_worker_active_jobs",
    "Текущее число выполняемых заявок на Benchmark Worker",
)
WORKER_ACTIVE_TUNNELS = Gauge(
    "benchmark_worker_tunnels_active",
    "Количество активных SSH-туннелей Benchmark Worker",
)
WORKER_RUN_SECONDS = Histogram(
    "benchmark_worker_run_duration_seconds",
    "Длительность выполнения бенчмарка на Benchmark Worker",
    buckets=[5, 15, 30, 60, 120, 300, 600, 900],
)


@dataclass(frozen=True)
class WorkerConfig:
    api_url: str
    worker_token: str
    worker_id: str
    max_concurrent_jobs: int
    poll_seconds: float
    run_timeout: int
    num_warmups: int
    metrics_port: int
    default_tokenizer: Optional[str]


def _parse_int(raw: Optional[str], default: int) -> int:
    if raw is None or not raw.strip():
        return default
    return int(raw.strip())


def _parse_float(raw: Optional[str], default: float) -> float:
    if raw is None or not raw.strip():
        return default
    return float(raw.strip())


def load_config(environ: Optional[Mapping[str, str]] = None) -> WorkerConfig:
    env = os.environ if environ is None else environ
    api_url = env["API_URL"].rstrip("/")
    worker_token = env["WORKER_TOKEN"]
    worker_id = env.get("WORKER_ID", "").strip() or f"worker-{socket.gethostname()}-{os.getpid()}"
    return WorkerConfig(
        api_url=api_url,
        worker_token=worker_token,
        worker_id=worker_id,
        max_concurrent_jobs=max(1, _parse_int(env.get("WORKER_MAX_CONCURRENT_JOBS"), 2)),
        poll_seconds=max(0.5, _parse_float(env.get("POLL_SECONDS"), 3.0)),
        run_timeout=max(30, _parse_int(env.get("RUN_TIMEOUT"), 900)),
        num_warmups=max(0, _parse_int(env.get("NUM_WARMUPS"), 16)),
        metrics_port=_parse_int(env.get("METRICS_PORT"), 9101),
        default_tokenizer=env.get("DEFAULT_TOKENIZER", "").strip() or None,
    )


def log_json(level: str, message: str, **extra) -> None:
    record = {
        "timestamp": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "level": level,
        "logger": "benchmark-worker",
        "message": message,
        **{k: v for k, v in extra.items() if v is not None},
    }
    print(json.dumps(record, ensure_ascii=False), flush=True)


def api_call(config: WorkerConfig, method: str, path: str, body=None, timeout: int = 30):
    data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None
    req = urllib.request.Request(config.api_url + path, data=data, method=method)
    req.add_header("Authorization", f"Bearer {config.worker_token}")
    if data is not None:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read()
            if not raw:
                return resp.status, None
            try:
                return resp.status, json.loads(raw)
            except ValueError:
                return resp.status, None
    except urllib.error.HTTPError as err:
        return err.code, None


def api_call_with_retry(config: WorkerConfig, method: str, path: str, body=None, attempts: int = 6):
    """Отправка результата/ошибки с повторами: бэкенд может перезапускаться при деплое,
    а потерянный результат теста — это потерянные минуты аренды GPU."""
    delay = 2.0
    code, resp = None, None
    for attempt in range(1, attempts + 1):
        try:
            code, resp = api_call(config, method, path, body)
            # 4xx (кроме 408/429) повторять бессмысленно — заявку уже закрыли или она чужая
            if code is not None and (code < 500 and code not in (408, 429)):
                return code, resp
        except (urllib.error.URLError, OSError) as err:
            log_json("WARN", "Бэкенд недоступен, повторим отправку", path=path, attempt=attempt, error=str(err))
        time.sleep(delay)
        delay = min(delay * 2, 30.0)
    return code, resp


class WorkerRuntime:
    """Основной контроллер цикла опроса, пула потоков, проб и graceful shutdown."""

    def __init__(self, config: WorkerConfig):
        self.config = config
        self.shutdown_event = threading.Event()
        self.tunnel_manager = TunnelManager(on_change=lambda count: WORKER_ACTIVE_TUNNELS.set(count))
        self.executor = ThreadPoolExecutor(max_workers=config.max_concurrent_jobs, thread_name_prefix="bench-worker")
        # Служебные задачи (проверки SSH) — в своём пуле: недоступный стенд таймаутит десятки секунд
        # и не должен задерживать приём заявок в главном цикле
        self.task_executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="stand-task")
        self._active_tasks: set[Future] = set()
        self._lock = threading.Lock()
        self._active_futures: set[Future] = set()
        self._http_server: Optional[ThreadingHTTPServer] = None

    def active_jobs_count(self) -> int:
        with self._lock:
            done = {f for f in self._active_futures if f.done()}
            self._active_futures -= done
            count = len(self._active_futures)
        WORKER_ACTIVE_JOBS.set(count)
        return count

    def has_free_slot(self) -> bool:
        return self.active_jobs_count() < self.config.max_concurrent_jobs

    def start_health_and_metrics_server(self) -> None:
        runtime = self

        class HealthMetricsHandler(BaseHTTPRequestHandler):
            def do_GET(self):
                if self.path == "/health/live":
                    self._reply(200, "application/json", b'{"status":"UP"}')
                elif self.path == "/health/ready":
                    if runtime.shutdown_event.is_set():
                        self._reply(503, "application/json", b'{"status":"SHUTTING_DOWN"}')
                    else:
                        self._reply(200, "application/json", b'{"status":"READY"}')
                elif self.path == "/metrics":
                    self._reply(200, CONTENT_TYPE_LATEST, generate_latest())
                else:
                    self._reply(404, "text/plain", b"not found")

            def _reply(self, code: int, content_type: str, body: bytes):
                self.send_response(code)
                self.send_header("Content-Type", content_type)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, format, *args):
                return

        self._http_server = ThreadingHTTPServer(("0.0.0.0", self.config.metrics_port), HealthMetricsHandler)
        thread = threading.Thread(target=self._http_server.serve_forever, daemon=True, name="worker-http")
        thread.start()

    def request_shutdown(self, signum=None, _frame=None) -> None:
        log_json("INFO", "Получен сигнал завершения, останавливаем приём новых заявок", signal=signum)
        self.shutdown_event.set()
        self.tunnel_manager.close_all()

    def process_job(self, job: dict) -> None:
        job_id = job["id"]
        executor_name = job.get("executor") or "HTTP_API"
        start = time.monotonic()
        log_json("INFO", "Начато выполнение заявки", jobId=job_id, executor=executor_name)

        def _report_progress(
            stage: str,
            pct: int,
            log_line: Optional[str],
            rtt_ms: Optional[float],
        ) -> bool:
            if self.shutdown_event.is_set():
                return True
            try:
                code, body = api_call(
                    self.config,
                    "POST",
                    f"/worker/jobs/{job_id}/progress",
                    {
                        "workerId": self.config.worker_id,
                        "stage": stage,
                        "progressPct": pct,
                        "logLine": log_line,
                        "networkRttMs": rtt_ms,
                    },
                )
                if code == 200 and isinstance(body, dict):
                    return bool(body.get("cancelRequested"))
            except (urllib.error.URLError, OSError):
                pass
            return False

        try:
            if executor_name == "SSH":
                result_payload, fail_payload = execute_ssh_job(
                    job=job,
                    tunnel_manager=self.tunnel_manager,
                    report_progress=_report_progress,
                    run_timeout=self.config.run_timeout,
                    num_warmups=self.config.num_warmups,
                    default_tokenizer=self.config.default_tokenizer,
                )
            else:
                result_payload, fail_payload = execute_http_job(
                    job=job,
                    tunnel_manager=self.tunnel_manager,
                    report_progress=_report_progress,
                    run_timeout=self.config.run_timeout,
                    num_warmups=self.config.num_warmups,
                    default_tokenizer=self.config.default_tokenizer,
                )
        except Exception as exc:
            result_payload = None
            fail_payload = {
                "error": f"Ошибка воркера ({executor_name}): {exc}",
                "log": None,
                "cancelled": False,
                "cleanupRequired": executor_name == "SSH",
            }

        WORKER_RUN_SECONDS.observe(time.monotonic() - start)

        if result_payload is not None:
            query = urllib.parse.urlencode({"workerId": self.config.worker_id})
            code, body = api_call_with_retry(self.config, "POST", f"/worker/jobs/{job_id}/result?{query}", result_payload)
            status_label = "done" if code == 200 else "result_rejected"
            WORKER_JOBS.labels(executor=executor_name, status=status_label).inc()
            log_json("INFO", "Результат заявки отправлен", jobId=job_id, executor=executor_name, httpStatus=code, response=body)
        elif fail_payload is not None:
            # Остановка воркера (деплой, перезапуск пода) — не «отмена пользователем»: возвращаем в очередь
            # Карта стенда занята чужой задачей – тоже не ошибка теста: заявка вернётся в очередь
            stand_busy = bool(fail_payload.get("standBusy"))
            shutting_down = self.shutdown_event.is_set()
            requeue = shutting_down or stand_busy
            fail_body = {
                "workerId": self.config.worker_id,
                "error": "Исполнитель перезапускался" if shutting_down else (fail_payload.get("error") or "Ошибка выполнения"),
                "log": fail_payload.get("log"),
                "cancelled": False if requeue else bool(fail_payload.get("cancelled")),
                "cleanupRequired": bool(fail_payload.get("cleanupRequired")),
                "requeue": requeue,
                "standBusy": stand_busy,
            }
            code, _ = api_call_with_retry(self.config, "POST", f"/worker/jobs/{job_id}/fail", fail_body)
            status_label = "requeued" if requeue else ("cancelled" if fail_body["cancelled"] else "failed")
            WORKER_JOBS.labels(executor=executor_name, status=status_label).inc()
            log_json(
                "WARN",
                "Заявка завершилась неуспешно или отменена",
                jobId=job_id,
                executor=executor_name,
                status=status_label,
                error=fail_body["error"],
                httpStatus=code,
            )

    def process_task(self, task: dict) -> None:
        task_id = task["id"]
        task_type = task["taskType"]
        log_json("INFO", "Выполнение сервисной задачи стенда", taskId=task_id, taskType=task_type)
        try:
            result, logs = execute_stand_task(task, self.tunnel_manager)
            api_call_with_retry(
                self.config,
                "POST",
                f"/worker/tasks/{task_id}/complete",
                {"workerId": self.config.worker_id, "result": result, "logs": logs},
            )
            log_json("INFO", "Сервисная задача завершена", taskId=task_id, taskType=task_type)
        except Exception as exc:
            api_call_with_retry(
                self.config,
                "POST",
                f"/worker/tasks/{task_id}/fail",
                {"workerId": self.config.worker_id, "error": str(exc), "logs": None},
            )
            log_json("WARN", "Сервисная задача завершилась ошибкой", taskId=task_id, taskType=task_type, error=str(exc))

    def claim_body(self) -> dict:
        # Только признак «токен Hugging Face задан» – окно теста предупредит о закрытой модели заранее.
        # Читаем при каждом опросе: значение берётся из окружения, после смены секрета нужен перезапуск
        return {"workerId": self.config.worker_id, "hfToken": hf_token() is not None, "clusterCapable": True}

    def poll_once(self) -> bool:
        if self.shutdown_event.is_set():
            return False
        worked = False
        try:
            with self._lock:
                self._active_tasks = {f for f in self._active_tasks if not f.done()}
                task_slot_free = len(self._active_tasks) < 2
            if task_slot_free:
                code, task = api_call(self.config, "POST", "/worker/tasks/claim", self.claim_body())
                if code == 200 and task is not None:
                    worked = True
                    with self._lock:
                        self._active_tasks.add(self.task_executor.submit(self.process_task, task))
        except (urllib.error.URLError, OSError) as err:
            log_json("WARN", "Не удалось запросить сервисные задачи у backend", error=str(err))

        if self.has_free_slot() and not self.shutdown_event.is_set():
            try:
                code, job = api_call(self.config, "POST", "/worker/jobs/claim", self.claim_body())
                if code == 200 and job is not None:
                    worked = True
                    future = self.executor.submit(self.process_job, job)
                    with self._lock:
                        self._active_futures.add(future)
                        WORKER_ACTIVE_JOBS.set(len(self._active_futures))
            except (urllib.error.URLError, OSError) as err:
                log_json("WARN", "Не удалось запросить заявки у backend", error=str(err))

        return worked

    def run_forever(self) -> None:
        self.start_health_and_metrics_server()
        log_json(
            "INFO",
            "Benchmark Worker запущен",
            workerId=self.config.worker_id,
            apiUrl=self.config.api_url,
            maxConcurrentJobs=self.config.max_concurrent_jobs,
            metricsPort=self.config.metrics_port,
        )
        try:
            while not self.shutdown_event.is_set():
                did_work = self.poll_once()
                if not did_work:
                    self.shutdown_event.wait(self.config.poll_seconds)
        finally:
            self.tunnel_manager.close_all()
            self.executor.shutdown(wait=True, cancel_futures=False)
            self.task_executor.shutdown(wait=True, cancel_futures=False)
            if self._http_server is not None:
                self._http_server.shutdown()
            log_json("INFO", "Benchmark Worker корректно остановлен", workerId=self.config.worker_id)


def main() -> None:
    config = load_config()
    runtime = WorkerRuntime(config)
    signal.signal(signal.SIGTERM, runtime.request_shutdown)
    signal.signal(signal.SIGINT, runtime.request_shutdown)
    runtime.run_forever()


if __name__ == "__main__":
    main()
