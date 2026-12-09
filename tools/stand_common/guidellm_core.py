"""GuideLLM – второй инструмент замера рядом с vllm bench serve.

Воркер гоняет его по тому же адресу (напрямую или через SSH-туннель), а результат приводит к той же
форме, что у vllm bench: дальше его разбирает общий bench_json_to_result_payload, и в тесте метрики
одинаковые – TTFT, TPOT, ITL, E2E (p50/p90/p99), пропускная способность.

Ставится в образ воркера отдельным venv поверх системных пакетов (torch и transformers берутся из vLLM),
чтобы его зависимости не меняли версии, на которых работает vllm bench.
Параметры – JSON, а не «kind=…,key=…»: так вложенные поля (прогрев в запросах) разбираются однозначно.
Схема вывода проверена по исходникам GuideLLM 0.9.0 (benchmarks[].metrics.*.successful.percentiles).
"""
from __future__ import annotations

from importlib.metadata import PackageNotFoundError, version
import json
import os
import subprocess
from typing import Optional

GUIDELLM_BIN = os.environ.get("GUIDELLM_BIN", "/opt/guidellm/bin/guidellm")
RESULT_FILE = "guidellm.json"
API_KEY_FILE = "guidellm-api-key"


def guidellm_version() -> str:
    """Версия из venv GuideLLM: в основном окружении воркера пакета нет."""
    try:
        return version("guidellm")
    except PackageNotFoundError:
        pass
    try:
        out = subprocess.run([GUIDELLM_BIN, "--version"], capture_output=True, text=True, timeout=30)
        text = (out.stdout or out.stderr).strip().split()
        return text[-1] if text else "unknown"
    except (OSError, subprocess.SubprocessError):
        return "unknown"


def build_guidellm_command(
    job: dict,
    base_url: str,
    tokenizer: str,
    result_dir: str,
    num_prompts: int,
    num_warmups: int,
    api_key: Optional[str] = None,
) -> list[str]:
    """Команда guidellm run под заявку: та же длина запроса и ответа, параллельность, темп и прогрев."""
    load = job["load"]
    concurrency = int(load["concurrency"])
    rate = load.get("requestRate")

    backend: dict = {
        "kind": "openai_http",
        "target": base_url,
        "model": job["variant"]["model"]["hfId"],
        "request_format": "/v1/chat/completions",
    }
    if api_key:
        # Ключ – файлом, а не в аргументах: команда сохраняется в тесте и видна в ps
        key_path = os.path.join(result_dir, API_KEY_FILE)
        with open(key_path, "w", encoding="utf-8") as f:
            f.write(api_key)
        os.chmod(key_path, 0o600)
        backend["api_key_file"] = key_path

    # Прогрев – в запросах, как --num-warmups у vllm bench (число без режима GuideLLM считает секундами)
    warmup = {"value": num_warmups, "mode": "requests"}
    if rate is None:
        profile = {"kind": "concurrent", "streams": [concurrency], "warmup": warmup}
    else:
        # Темп с потолком параллельности – как --request-rate вместе с --max-concurrency
        profile = {"kind": "constant", "rate": [float(rate)], "max_concurrency": concurrency, "warmup": warmup}

    return [
        GUIDELLM_BIN, "run",
        "--backend", json.dumps(backend),
        "--profile", json.dumps(profile),
        # Ограничение считает и прогрев – добавляем его, чтобы замеренных было не меньше, чем у vllm bench
        # (часть прогрева GuideLLM всё равно засчитывает в замер, фактическое число пишется в тест)
        "--constraint", json.dumps({"kind": "max_requests", "count": num_prompts + num_warmups}),
        "--data", json.dumps({
            "kind": "synthetic_text",
            "prompt_tokens": int(load["inputTokens"]),
            "output_tokens": int(load["outputTokens"]),
        }),
        "--tokenizer", json.dumps({"kind": "huggingface_auto", "model": tokenizer}),
        "--output", json.dumps({"kind": "json", "path": os.path.join(result_dir, RESULT_FILE)}),
        "--disable-console-interactive",
    ]


def _percentiles(metrics: dict, name: str) -> dict:
    summary = ((metrics.get(name) or {}).get("successful") or {})
    return summary.get("percentiles") or {}


def guidellm_report_to_bench(report: dict, num_prompts: int) -> dict:
    """Отчёт GuideLLM → поля в форме JSON от vllm bench serve (p99_ttft_ms, output_throughput, …)."""
    benchmarks = report.get("benchmarks") or []
    if not benchmarks:
        raise ValueError("GuideLLM не записал ни одного прогона в отчёт")
    bench = benchmarks[-1]
    metrics = bench.get("metrics") or {}

    totals = metrics.get("request_totals") or {}
    completed = int(totals.get("successful") or 0)
    failed = int(totals.get("errored") or 0) + int(totals.get("incomplete") or 0)

    sched = bench.get("scheduler_metrics") or {}
    start, end = sched.get("measure_start_time"), sched.get("measure_end_time")
    duration = float(end - start) if start is not None and end is not None and end > start else 0.0

    output_tokens = float(((metrics.get("output_token_count") or {}).get("successful") or {}).get("total_sum") or 0.0)

    # Сколько запросов реально попало в замер. У GuideLLM это не всегда «задано минус прогрев»:
    # на mock-сервере при прогреве 10 из 30 в статистике оказалось 24 – пишем факт, а не расчёт
    measured = int(totals.get("total") or 0) or (completed + failed) or num_prompts
    out: dict = {
        "completed": completed,
        "failed": failed,
        "num_prompts": measured,
        "duration": duration,
        "output_throughput": output_tokens / duration if duration > 0 else 0.0,
        "request_throughput": completed / duration if duration > 0 else 0.0,
    }
    # Задержка запроса у GuideLLM – в секундах, у vllm bench E2E – в миллисекундах
    sources = {
        "ttft_ms": ("time_to_first_token_ms", 1.0),
        "tpot_ms": ("time_per_output_token_ms", 1.0),
        "itl_ms": ("inter_token_latency_ms", 1.0),
        "e2el_ms": ("request_latency", 1000.0),
    }
    for suffix, (name, scale) in sources.items():
        pct = _percentiles(metrics, name)
        for p in ("p50", "p90", "p95", "p99"):
            if pct.get(p) is not None:
                out[f"{p}_{suffix}"] = float(pct[p]) * scale
    for required in ("p50_ttft_ms", "p99_ttft_ms", "p50_tpot_ms", "p99_tpot_ms"):
        out.setdefault(required, 0.0)
    out.setdefault("p90_ttft_ms", out["p99_ttft_ms"])
    out.setdefault("p90_tpot_ms", out["p99_tpot_ms"])
    return out
