"""HTTP Executor: нагрузочное тестирование готового Inference API (прямой URL или через SSH-туннель)."""
from __future__ import annotations

import os
import tempfile
import threading
from typing import Callable, Optional

from stand_common.bench_core import (
    bench_json_to_result_payload,
    bench_tool_info,
    build_bench_command,
    read_bench_result,
    discover_openai_models,
    engine_busy_reason,
    fetch_engine_load,
    fetch_engine_version,
    measure_http_rtt_ms,
    now_iso,
    redact_secrets,
    resolve_tokenizer,
    bench_num_prompts,
    run_interruptible_command,
)
from stand_common.ssh_client import SshConfig
from stand_common.tunnel_manager import TunnelManager


def execute_http_job(
    job: dict,
    tunnel_manager: TunnelManager,
    report_progress: Callable[[str, int, Optional[str], Optional[float]], bool],
    run_timeout: int = 900,
    num_warmups: int = 16,
    default_tokenizer: Optional[str] = None,
) -> tuple[Optional[dict], Optional[dict]]:
    """Выполняет HTTP_API заявку. Возвращает (result_payload, fail_payload)."""
    stand = job["stand"]
    hf_id = job["variant"]["model"].get("hfId")
    if not hf_id:
        return None, {"error": "В заявке не указан hfId модели", "log": None, "cancelled": False}

    api_key = stand.get("apiKey") or None
    via_tunnel = bool(stand.get("apiViaSshTunnel"))

    def _run_against(base_url: str) -> tuple[Optional[dict], Optional[dict]]:
        if report_progress("Проверка Inference API и моделей", 15, None, None):
            return None, {"error": "Отменена пользователем", "log": None, "cancelled": True}

        models = discover_openai_models(base_url, api_key=api_key, timeout=10)
        if not models:
            return None, {
                "error": f"Inference API {base_url} не вернул список моделей в /v1/models",
                "log": None,
                "cancelled": False,
            }
        if hf_id not in models:
            return None, {
                "error": f"Модель {hf_id} не запущена на API (доступны: {', '.join(models)}). "
                         f"Сменить модель на стенде по адресу нельзя — для этого подключите стенд по SSH.",
                "log": None,
                "cancelled": False,
            }

        # Движок уже занят чужими запросами – замер был бы занижен: не запускаем, заявка подождёт в очереди
        busy = engine_busy_reason(base_url, api_key)
        if busy:
            return None, {
                "error": f"Стенд занят другой задачей: {busy}",
                "log": None,
                "cancelled": False,
                "requeue": True,
                "standBusy": True,
            }

        rtt_ms = measure_http_rtt_ms(base_url, api_key=api_key, samples=3, timeout=5)
        engine_version = fetch_engine_version(base_url, api_key)
        tool_name, tool_version = bench_tool_info(job)
        if report_progress(f"Запуск нагрузочного теста {tool_name}", 30, None, rtt_ms):
            return None, {"error": "Отменена пользователем", "log": None, "cancelled": True}

        env = dict(os.environ)
        if api_key:
            env["OPENAI_API_KEY"] = api_key

        with tempfile.TemporaryDirectory(prefix="worker_bench_") as result_dir:
            if stand.get("isSimulator") and default_tokenizer:
                # Симулятор отдаёт фиктивные токены — точный токенизатор не нужен
                tokenizer, exact_tokenizer = default_tokenizer, False
            else:
                report_progress("Загрузка токенизатора модели", 28, None, rtt_ms)
                tokenizer, exact_tokenizer = resolve_tokenizer(hf_id, default_tokenizer, result_dir)
            command = build_bench_command(
                job=job,
                base_url=base_url,
                tokenizer=tokenizer,
                result_dir=result_dir,
                num_warmups=num_warmups,
                api_key=api_key,
            )
            started_at = now_iso()

            # Прогресс по реально выполненным запросам из полосы tqdm vllm bench: 55% → 95%
            progress_state = {"stage": "Выполняется бенчмарк (HTTP API)", "pct": 55}

            def _on_progress(done: int, total: int) -> None:
                # Сначала vllm bench гонит прогрев (num_warmups запросов) — его в проценты не считаем
                if total == num_warmups and total != bench_num_prompts(job["load"]["concurrency"]):
                    progress_state["stage"] = f"Прогрев модели: {done} из {total}"
                    return
                progress_state["stage"] = f"Бенчмарк: {done} из {total} запросов"
                progress_state["pct"] = 55 + int((95 - 55) * done / total)

            def _should_cancel() -> bool:
                return report_progress(progress_state["stage"], progress_state["pct"], None, rtt_ms)

            # Во время теста: запросов у движка больше, чем шлёт наш бенч, – пришёл кто-то ещё.
            # Два замера подряд, чтобы не сработать на миг, когда наш запрос уже в метриках, а ответ ещё в пути
            concurrency = max(1, int(job["load"]["concurrency"]))
            foreign_during_test: list[str] = []
            stop_watch = threading.Event()

            def _watch_engine() -> None:
                over = 0
                while not stop_watch.wait(10.0):
                    load = fetch_engine_load(base_url, api_key, timeout=3)
                    if load is None:
                        continue
                    total = load["running"] + load["waiting"]
                    over = over + 1 if total > concurrency else 0
                    if over >= 2:
                        foreign_during_test.append(
                            f"у движка {total} запросов при параллельности теста {concurrency}"
                        )
                        return

            watcher = threading.Thread(target=_watch_engine, daemon=True)
            watcher.start()
            try:
                outcome = run_interruptible_command(
                    command=command,
                    env=env,
                    timeout=run_timeout,
                    should_cancel=_should_cancel,
                    tick_interval_s=5.0,
                    on_progress=_on_progress,
                )
            finally:
                stop_watch.set()
                watcher.join(timeout=5.0)

            if outcome.cancelled:
                return None, {"error": "Тест остановлен пользователем", "log": None, "cancelled": True}
            if outcome.timed_out:
                return None, {
                    "error": f"Таймаут: прогон дольше {run_timeout // 60} минут",
                    "log": redact_secrets(outcome.stderr[-8000:], [api_key]),
                    "cancelled": False,
                }
            if outcome.returncode != 0:
                return None, {
                    "error": f"{tool_name} завершился с кодом {outcome.returncode}",
                    "log": redact_secrets(outcome.stderr[-10000:], [api_key]),
                    "cancelled": False,
                }

            bench = read_bench_result(job, result_dir)

        if foreign_during_test:
            return None, {
                "error": "Во время теста движку начал слать запросы кто-то ещё – результат отброшен: "
                + foreign_during_test[0],
                "log": None,
                "cancelled": False,
                "requeue": True,
                "standBusy": True,
            }

        if bench.get("completed", 0) == 0:
            return None, {
                "error": f"Ни один запрос не выполнен, ошибок: {bench.get('failed', 0)}",
                "log": None,
                "cancelled": False,
            }

        runtime = stand.get("runtime") or ("llm-d-inference-sim" if stand.get("isSimulator") else "vLLM")
        runtime_version = (
            engine_version
            or stand.get("runtimeVersion")
            or ("v1.2.0" if stand.get("isSimulator") else "не определена")
        )
        payload = bench_json_to_result_payload(
            bench=bench,
            command=command,
            started_at=started_at,
            finished_at=now_iso(),
            runtime=runtime,
            runtime_version=runtime_version,
            num_warmups=num_warmups,
            execution_mode="HTTP_API",
            network_rtt_ms=rtt_ms,
            telemetry=None,
            tool=tool_name,
            tool_version=tool_version,
        )
        # Был ли токенизатор именно этой модели (иначе длины в токенах приблизительные)
        payload.setdefault("raw", {})["tokenizerExact"] = exact_tokenizer
        return payload, None

    if via_tunnel:
        ssh_cfg = SshConfig(
            host=stand["sshHost"],
            port=int(stand.get("sshPort") or 22),
            user=stand.get("sshUser") or "root",
            auth_type=stand.get("sshAuthType") or "KEY",
            secret=stand.get("sshSecret"),
            known_host_key=stand.get("sshKnownHostKey"),
        )
        remote_port = int(stand.get("apiRemotePort") or stand.get("sshEnginePort") or 8000)
        with tunnel_manager.open_local_tunnel(ssh_cfg, remote_port=remote_port) as local_url:
            return _run_against(local_url)

    base_url = (stand.get("apiUrl") or "").strip().rstrip("/")
    if not base_url:
        return None, {"error": "Не указан URL Inference API", "log": None, "cancelled": False}
    return _run_against(base_url)
