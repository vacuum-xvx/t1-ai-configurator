"""SSH Executor: инспекция окружения (GPU-сервер с Docker vs GPU-контейнер без DinD),
удалённый запуск движка, бенчмарк через TunnelManager, сбор телеметрии GPU и безопасная очистка."""
from __future__ import annotations

import contextvars
import ipaddress
import json
import os
import re
import shlex
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Callable, Optional

from stand_common.bench_core import (
    bench_json_to_result_payload,
    bench_tool_info,
    build_bench_command,
    read_bench_result,
    discover_openai_models,
    measure_http_rtt_ms,
    now_iso,
    redact_secrets,
    resolve_tokenizer,
    bench_num_prompts,
    fetch_engine_version,
    run_interruptible_command,
)
from stand_common.env_inspector import (
    cleanup_remote_benchmark,
    gpu_occupancy,
    inspect_remote_environment,
    sample_remote_gpu_telemetry,
)
from stand_common.ssh_client import SshConfig, run_ssh_command, scan_ssh_host_key
from model_storage import (
    delete_cached_model,
    disk_space_error,
    hf_weights_gb,
    stand_vram_gb,
    storage_report,
    vram_error,
)
from stand_common.tunnel_manager import TunnelManager


def _build_ssh_config(stand: dict, known_host_key_override: Optional[str] = None) -> SshConfig:
    return SshConfig(
        host=stand["sshHost"],
        port=int(stand.get("sshPort") or 22),
        user=stand.get("sshUser") or "root",
        auth_type=stand.get("sshAuthType") or "KEY",
        secret=stand.get("sshSecret"),
        known_host_key=known_host_key_override or stand.get("sshKnownHostKey"),
    )


def execute_stand_task(task: dict, tunnel_manager: TunnelManager) -> tuple[dict, str]:
    """Выполняет асинхронную задачу стенда (INSPECT_SSH, CHECK_TUNNEL_API, PROVISION_SSH, CLEANUP_BENCH)."""
    task_type = task["taskType"]
    stand = task["stand"]
    payload = task.get("payload") or {}
    logs: list[str] = []

    if task_type == "CLEANUP_BENCH":
        ssh_cfg = _build_ssh_config(stand)
        _cleanup_pipeline(ssh_cfg)
        report = cleanup_remote_benchmark(ssh_cfg, int(stand.get("sshEnginePort") or 8000))
        logs.append(f"Восстановление стенда {ssh_cfg.host}: {report}")
        return {"cleaned": True, **report}, "\n".join(logs)

    if task_type == "INSPECT_SSH":
        host = stand["sshHost"]
        port = int(stand.get("sshPort") or 22)
        known_host_key = stand.get("sshKnownHostKey")
        fingerprint = None
        trust_now = bool(payload.get("trustHostKey"))

        if not known_host_key:
            scanned_key, fingerprint = scan_ssh_host_key(host, port)
            logs.append(f"Получен SSH host key ({host}:{port}): {fingerprint}")
            # Доверяем только ключу с тем отпечатком, который человек сверил, – не любому,
            # что сервер отдаст сейчас (иначе подмену сервера в этот момент не заметить)
            expected = str(payload.get("expectedFingerprint") or "").strip()
            if not trust_now or not expected or expected not in str(fingerprint):
                if trust_now:
                    logs.append("Отпечаток не совпал со сверенным – ключ не закреплён")
                return {
                    "hostKeyTrustRequired": True,
                    "knownHostKey": scanned_key,
                    "hostFingerprint": fingerprint,
                }, "\n".join(logs)
            known_host_key = scanned_key

        ssh_cfg = _build_ssh_config(stand, known_host_key_override=known_host_key)
        engine_port = int(stand.get("sshEnginePort") or 8000)
        info = inspect_remote_environment(ssh_cfg, engine_port=engine_port)
        info["knownHostKey"] = known_host_key
        if fingerprint:
            info["hostFingerprint"] = fingerprint
        info["hostKeyTrustRequired"] = False
        # Образ скачивает стенд, а не сервис: доступ проверяем с него самого
        info["imageCheck"] = check_image_on_stand(ssh_cfg, stand, info)
        logs.append(f"Образ движка со стенда: {info['imageCheck']}")
        # Диск: сколько свободно там, куда качаются веса, и какие модели уже скачаны
        info["storage"] = storage_report(ssh_cfg, stand, _process_mode(info))
        logs.append(f"Диск стенда: {info['storage']}")
        logs.append(
            f"Инспекция {ssh_cfg.user}@{ssh_cfg.host}:{ssh_cfg.port}: "
            f"container={info.get('isContainer')}, docker={info.get('hasDocker')}, "
            f"vllm={info.get('hasVllmCli')}, hw={info.get('hardwareDescription')}"
        )
        return info, "\n".join(logs)

    if task_type == "DELETE_MODEL":
        hf_id = str(payload.get("hfId") or "").strip()
        ssh_cfg = _build_ssh_config(stand)
        engine_port = int(stand.get("sshEnginePort") or 8000)
        env_info = inspect_remote_environment(ssh_cfg, engine_port=engine_port)
        if hf_id in (env_info.get("localEngineModels") or []):
            state = _read_engine_state(ssh_cfg)
            if not (isinstance(state, dict) and state.get("model") == hf_id):
                # Модель отдаёт чужой движок: удалим файлы – сломаем его
                raise RuntimeError(f"Модель {hf_id} сейчас запущена на стенде не сервисом – удалять её нельзя")
            # Наш движок простаивает с этой моделью после прошлого теста – останавливаем
            _stop_our_engine(ssh_cfg, stand)
            logs.append(f"Остановлен движок сервиса с моделью {hf_id}")
        report = delete_cached_model(ssh_cfg, stand, hf_id)
        logs.append(f"Удалено: {report.get('deleted')}, освобождено {report.get('freedGb')} ГБ")
        if not report.get("deleted"):
            # Уже удалили руками: не ошибка – просто обновим список, чтобы строка пропала
            logs.append(f"Папки модели {hf_id} на стенде уже нет")
        return {
            **report,
            "storage": storage_report(ssh_cfg, stand, _process_mode(env_info)),
        }, "\n".join(logs)

    if task_type == "CHECK_IMAGE":
        # Образ выбран в мастере, но ещё не сохранён: сервис прислал его в stand.engineImageRef
        ssh_cfg = _build_ssh_config(stand)
        rc, out, _ = run_ssh_command(ssh_cfg, "command -v docker >/dev/null 2>&1 && echo yes || echo no", timeout=20)
        has_docker = rc == 0 and out.strip().endswith("yes")
        check = check_image_on_stand(ssh_cfg, stand, {"hasDocker": has_docker})
        logs.append(f"Образ движка со стенда: {check}")
        return {"imageCheck": check}, "\n".join(logs)

    if task_type == "CHECK_TUNNEL_API":
        ssh_cfg = _build_ssh_config(stand)
        remote_port = int(stand.get("apiRemotePort") or stand.get("sshEnginePort") or 8000)
        with tunnel_manager.open_local_tunnel(ssh_cfg, remote_port=remote_port) as local_url:
            models = discover_openai_models(local_url, api_key=stand.get("apiKey"), timeout=10)
            rtt = measure_http_rtt_ms(local_url, api_key=stand.get("apiKey"), samples=2, timeout=5)
        logs.append(f"SSH-туннель к :{remote_port} успешен, RTT={rtt} мс, моделей: {len(models)}")
        return {"models": models, "rttMs": rtt}, "\n".join(logs)

    if task_type == "PROVISION_SSH":
        ssh_cfg = _build_ssh_config(stand)
        engine_port = int(stand.get("sshEnginePort") or 8000)
        info = inspect_remote_environment(ssh_cfg, engine_port=engine_port)
        logs.append(
            f"Проверка перед настройкой: isContainer={info.get('isContainer')}, hasDocker={info.get('hasDocker')}"
        )
        if info.get("isContainer") and not info.get("hasDocker"):
            logs.append(
                "Обнаружен выделенный GPU-контейнер без Docker daemon: установка Docker/DinD пропущена, "
                "движок и бенчмарк будут запускаться как процессы внутри контейнера."
            )
            return info, "\n".join(logs)

        if not info.get("hasDocker"):
            raise RuntimeError(
                "На сервере отсутствует Docker daemon. Установите Docker вручную или переключитесь на прямой запуск."
            )

        # Служебная задача без прогресса: отменять её некому
        gpu_error = _prepare_docker_gpu(ssh_cfg, stand, info, lambda *_: False)
        if gpu_error:
            raise RuntimeError(gpu_error)

        image_ref = stand.get("engineImageRef") or default_engine_image(info)
        if not image_ref:
            raise RuntimeError(
                f"Для GPU {gpu_vendor(info) or 'стенда'} нет образа движка по умолчанию: укажите образ в настройках стенда"
            )
        reg_domain = stand.get("registryDomain")
        reg_user = stand.get("registryUsername")
        reg_pass = stand.get("registryPassword")
        # Как и при тесте: логин во временный конфиг, пароль реестра на стенде не остаётся
        rc, out, err = run_ssh_command(
            ssh_cfg,
            docker_pull_command(image_ref, reg_domain, reg_user),
            stdin_data=(reg_pass + "\n") if (reg_domain and reg_user and reg_pass) else None,
            timeout=int(os.environ.get("ENGINE_PULL_TIMEOUT_SECONDS", "1800")),
        )
        logs.append(redact_secrets((out or err)[-2000:], [reg_pass, ssh_cfg.secret]))
        if rc != 0:
            raise RuntimeError(f"Не удалось подготовить образ {image_ref} (exit {rc})")
        logs.append(f"Образ движка готов: {image_ref}")

        return info, "\n".join(logs)

    raise ValueError(f"Неизвестный тип задачи стенда: {task_type}")


_ENGINE_PROCESS_PROBE = (
    'd="${TMPDIR:-/tmp}"; p=$(cat "$d/ai-configurator-engine.pid" 2>/dev/null); '
    'if [ -n "$p" ] && kill -0 "$p" 2>/dev/null; then echo ALIVE; '
    'else echo DEAD; tail -c 6000 "$d/ai-configurator-engine.log" 2>/dev/null; fi'
)


def _engine_probe_command(process_mode: bool, container_name: str) -> str:
    if process_mode:
        return _ENGINE_PROCESS_PROBE
    name = shlex.quote(container_name)
    return (
        f'if [ "$(docker inspect -f {{{{.State.Running}}}} {name} 2>/dev/null)" = true ]; '
        f"then echo ALIVE; else echo DEAD; docker logs --tail 80 {name} 2>&1; fi"
    )


def summarize_engine_failure(log_text: str) -> str:
    """Короткая причина падения движка для пользователя: последняя строка с ошибкой + подсказка."""
    lines = [line.strip() for line in (log_text or "").splitlines() if line.strip()]
    errors = [line for line in lines if "Error" in line or "error:" in line.lower()]
    reason = errors[-1] if errors else (lines[-1] if lines else "лог движка пуст")
    # Убираем префикс вида «(EngineCore pid=5520) ERROR 12-07 17:39:15 [core.py:1510]»
    if "] " in reason and reason.startswith("("):
        reason = reason.split("] ", 1)[1]
    reason = reason[:400]
    lowered = (log_text or "").lower()
    if "gated repo" in lowered or "401 client error" in lowered or "access to model" in lowered:
        return (
            "Модель закрытая: нужен токен Hugging Face с доступом к ней. Задайте HF_TOKEN сервиса и "
            f"примите условия модели на huggingface.co. Ошибка движка: {reason}"
        )
    if "free memory on device" in lowered or "out of memory" in lowered:
        return (
            "Не хватает памяти GPU: на стенде уже работает другой процесс (часто – движок из шаблона). "
            f"Остановите его и повторите тест. Ошибка движка: {reason}"
        )
    return f"Движок на стенде упал при запуске: {reason}"


_SAFE_PATH_RE = re.compile(r"^[A-Za-z0-9._/-]+$")
_SAFE_CONTAINER_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$")


def _safe_container_name(raw: Optional[str]) -> str:
    name = (raw or "ai-configurator-engine").strip()
    if not _SAFE_CONTAINER_RE.match(name):
        raise ValueError("Некорректное имя Docker-контейнера движка")
    return name


def _safe_volume_host_path(path: str) -> str:
    cleaned = (path or "").strip()
    if (
        not cleaned
        or ":" in cleaned
        or "\n" in cleaned
        or "\r" in cleaned
        or "\x00" in cleaned
        or cleaned.startswith("-")
        or ".." in cleaned.split("/")
    ):
        raise ValueError("Некорректный путь для монтирования в Docker volume")
    return cleaned


def remote_path_arg(path: str) -> str:
    """Путь для удалённого shell: «$HOME/…» раскрываем (двойные кавычки), остальное экранируем."""
    if path.startswith("$HOME/") and _SAFE_PATH_RE.match(path[len("$HOME/"):]):
        return f'"{path}"'
    return shlex.quote(path)


def model_cache_probe_command(hf_id: str, preferred: Optional[str] = None) -> str:
    """Ищет на стенде каталог, где уже лежит модель (структура кэша HF: models--org--name).

    Шаблоны хранят веса по-разному (--download-dir /workspace/models, $HF_HOME/hub, ~/.cache/…),
    и без этого движок качал модель заново и упирался в диск.
    """
    repo_dir = shlex.quote("models--" + hf_id.replace("/", "--"))
    candidates = []
    if preferred:
        candidates += [remote_path_arg(preferred), remote_path_arg(preferred.rstrip("/") + "/hub")]
    candidates += [
        '"${HF_HUB_CACHE:-}"',
        '"${HF_HOME:+$HF_HOME/hub}"',
        "/workspace/models",
        "/models",
        "/data/models",
        '"$HOME/.cache/huggingface/hub"',
    ]
    return (
        f"for d in {' '.join(candidates)}; do "
        # Каталог подходит, только если в нём есть веса: обрывок неудачной загрузки не считается
        f'if [ -n "$d" ] && ls "$d/"{repo_dir}/snapshots/*/*.safetensors >/dev/null 2>&1; '
        f'then echo "$d"; break; fi; done'
    )


def _find_model_cache_dir(ssh_cfg: SshConfig, hf_id: str, preferred: Optional[str]) -> Optional[str]:
    rc, out, _ = run_ssh_command(ssh_cfg, model_cache_probe_command(hf_id, preferred), timeout=30)
    found = out.strip().splitlines()[-1].strip() if rc == 0 and out.strip() else ""
    return found or None


def port_wait_command(port: int, timeout_s: int = 60) -> str:
    """Ждёт, пока порт движка на стенде освободится; если нет — печатает, кто его держит."""
    port = int(port)
    script = (
        "import socket, subprocess, sys, time\n"
        f"port, deadline = {port}, time.time() + {int(timeout_s)}\n"
        "while True:\n"
        "    s = socket.socket()\n"
        "    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)\n"
        "    try:\n"
        "        s.bind(('0.0.0.0', port)); s.close(); print('FREE'); sys.exit(0)\n"
        "    except OSError:\n"
        "        s.close()\n"
        "    if time.time() > deadline:\n"
        "        break\n"
        "    time.sleep(1)\n"
        "out = subprocess.run(['sh', '-c', f'ss -ltnp 2>/dev/null | grep :{port} || true'],\n"
        "                     capture_output=True, text=True).stdout.strip()\n"
        "print('BUSY ' + out[:300])\n"
    )
    return "python3 -c " + shlex.quote(script)


def _ensure_port_free(ssh_cfg: SshConfig, port: int, report_progress) -> Optional[str]:
    if report_progress(f"Ожидание освобождения порта {port}", 22, None, None):
        return "Отменена пользователем"
    rc, out, _ = run_ssh_command(
        ssh_cfg,
        port_wait_command(port),
        timeout=90,
        cancel_check=heartbeat_check(report_progress, f"Ожидание освобождения порта {port}", 22),
    )
    if rc == 130:
        return "Отменена пользователем"
    result = (out or "").strip().splitlines()[-1] if (out or "").strip() else ""
    if rc == 0 and result == "FREE":
        return None
    holder = result[len("BUSY "):].strip() if result.startswith("BUSY") else "не удалось определить"
    return (
        f"Порт {port} на стенде занят другим процессом ({holder}). "
        "Остановите его или укажите другой «Порт движка» в настройках стенда."
    )


def heartbeat_check(report_progress, stage: str, pct: int, every_s: float = 10.0) -> Callable[[], bool]:
    """cancel_check для долгих SSH-команд: раз в every_s секунд шлёт прогресс бэкенду.

    Без «пульса» бэкенд через 90 с тишины считает воркер пропавшим и снимает заявку —
    так падало скачивание образа движка. Заодно позволяет отменить заявку во время скачивания.
    """
    state = {"next": 0.0, "cancelled": False}

    def _check() -> bool:
        now = time.monotonic()
        if now >= state["next"]:
            state["next"] = now + every_s
            state["cancelled"] = bool(report_progress(stage, pct, None, None))
        return state["cancelled"]

    return _check


# Как отдать GPU контейнеру у разных производителей
_GPU_DOCKER_ARGS = {
    # NVIDIA: через NVIDIA Container Toolkit
    "NVIDIA": "--gpus all",
    # AMD ROCm: устройства ядра напрямую, отдельный toolkit не нужен
    "AMD": "--device=/dev/kfd --device=/dev/dri --group-add video --security-opt seccomp=unconfined",
    # MetaX (MACA): устройства по документации MetaX — на реальном железе не проверено
    "MetaX": "--device=/dev/mxcd --device=/dev/dri --group-add video",
}


def gpu_vendor(env_info: dict) -> Optional[str]:
    gpus = env_info.get("gpus") or []
    return gpus[0].get("vendor") if gpus else None


def gpu_docker_args(env_info: dict) -> str:
    vendor = gpu_vendor(env_info) or "NVIDIA"
    return _GPU_DOCKER_ARGS.get(vendor, _GPU_DOCKER_ARGS["NVIDIA"])


# Образ движка по умолчанию – та же версия vLLM, что у бенчмарка в образе воркера (vllm-openai-cpu:v0.33.0).
# Не latest: иначе тесты в разные дни снимаются на разных версиях движка и их нельзя сравнивать
ENGINE_VLLM_VERSION = os.environ.get("ENGINE_VLLM_VERSION", "v0.33.0")
_DEFAULT_ENGINE_IMAGES = {
    "NVIDIA": f"vllm/vllm-openai:{ENGINE_VLLM_VERSION}",
    # Образ под CUDA на AMD не запустится – нужен ROCm-вариант
    "AMD": f"vllm/vllm-openai-rocm:{ENGINE_VLLM_VERSION}",
    # MetaX: образ только от производителя, его указывают в настройках стенда
}


def default_engine_image(env_info: dict) -> Optional[str]:
    return _DEFAULT_ENGINE_IMAGES.get(gpu_vendor(env_info) or "NVIDIA")


def engine_kind(stand: dict, image_ref: Optional[str], env_info: dict, process_mode: bool) -> str:
    """Какой движок поднимать: vllm или sglang. Смотрим образ и «Движок» стенда, в контейнере – что установлено."""
    hint = f"{image_ref or ''} {stand.get('runtime') or ''}".lower()
    if "sglang" in hint:
        return "sglang"
    if "vllm" in hint:
        return "vllm"
    if process_mode and not env_info.get("hasVllmCli") and env_info.get("hasSglang"):
        return "sglang"
    return "vllm"


def engine_command(
    kind: str,
    hf_id: str,
    host: str,
    port: int,
    dtype: str,
    tp: int,
    quantization: Optional[str],
    sizing: list[str],
    download_dir: Optional[str],
    kv_cache_dtype: Optional[str] = None,
    cpu_offload_gb: Optional[float] = None,
) -> list[str]:
    """Команда запуска OpenAI-совместимого сервера. Одна и та же для Docker (--entrypoint python3) и процесса.

    kv_cache_dtype – «fp8», если KV-кэш в FP8; None – KV в точности модели (BF16/FP16).
    cpu_offload_gb – сколько весов на каждой карте держать в ОЗУ (ГБ); None – вся модель в VRAM.
    """
    offload = ["--cpu-offload-gb", f"{cpu_offload_gb:g}"] if cpu_offload_gb else []
    max_len, max_seqs = sizing[1], sizing[3]
    if kind == "sglang":
        return [
            "python3", "-m", "sglang.launch_server",
            "--model-path", hf_id,
            "--host", host,
            "--port", str(port),
            "--dtype", dtype,
            "--tp-size", str(tp),
            "--context-length", max_len,
            "--max-running-requests", max_seqs,
            *(["--quantization", quantization] if quantization else []),
            # У SGLang FP8 для KV называется по формату: e4m3 – тот же, что у vLLM по умолчанию
            *(["--kv-cache-dtype", "fp8_e4m3"] if kv_cache_dtype == "fp8" else []),
            *(["--download-dir", download_dir] if download_dir else []),
            *offload,
        ]
    return [
        "python3", "-m", "vllm.entrypoints.openai.api_server",
        "--model", hf_id,
        "--host", host,
        "--port", str(port),
        "--dtype", dtype,
        "--tensor-parallel-size", str(tp),
        *(["--quantization", quantization] if quantization else []),
        *(["--kv-cache-dtype", kv_cache_dtype] if kv_cache_dtype else []),
        *sizing,
        *(["--download-dir", download_dir] if download_dir else []),
        *offload,
    ]


# Установка NVIDIA Container Toolkit из официального репозитория NVIDIA (apt или dnf).
# Под root или через sudo без пароля; после — настройка рантайма Docker и его перезапуск.
NVIDIA_TOOLKIT_INSTALL = r"""set -e
SUDO=""; [ "$(id -u)" -ne 0 ] && SUDO="sudo -n"
if command -v apt-get >/dev/null 2>&1; then
  curl -fsSL https://nvidia.github.io/libnvidia-container/gpgkey | $SUDO gpg --dearmor --yes -o /usr/share/keyrings/nvidia-container-toolkit-keyring.gpg
  curl -fsSL https://nvidia.github.io/libnvidia-container/stable/deb/nvidia-container-toolkit.list     | sed 's#deb https://#deb [signed-by=/usr/share/keyrings/nvidia-container-toolkit-keyring.gpg] https://#g'     | $SUDO tee /etc/apt/sources.list.d/nvidia-container-toolkit.list >/dev/null
  $SUDO env DEBIAN_FRONTEND=noninteractive apt-get update -qq >/dev/null
  $SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq nvidia-container-toolkit >/dev/null
elif command -v dnf >/dev/null 2>&1; then
  curl -fsSL https://nvidia.github.io/libnvidia-container/stable/rpm/nvidia-container-toolkit.repo     | $SUDO tee /etc/yum.repos.d/nvidia-container-toolkit.repo >/dev/null
  $SUDO dnf install -y -q nvidia-container-toolkit >/dev/null
else
  echo "UNSUPPORTED_PACKAGE_MANAGER"; exit 3
fi
$SUDO nvidia-ctk runtime configure --runtime=docker >/dev/null
$SUDO systemctl restart docker
"""


def _prepare_docker_gpu(ssh_cfg: SshConfig, stand: dict, env_info: dict, report_progress) -> Optional[str]:
    """Готовит Docker к работе с GPU. Возвращает текст ошибки или None, если всё готово."""
    gpus = env_info.get("gpus") or []
    vendor = gpus[0].get("vendor") if gpus else None
    if vendor != "NVIDIA" or env_info.get("dockerGpuReady") is not False:
        return None
    if not stand.get("sshAutoManage"):
        return (
            "Docker на стенде не видит GPU: не установлен NVIDIA Container Toolkit, а подготовка стенда "
            "сервисом выключена. Включите её в настройках стенда или установите toolkit вручную."
        )
    if not (env_info.get("isRoot") or env_info.get("hasPasswordlessSudo")):
        return (
            "Для установки NVIDIA Container Toolkit нужен root или sudo без пароля. "
            "Подключитесь под root или установите toolkit вручную."
        )
    if report_progress("Установка NVIDIA Container Toolkit на стенд", 18, None, None):
        return "Отменена пользователем"
    rc, out, err = run_ssh_command(
        ssh_cfg,
        "sh -s",
        stdin_data=NVIDIA_TOOLKIT_INSTALL,
        timeout=900,
        cancel_check=heartbeat_check(report_progress, "Установка NVIDIA Container Toolkit на стенд", 18),
    )
    if rc == 130:
        return "Отменена пользователем"
    if rc == 3 and "UNSUPPORTED_PACKAGE_MANAGER" in (out or ""):
        return "Не удалось поставить NVIDIA Container Toolkit: на стенде нет apt или dnf. Установите его вручную."
    if rc != 0:
        detail = redact_secrets((err or out or "").strip()[-500:], [ssh_cfg.secret])
        return f"Не удалось установить NVIDIA Container Toolkit (exit {rc}): {detail}"
    return None


# Перезагрузка модуля ядра NVIDIA после автообновления драйвера (без перезагрузки машины).
# Работает, только если GPU никем не занята; иначе modprobe -r откажет — тогда нужна перезагрузка стенда.
NVIDIA_MODULE_RELOAD = r"""SUDO=""; [ "$(id -u)" -ne 0 ] && SUDO="sudo -n"
$SUDO systemctl stop nvidia-persistenced >/dev/null 2>&1 || true
for m in nvidia_uvm nvidia_drm nvidia_modeset nvidia; do $SUDO modprobe -r "$m" >/dev/null 2>&1 || true; done
$SUDO modprobe nvidia && $SUDO modprobe nvidia_uvm
$SUDO systemctl start nvidia-persistenced >/dev/null 2>&1 || true
# Драйвер с GSP инициализируется несколько секунд: ждём, пока nvidia-smi отвечает стабильно
ok=0
for i in $(seq 1 30); do
  if nvidia-smi -L >/dev/null 2>&1; then ok=$((ok + 1)); else ok=0; fi
  [ "$ok" -ge 3 ] && break
  sleep 2
done
sleep 10
nvidia-smi -L
"""


def _fix_nvidia_driver_mismatch(ssh_cfg: SshConfig, stand: dict, env_info: dict, report_progress) -> Optional[str]:
    """Драйвер NVIDIA обновился, а модуль ядра старый. Возвращает текст ошибки или None, если починили."""
    if not env_info.get("nvidiaDriverMismatch"):
        return None
    reboot_hint = (
        "Драйвер NVIDIA на стенде обновился (обычно это автообновление Ubuntu), а модуль ядра остался "
        "старым – GPU недоступна до перезагрузки. Перезагрузите стенд"
    )
    if not stand.get("sshAutoManage"):
        return reboot_hint + "."
    if not (env_info.get("isRoot") or env_info.get("hasPasswordlessSudo")):
        return reboot_hint + " (для перезагрузки модуля сервису нужен root или sudo без пароля)."
    if report_progress("Перезагрузка модуля драйвера NVIDIA", 17, None, None):
        return "Отменена пользователем"
    rc, out, err = run_ssh_command(
        ssh_cfg,
        "sh -s",
        stdin_data=NVIDIA_MODULE_RELOAD,
        timeout=180,
        cancel_check=heartbeat_check(report_progress, "Перезагрузка модуля драйвера NVIDIA", 17),
    )
    if rc == 0 and "GPU " in (out or ""):
        return None
    return reboot_hint + f" – модуль перезагрузить не удалось (GPU занята или нет прав): {(err or out or '').strip()[-300:]}"


# Личный токен автора заявки (из профиля) – только на время её выполнения и только в её потоке
_job_hf_token: contextvars.ContextVar[Optional[str]] = contextvars.ContextVar("job_hf_token", default=None)


def hf_token() -> Optional[str]:
    """Токен Hugging Face для закрытых моделей (Llama, Gemma и т. п.).

    Личный токен автора заявки важнее общего секрета сервиса HF_TOKEN.
    """
    personal = (_job_hf_token.get() or "").strip()
    if personal:
        return personal
    token = (os.environ.get("HF_TOKEN") or "").strip()
    return token or None


def _hf_get(url: str, token: Optional[str], method: str = "GET") -> tuple[Optional[int], Optional[dict]]:
    """Код ответа Hugging Face и JSON (если есть). None – сети нет: проверку пропускаем."""
    request = urllib.request.Request(url, method=method)
    if token:
        request.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            body = response.read(200_000) if method == "GET" else b""
            try:
                return response.status, json.loads(body) if body else None
            except ValueError:
                return response.status, None
    except urllib.error.HTTPError as err:
        return err.code, None
    except (urllib.error.URLError, OSError, ValueError):
        return None, None


def hf_access_error(hf_id: str) -> Optional[str]:
    """Может ли сервис скачать веса модели: закрытая модель (Llama, Gemma) без токена или без
    принятых условий падает только при старте движка – после SSH, образа и попыток скачать.
    Проверяем заранее, за секунды. Нет сети или офлайн-режим – не мешаем: решит сам движок.
    """
    if (os.environ.get("HF_HUB_OFFLINE") or "").strip() in ("1", "true", "True"):
        return None
    endpoint = (os.environ.get("HF_ENDPOINT") or "https://huggingface.co").rstrip("/")
    token = hf_token()
    repo = urllib.parse.quote(hf_id, safe="/")
    code, info = _hf_get(f"{endpoint}/api/models/{repo}", token)
    if code is None:
        return None
    if code in (401, 403, 404) and not token:
        # Без токена закрытые и приватные репозитории для API выглядят как несуществующие
        return (
            f"Модель {hf_id} не найдена на Hugging Face или закрыта. Если она закрытая – "
            "задайте сервису токен Hugging Face (секрет HF_TOKEN)."
        )
    if code == 404:
        return f"Модель {hf_id} не найдена на Hugging Face – проверьте ID в каталоге."
    gated = isinstance(info, dict) and info.get("gated") not in (None, False)
    if code == 200 and not gated:
        return None
    if not token:
        return (
            f"Модель {hf_id} закрытая: нужен токен Hugging Face. Задайте сервису секрет HF_TOKEN "
            "и примите условия модели на huggingface.co."
        )
    # Токен есть, но доступ даёт только принятие условий модели под этой учётной записью
    code, _ = _hf_get(f"{endpoint}/{repo}/resolve/main/config.json", token, method="HEAD")
    if code in (401, 403):
        return (
            f"У токена Hugging Face нет доступа к {hf_id}: примите условия модели на huggingface.co "
            "под учётной записью, чей это токен."
        )
    return None


def image_access_command(image_ref: str, registry_domain: Optional[str], registry_user: Optional[str]) -> str:
    """Есть ли образ на стенде или доступен ли он в Registry – без скачивания самого образа.

    Логин, как и при pull, во временный DOCKER_CONFIG: пароль на стенде не остаётся.
    Печатает LOCAL, REMOTE или FAIL и текст ошибки.
    """
    image = shlex.quote(image_ref)
    login = (
        f"docker --config \"$cfg\" login {shlex.quote(registry_domain)} "
        f"-u {shlex.quote(registry_user)} --password-stdin >/dev/null 2>\"$cfg/err\" && "
        if registry_domain and registry_user
        else ""
    )
    return (
        f"docker image inspect {image} >/dev/null 2>&1 && {{ echo LOCAL; exit 0; }}; "
        'cfg=$(mktemp -d) && trap \'rm -rf "$cfg"\' EXIT && '
        f"{{ {login}docker --config \"$cfg\" manifest inspect {image} >/dev/null 2>>\"$cfg/err\" "
        '&& echo REMOTE || { echo FAIL; tail -c 400 "$cfg/err"; }; }'
    )


def check_image_on_stand(ssh_cfg: SshConfig, stand: dict, info: dict) -> dict:
    """Доступ к образу движка со стенда: LOCAL – уже скачан, OK – доступен в Registry, FAILED – нет.

    SKIPPED – проверять нечего: Docker нет (движок пойдёт процессом) или образ не задан.
    """
    image_ref = stand.get("engineImageRef")
    if not image_ref:
        return {"status": "SKIPPED", "image": None, "message": "Образ не выбран"}
    if not info.get("hasDocker"):
        return {"status": "SKIPPED", "image": image_ref,
                "message": "Docker на стенде нет – движок запустим процессом, образ не нужен"}
    reg_domain = stand.get("registryDomain")
    reg_user = stand.get("registryUsername")
    reg_pass = stand.get("registryPassword")
    try:
        rc, out, err = run_ssh_command(
            ssh_cfg,
            image_access_command(image_ref, reg_domain, reg_user),
            stdin_data=(reg_pass + "\n") if (reg_domain and reg_user and reg_pass) else None,
            timeout=60,
        )
    except Exception as exc:  # проверка образа не должна ломать проверку SSH
        return {"status": "FAILED", "image": image_ref, "message": f"Не удалось проверить: {exc}"}
    text = redact_secrets((out or "") + (err or ""), [reg_pass, ssh_cfg.secret]).strip()
    if text.startswith("LOCAL"):
        return {"status": "LOCAL", "image": image_ref, "message": "Образ уже скачан на стенд"}
    if text.startswith("REMOTE"):
        return {"status": "OK", "image": image_ref, "message": "Стенд видит образ в Registry"}
    detail = text.removeprefix("FAIL").strip()
    lowered = detail.lower()
    if "unauthorized" in lowered or "denied" in lowered or "authentication required" in lowered:
        message = "Стенд не может войти в Registry – проверьте логин и пароль"
    elif "no such manifest" in lowered or "not found" in lowered or "manifest unknown" in lowered:
        message = "В Registry нет такого образа или тега"
    elif detail:
        message = "Стенд не видит образ: " + detail.splitlines()[-1][:200]
    else:
        message = "Стенд не видит образ"
    return {"status": "FAILED", "image": image_ref, "message": message}


def docker_pull_command(image_ref: str, registry_domain: Optional[str], registry_user: Optional[str]) -> str:
    """docker login (пароль — через stdin) + pull во временный DOCKER_CONFIG, который сразу удаляется.

    Так пароль от закрытого реестра не остаётся в ~/.docker/config.json на чужой арендованной машине.
    Если образ уже есть локально, ничего не качаем.
    """
    image = shlex.quote(image_ref)
    if registry_domain and registry_user:
        login = (
            f"docker --config \"$cfg\" login {shlex.quote(registry_domain)} "
            f"-u {shlex.quote(registry_user)} --password-stdin >/dev/null && "
        )
    else:
        login = ""
    return (
        f"docker image inspect {image} >/dev/null 2>&1 && exit 0; "
        'cfg=$(mktemp -d) && trap \'rm -rf "$cfg"\' EXIT && '
        f"{login}docker --config \"$cfg\" pull -q {image}"
    )


def engine_sizing_args(job: dict) -> list[str]:
    """Размер движка под заявку, а не под максимум модели.

    Без этого vLLM берёт полный контекст модели (у Qwen3.5 — 262 144 токена) и готовится к 256
    одновременным запросам — на 24 ГБ это OutOfMemory. Бенчмарк больше этого не попросит.
    """
    load = job.get("load") or {}
    need = int(load.get("inputTokens") or 0) + int(load.get("outputTokens") or 0) + 512
    max_len = max(4096, ((need + 1023) // 1024) * 1024)
    max_seqs = max(1, int(load.get("concurrency") or 1))
    return ["--max-model-len", str(max_len), "--max-num-seqs", str(max_seqs)]


_ENGINE_STATE_PATH = '"${TMPDIR:-/tmp}/ai-configurator-engine.json"'


def cpu_offload_gb(job: dict) -> Optional[float]:
    """Выгрузка весов в ОЗУ из заявки, ГБ на карту; None – без выгрузки."""
    try:
        value = float(job["variant"].get("cpuOffloadGb") or 0)
    except (TypeError, ValueError):
        return None
    return value if value > 0 else None


def ram_shortage(available_gb: Optional[float], offload_gb_total: float) -> Optional[str]:
    """Выгрузке нужна свободная ОЗУ: вынесенные веса плюс запас системе. Не хватает – не запускаем,
    иначе движок или сам сервер упадут по нехватке памяти посреди загрузки модели."""
    if available_gb is None:
        return None
    need = offload_gb_total * 1.1 + 4
    if available_gb >= need:
        return None
    return (
        f"Для выгрузки весов в ОЗУ нужно около {need:.0f} ГБ свободной памяти "
        f"({offload_gb_total:g} ГБ весов и запас системе), а на стенде свободно {available_gb:.0f} ГБ. "
        "Уменьшите выгрузку, возьмите больше карт или стенд с большей ОЗУ."
    )


def _ram_available_gb(ssh_cfg: SshConfig) -> Optional[float]:
    rc, out, _ = run_ssh_command(ssh_cfg, "awk '/^MemAvailable:/ {print $2}' /proc/meminfo", timeout=20)
    try:
        return int(out.strip()) / 1024 ** 2 if rc == 0 and out.strip() else None
    except ValueError:
        return None


def desired_engine_state(job: dict, process_mode: bool, image_ref: Optional[str], engine: str = "vllm") -> dict:
    """С какими параметрами нужен движок для этой заявки — чтобы понять, можно ли взять уже запущенный."""
    sizing = engine_sizing_args(job)
    variant = job["variant"]
    return {
        "model": variant["model"]["hfId"],
        "tp": max(1, int(variant.get("tp") or 1)),
        "precision": (variant.get("weightsPrecision") or "BF16").upper(),
        "kvPrecision": (variant.get("kvPrecision") or "BF16").upper(),
        "maxModelLen": int(sizing[1]),
        "maxNumSeqs": int(sizing[3]),
        "mode": "process" if process_mode else "docker",
        "image": None if process_mode else image_ref,
        "engine": engine,
        # Движок с другой выгрузкой в ОЗУ не подходит: скорость будет другой
        "cpuOffloadGb": cpu_offload_gb(job),
    }


def engine_state_compatible(current: Optional[dict], desired: dict) -> bool:
    """Запущенный нами движок подходит, если модель, образ, TP и точность те же,
    а контекст и число одновременных запросов не меньше нужных. Иначе результаты
    упрутся в чужие лимиты (так было с --max-num-seqs 8 у шаблона) — перезапускаем."""
    if not isinstance(current, dict):
        return False
    for key in ("model", "tp", "precision", "kvPrecision", "mode", "image", "engine", "cpuOffloadGb"):
        if current.get(key) != desired.get(key):
            return False
    try:
        return (
            int(current.get("maxModelLen") or 0) >= desired["maxModelLen"]
            and int(current.get("maxNumSeqs") or 0) >= desired["maxNumSeqs"]
        )
    except (TypeError, ValueError):
        return False


def _read_engine_state(ssh_cfg: SshConfig) -> Optional[dict]:
    rc, out, _ = run_ssh_command(ssh_cfg, f"cat {_ENGINE_STATE_PATH} 2>/dev/null", timeout=30)
    if rc != 0 or not out.strip():
        return None
    try:
        return json.loads(out.strip().splitlines()[-1])
    except ValueError:
        return None


def _write_engine_state(ssh_cfg: SshConfig, state: Optional[dict]) -> None:
    if state is None:
        run_ssh_command(ssh_cfg, f"rm -f {_ENGINE_STATE_PATH}", timeout=30)
    else:
        run_ssh_command(ssh_cfg, f"cat > {_ENGINE_STATE_PATH}", stdin_data=json.dumps(state) + "\n", timeout=30)


def _process_mode(env_info: dict) -> bool:
    """Движок запускается процессом внутри GPU-контейнера (нет Docker), а не в своём контейнере."""
    return bool(env_info.get("isContainer") or not env_info.get("hasDocker"))


def _stop_our_engine(ssh_cfg: SshConfig, stand: dict) -> None:
    """Останавливает движок, запущенный сервисом (контейнер или группу процессов по PID-файлу)."""
    cname = shlex.quote(_safe_container_name(stand.get("sshEngineContainer")))
    run_ssh_command(
        ssh_cfg,
        f"docker rm -f {cname} >/dev/null 2>&1; "
        'p=$(cat "${TMPDIR:-/tmp}/ai-configurator-engine.pid" 2>/dev/null); '
        '[ -n "$p" ] && kill -TERM -- "-$p" 2>/dev/null; sleep 5; '
        '[ -n "$p" ] && kill -KILL -- "-$p" 2>/dev/null; true',
        timeout=120,
    )
    _write_engine_state(ssh_cfg, None)


def _ensure_engine_running_over_ssh(
    ssh_cfg: SshConfig,
    stand: dict,
    job: dict,
    env_info: dict,
    engine_port: int,
    report_progress: Callable[[str, int, Optional[str], Optional[float]], bool],
    retry_after_driver_reload: bool = False,
) -> tuple[bool, Optional[str]]:
    """Гарантирует, что целевая модель запущена на 127.0.0.1:<engine_port> на стенде (Docker или процесс)."""
    hf_id = job["variant"]["model"]["hfId"]
    local_models = env_info.get("localEngineModels") or []

    if not stand.get("sshAutoManage"):
        # Движком управляет владелец стенда — берём то, что запущено, как есть
        if hf_id in local_models:
            return True, None
        return False, (
            f"Модель {hf_id} не запущена на порту {engine_port} стенда (доступны: {', '.join(local_models) or 'нет'}), "
            f"а подготовка стенда сервисом выключена."
        )

    driver_error = _fix_nvidia_driver_mismatch(ssh_cfg, stand, env_info, report_progress)
    if driver_error:
        return False, driver_error
    driver_reloaded = bool(env_info.get("nvidiaDriverMismatch"))
    if driver_reloaded:
        # Модуль перезагрузили — окружение (GPU, готовность Docker) надо снять заново
        env_info = inspect_remote_environment(ssh_cfg, engine_port=engine_port)

    process_mode = _process_mode(env_info)
    image_ref = None if process_mode else (stand.get("engineImageRef") or default_engine_image(env_info))
    if not process_mode and not image_ref:
        return False, (
            f"Для GPU {gpu_vendor(env_info)} нет образа движка по умолчанию: "
            "укажите образ производителя в настройках стенда"
        )
    kind = engine_kind(stand, image_ref, env_info, process_mode)
    desired = desired_engine_state(job, process_mode, image_ref, kind)
    if hf_id in local_models and engine_state_compatible(_read_engine_state(ssh_cfg), desired):
        # Наш движок с подходящими параметрами уже запущен — тест стартует сразу
        return True, None
    # Иначе (другой образ, модель, меньше контекст/потоков или движок не наш) — перезапускаем
    _write_engine_state(ssh_cfg, None)

    tp = max(1, int(job["variant"].get("tp") or 1))
    offload = cpu_offload_gb(job)
    if offload:
        # Свободная ОЗУ – прямо сейчас, а не по прошлой проверке стенда
        shortage = ram_shortage(_ram_available_gb(ssh_cfg), offload * tp)
        if shortage:
            return False, shortage
    weights_prec = (job["variant"].get("weightsPrecision") or "BF16").upper()
    kv_prec = (job["variant"].get("kvPrecision") or "").upper()
    # 16-битная часть: у FP16-весов и у INT8-весов на карте без BF16 (заявка тогда с KV в FP16)
    dtype = "float16" if weights_prec == "FP16" or kv_prec == "FP16" else "bfloat16"
    # INT8 – готовые INT8-веса: схему квантования движок берёт из конфига модели, флаг не нужен
    quantization = "fp8" if weights_prec == "FP8" else None
    # Без флага движок держит KV в точности модели – тест с «KV в FP8» был бы записан неверно
    kv_cache_dtype = "fp8" if kv_prec == "FP8" else None
    sizing = engine_sizing_args(job)

    cname = _safe_container_name(stand.get("sshEngineContainer"))
    cache_dir = _find_model_cache_dir(ssh_cfg, hf_id, stand.get("sshHfCacheDir"))
    if not cache_dir:
        # Весов на стенде нет – их скачает движок: закрытую модель без доступа отсекаем сразу
        access_error = hf_access_error(hf_id)
        if access_error:
            return False, access_error
        weights_gb = hf_weights_gb(hf_id, hf_token())
        # …не качаем то, что не влезет даже во все карты стенда: десятки гигабайт впустую
        # Выгруженная в ОЗУ часть весов видеопамять не занимает
        vram = stand_vram_gb(env_info, stand)
        offload = cpu_offload_gb(job)
        if vram is not None and offload:
            vram += offload * tp
        too_big = vram_error(vram, weights_gb)
        if too_big:
            return False, too_big
        # …и не начинаем качать, если веса не влезут на диск: иначе падение посреди загрузки
        # и недокачанный кусок, который тоже занимает место
        space_error = disk_space_error(storage_report(ssh_cfg, stand, process_mode), weights_gb)
        if space_error:
            return False, space_error
    if process_mode:
        # Сценарий Б: SSH внутрь GPU-контейнера без DinD — движок запускается процессом
        installed = env_info.get("hasSglang") if kind == "sglang" else env_info.get("hasVllmCli")
        if not installed:
            return False, f"Внутри GPU-контейнера не найден пакет {kind} для прямого запуска модели"
        report_progress(f"Запуск {kind} напрямую внутри GPU-контейнера", 25, None, None)
        # Прежний наш движок останавливает стартовый скрипт ниже; чужой процесс на порту — ошибка
        stop_ours = (
            'd="${TMPDIR:-/tmp}"; p=$(cat "$d/ai-configurator-engine.pid" 2>/dev/null); '
            '[ -n "$p" ] && kill -TERM -- "-$p" 2>/dev/null; '
            'for i in $(seq 1 70); do [ -n "$p" ] && kill -0 -- "-$p" 2>/dev/null || break; '
            '[ "$i" = 60 ] && kill -KILL -- "-$p" 2>/dev/null; sleep 1; done; true'
        )
        run_ssh_command(
            ssh_cfg,
            stop_ours,
            timeout=90,
            cancel_check=heartbeat_check(report_progress, "Остановка прежнего движка", 22),
        )
        port_error = _ensure_port_free(ssh_cfg, engine_port, report_progress)
        if port_error:
            return False, port_error
        # Веса уже на диске — используем их, а не качаем заново
        launch_args = engine_command(
            kind, hf_id, "127.0.0.1", engine_port, dtype, tp, quantization, sizing, cache_dir,
            kv_cache_dtype=kv_cache_dtype, cpu_offload_gb=cpu_offload_gb(job),
        )
        # Безопасный запуск в отдельной сессии с записью PID-файла для последующей очистки
        start_script = (
            "import os, signal, subprocess, tempfile, time\n"
            "from pathlib import Path\n"
            f"cmd = {json.dumps(launch_args)}\n"
            "log_path = Path(tempfile.gettempdir()) / 'ai-configurator-engine.log'\n"
            "pid_path = Path(tempfile.gettempdir()) / 'ai-configurator-engine.pid'\n"
            # Прежний движок (другая модель) держит память GPU — останавливаем его группу процессов
            "if pid_path.exists():\n"
            "    try:\n"
            "        old = int(pid_path.read_text().strip())\n"
            "        os.killpg(old, signal.SIGTERM)\n"
            # Ждём всю группу (вместе с EngineCore), а не только главный процесс
            "        for i in range(70):\n"
            "            os.killpg(old, 0)\n"
            "            if i == 60:\n"
            "                os.killpg(old, signal.SIGKILL)\n"
            "            time.sleep(1)\n"
            "    except (ValueError, ProcessLookupError, PermissionError):\n"
            "        pass\n"
            # Токен Hugging Face приходит через stdin этого скрипта и попадает только в окружение движка
            f"token = {json.dumps(hf_token() or '')}\n"
            "env = dict(os.environ)\n"
            "if token:\n"
            "    env['HF_TOKEN'] = token\n"
            "with open(log_path, 'wb') as lf:\n"
            "    p = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=lf, stderr=lf, start_new_session=True, env=env)\n"
            "pid_path.write_text(str(p.pid), encoding='utf-8')\n"
            "print(p.pid)\n"
        )
        rc, _, err = run_ssh_command(ssh_cfg, "python3 -", stdin_data=start_script, timeout=30)
        if rc != 0:
            return False, f"Не удалось запустить vLLM внутри контейнера: {err}"
    else:
        # Сценарий А: Полноценный GPU-сервер с Docker
        hf_cache = _safe_volume_host_path(stand.get("sshHfCacheDir") or "$HOME/.cache/huggingface")
        reg_domain = stand.get("registryDomain")
        reg_user = stand.get("registryUsername")
        reg_pass = stand.get("registryPassword")
        if report_progress("Скачивание образа движка", 20, None, None):
            return False, "Отменена пользователем"
        pull_timeout = int(os.environ.get("ENGINE_PULL_TIMEOUT_SECONDS", "1800"))
        rc, out, err = run_ssh_command(
            ssh_cfg,
            docker_pull_command(image_ref, reg_domain, reg_user),
            stdin_data=(reg_pass + "\n") if (reg_domain and reg_user and reg_pass) else None,
            timeout=pull_timeout,
            cancel_check=heartbeat_check(report_progress, "Скачивание образа движка", 20),
        )
        if rc == 130:
            return False, "Отменена пользователем"
        if rc != 0:
            detail = redact_secrets((err or out or "").strip()[-600:], [reg_pass, ssh_cfg.secret])
            if "unauthorized" in detail.lower() or "denied" in detail.lower():
                return False, f"Нет доступа к образу {image_ref}: проверьте логин и пароль реестра. {detail}"
            lowered = detail.lower()
            if any(sign in lowered for sign in ("context deadline exceeded", "i/o timeout", "no such host",
                                                "connection refused", "network is unreachable", "tls handshake timeout")):
                return False, (
                    f"Реестр образа {image_ref.split('/')[0]} недоступен со стенда – сеть, DNS или фаервол "
                    f"(реестр может пускать только с разрешённых адресов). {detail}"
                )
            return False, f"Не удалось скачать образ {image_ref} (exit {rc}): {detail}"
        report_progress(f"Запуск Docker-контейнера движка {cname}", 25, None, None)
        if cache_dir:
            # Нашли уже скачанную модель — монтируем этот каталог и указываем его движку
            volume = f"-v {remote_path_arg(_safe_volume_host_path(cache_dir))}:/models-cache "
        else:
            volume = f"-v {remote_path_arg(hf_cache)}:/root/.cache/huggingface "
        # Точка входа задаётся явно: у образов vLLM и SGLang она разная, а команда у нас одна
        engine_args = engine_command(
            kind, hf_id, "0.0.0.0", 8000, dtype, tp, quantization, sizing,
            "/models-cache" if cache_dir else None,
            kv_cache_dtype=kv_cache_dtype, cpu_offload_gb=cpu_offload_gb(job),
        )
        # Сначала удаляем прежний контейнер движка (docker rm -f синхронный), потом ждём порт
        run_ssh_command(
            ssh_cfg,
            f"docker rm -f {shlex.quote(cname)} >/dev/null 2>&1; true",
            timeout=120,
            cancel_check=heartbeat_check(report_progress, "Остановка прежнего движка", 22),
        )
        port_error = _ensure_port_free(ssh_cfg, engine_port, report_progress)
        if port_error:
            return False, port_error
        docker_cmd = (
            f"mkdir -p {remote_path_arg(hf_cache)} && "
            f"docker run -d --name {shlex.quote(cname)} {gpu_docker_args(env_info)} --ipc=host --shm-size=16g "
            f"-p 127.0.0.1:{engine_port}:8000 "
            f"{volume}"
            + ("-e HF_TOKEN " if hf_token() else "")
            + f"--entrypoint {shlex.quote(engine_args[0])} {shlex.quote(image_ref)} "
            + " ".join(shlex.quote(a) for a in engine_args[1:])
        )
        # «-e HF_TOKEN» без значения: Docker берёт его из окружения shell, а туда токен приходит через
        # stdin — в командной строке на стенде (ps, история) его нет
        token = hf_token()
        launch_script = (f"export HF_TOKEN={shlex.quote(token)}\n" if token else "") + docker_cmd + "\n"
        rc, _, err = run_ssh_command(
            ssh_cfg,
            "sh -s",
            stdin_data=launch_script,
            timeout=180,
            cancel_check=heartbeat_check(report_progress, f"Запуск Docker-контейнера движка {cname}", 25),
        )
        if rc != 0:
            if "could not select device driver" in (err or ""):
                return False, (
                    "Docker на стенде не видит GPU: не установлен NVIDIA Container Toolkit. "
                    "Установите пакет nvidia-container-toolkit, выполните "
                    "«nvidia-ctk runtime configure --runtime=docker» и перезапустите Docker."
                )
            return False, f"Не удалось запустить Docker-контейнер движка: {redact_secrets(err or '', [hf_token()])}"

    _write_engine_state(ssh_cfg, desired)

    # Ждём готовности /v1/models на 127.0.0.1:<engine_port>
    # Первый запуск качает веса с Hugging Face — для крупных моделей это десятки минут
    start_timeout = int(os.environ.get("ENGINE_START_TIMEOUT_SECONDS", "1200"))
    deadline = time.monotonic() + start_timeout
    ssh_failures = 0
    while time.monotonic() < deadline:
        if report_progress("Ожидание загрузки весов модели в VRAM", 35, None, None):
            return False, "Отменена пользователем"
        try:
            check = inspect_remote_environment(ssh_cfg, engine_port=engine_port)
            ssh_failures = 0
        except (RuntimeError, ValueError, OSError) as exc:
            # Разовый сбой сети не должен ронять тест: терпим до 6 подряд (~30 с)
            ssh_failures += 1
            if ssh_failures >= 6:
                return False, f"Потеряна связь со стендом по SSH во время загрузки модели: {exc}"
            time.sleep(5)
            continue
        if hf_id in (check.get("localEngineModels") or []):
            return True, None
        # Движок умер — не ждём до таймаута, а сразу показываем причину из его лога
        rc, probe_out, _ = run_ssh_command(ssh_cfg, _engine_probe_command(process_mode, cname), timeout=30)
        probe = probe_out.lstrip()
        if rc == 0 and probe.startswith("DEAD"):
            if driver_reloaded and not retry_after_driver_reload:
                # Первая инициализация CUDA сразу после перезагрузки модуля может сорваться — пробуем ещё раз
                report_progress("Повторный запуск движка после перезагрузки драйвера", 30, None, None)
                time.sleep(10)
                return _ensure_engine_running_over_ssh(
                    ssh_cfg, stand, job, inspect_remote_environment(ssh_cfg, engine_port=engine_port),
                    engine_port, report_progress, retry_after_driver_reload=True,
                )
            return False, summarize_engine_failure(probe[len("DEAD"):])
        time.sleep(5)
    return False, f"Движок на стенде не поднял модель {hf_id} за {start_timeout // 60} мин"


def _cleanup_pipeline(cfg, job_id=None):
    label = "aic.pipeline" if job_id is None else f"aic.pipeline={int(job_id)}"
    command = (f"ids=$(docker ps -aq --filter label={label}) || exit 1; "
               'if [ -n "$ids" ]; then docker rm -f $ids; fi')
    if job_id is None:
        command = "command -v docker >/dev/null || exit 0; " + command
    rc, _, _ = run_ssh_command(cfg, command, timeout=90)
    if rc:
        raise RuntimeError("Не удалось освободить GPU кластера")


def _pipeline_args(job, rank, revision):
    nodes = job["clusterPlan"]["nodes"]
    args = ["serve", job["variant"]["model"]["hfId"], "--revision", revision,
            "--distributed-executor-backend", "mp", "--dtype", "bfloat16",
            "--tensor-parallel-size", str(job["variant"]["tp"]),
            "--pipeline-parallel-size", str(len(nodes)), "--nnodes", str(len(nodes)),
            "--node-rank", str(rank), "--master-addr", nodes[0]["address"],
            "--master-port", "29501", "--gpu-memory-utilization", "0.9",
            *engine_sizing_args(job)]
    if rank:
        return args + ["--headless"]
    return args + ["--host", "127.0.0.1", "--port", str(job["stand"].get("sshEnginePort") or 8000)]


def _execute_pipeline(job, tunnel_manager, report, run_timeout, num_warmups, default_tokenizer):
    nodes = job["clusterPlan"]["nodes"]
    targets = job["clusterNodes"]
    if len(nodes) < 2 or [n["standId"] for n in nodes] != [s["id"] for s in targets]:
        raise ValueError("Состав кластера изменился")
    hf_id = job["variant"]["model"]["hfId"]
    _, meta = _hf_get("https://huggingface.co/api/models/" + hf_id + "?expand=sha", hf_token())
    revision = (meta or {}).get("sha", "")
    if not re.fullmatch("[0-9a-f]{40}", revision):
        raise RuntimeError("Не удалось зафиксировать версию весов Hugging Face")
    tp = int(job["variant"]["tp"])
    image = _DEFAULT_ENGINE_IMAGES["NVIDIA"]
    prepared = []
    gpu_ids = set()
    gpu_names = set()
    started = []
    cancelled = {"error": "Отменена пользователем", "cancelled": True}
    for node, target in zip(nodes, targets):
        address = str(ipaddress.IPv4Address(node["address"]))
        cfg = _build_ssh_config(target)
        stage = f"Проверка узла {target['name']}"
        if report(stage, 15, None, None):
            return None, cancelled
        info = inspect_remote_environment(cfg, engine_port=int(target.get("sshEnginePort") or 8000))
        if not target.get("sshAutoManage") or _process_mode(info) or gpu_vendor(info) != "NVIDIA" or len(info["gpus"]) < tp:
            raise RuntimeError(stage + " – нужны NVIDIA GPU, Docker и автоуправление")
        gpu_names.update(g.get("name") for g in info["gpus"][:tp])
        if len(gpu_names) != 1:
            raise RuntimeError(stage + " – на узлах разные модели GPU")
        rc, devices, _ = run_ssh_command(cfg, "nvidia-smi --query-gpu=uuid --format=csv,noheader")
        selected = set(devices.strip().splitlines()[:tp])
        if rc or len(selected) != tp or selected & gpu_ids:
            raise RuntimeError(stage + " – проверьте число GPU и отсутствие повторяющихся карт")
        gpu_ids.update(selected)
        problem = _prepare_docker_gpu(cfg, target, info, report)
        if problem:
            raise RuntimeError(problem)
        if gpu_occupancy(cfg, "idle", _safe_container_name(target.get("sshEngineContainer"))).get("busy"):
            return None, {"error": stage + " – GPU занята", "requeue": True, "standBusy": True}
        # Only accept a private address configured on this authenticated host.
        rc, device, _ = run_ssh_command(cfg, f"ip -o -4 addr show to {address}/32 | awk '{{print $2}}'")
        device = device.strip().split("@")[0]
        if rc or not re.fullmatch(r"[a-zA-Z0-9_.-]+", device):
            raise RuntimeError(stage + " – адрес отсутствует на сетевых интерфейсах")
        for peer in nodes:
            destination = str(ipaddress.IPv4Address(peer["address"]))
            if destination != address:
                rc, path, _ = run_ssh_command(cfg, f"ip route get {destination} from {address}")
                if rc or f" dev {device} " not in f" {path.strip()} ":
                    raise RuntimeError(stage + " – проверьте маршрут до " + destination)
        rc, _, _ = run_ssh_command(cfg, docker_pull_command(image, None, None), timeout=1200,
                                   cancel_check=heartbeat_check(report, stage, 18))
        if rc:
            raise RuntimeError(stage + " – ошибка загрузки образа vLLM")
        rc, digest, _ = run_ssh_command(cfg, "docker image inspect --format '{{.Id}}' " + shlex.quote(image))
        if rc or not digest.strip() or (prepared and digest != prepared[0][2]):
            raise RuntimeError("Узлы должны использовать одинаковый образ vLLM")
        prepared.append((cfg, address, digest, device))
    name = f"aic-pipeline-{int(job['id'])}"
    try:
        for rank, (cfg, address, digest, device) in enumerate(prepared):
            if report(f"Запуск узла {rank+1} из {len(nodes)}", 25, None, None):
                return None, cancelled
            target = targets[rank]
            if _read_engine_state(cfg):
                _stop_our_engine(cfg, target)
            cache = remote_path_arg(_safe_volume_host_path(target.get("sshHfCacheDir") or "$HOME/.cache/huggingface"))
            args = _pipeline_args(job, rank, revision)
            docker = ["docker", "run", "-d", "--name", name, "--label", f"aic.pipeline={int(job['id'])}",
                      "--network", "host", "--ipc=host", "--gpus", str(tp),
                      "-e", "VLLM_HOST_IP=" + address, "-e", "NCCL_SOCKET_IFNAME==" + device,
                      "-e", "GLOO_SOCKET_IFNAME=" + device, "--entrypoint", "vllm"]
            token = hf_token()
            if token:
                docker.extend(["-e", "HF_TOKEN"])
            script = (f"export HF_TOKEN={shlex.quote(token)}\n" if token else "")
            script += f"mkdir -p {cache} && {shlex.join(docker)} -v {cache}:/root/.cache/huggingface "
            script += shlex.join([digest.strip(), *args])
            started.append(cfg)
            rc, _, err = run_ssh_command(cfg, "sh -s", stdin_data=script + "\n", timeout=90,
                                          cancel_check=heartbeat_check(report, "Запуск кластера", 25))
            if rc:
                raise RuntimeError(f"Узел {rank+1} – " + redact_secrets(err, [token])[-500:])
        deadline = time.monotonic() + int(os.environ.get("ENGINE_START_TIMEOUT_SECONDS", "1200"))
        port = int(targets[0].get("sshEnginePort") or 8000)
        while time.monotonic() < deadline:
            for rank, cfg in enumerate(started):
                if report("Загрузка модели на узлах кластера", 35, None, None):
                    return None, cancelled
                rc, state, _ = run_ssh_command(cfg, "docker inspect --format '{{.State.Running}}' " + name, timeout=15)
                if rc or state.strip() != "true":
                    raise RuntimeError(f"Остановился процесс vLLM на узле {rank+1}")
            info = inspect_remote_environment(started[0], engine_port=port)
            if hf_id in (info.get("localEngineModels") or []):
                break
            time.sleep(4)
        else:
            raise RuntimeError("Истекло время запуска кластера")
        head = dict(targets[0], sshAutoManage=False, sshEngineContainer=name, runtime="vLLM")
        result, failure = _execute_ssh_job(dict(job, stand=head), tunnel_manager, report,
                                           run_timeout, num_warmups, default_tokenizer)
        if result:
            result.pop("telemetry", None)  # A single host sample cannot represent the whole cluster.
            result["raw"]["pipeline"] = {"standIds": [n["standId"] for n in nodes], "revision": revision,
                                         "tp": tp, "pp": len(nodes), "image": prepared[0][2].strip()}
        return result, failure
    finally:
        errors = []
        for cfg in reversed(started):
            try:
                _cleanup_pipeline(cfg, job["id"])
            except Exception as exc:
                errors.append(str(exc))
        if errors:
            raise RuntimeError("Требуется очистка кластера – " + ", ".join(errors))


def execute_ssh_job(
    job: dict,
    tunnel_manager: TunnelManager,
    report_progress: Callable[[str, int, Optional[str], Optional[float]], bool],
    run_timeout: int = 900,
    num_warmups: int = 16,
    default_tokenizer: Optional[str] = None,
) -> tuple[Optional[dict], Optional[dict]]:
    """SSH заявка с личным токеном Hugging Face автора, если он пришёл в задаче."""
    reset = _job_hf_token.set(job.get("hfToken") or None)
    try:
        execute = _execute_pipeline if job.get("clusterPlan") else _execute_ssh_job
        return execute(
            job, tunnel_manager, report_progress, run_timeout, num_warmups, default_tokenizer
        )
    finally:
        _job_hf_token.reset(reset)


def _execute_ssh_job(
    job: dict,
    tunnel_manager: TunnelManager,
    report_progress: Callable[[str, int, Optional[str], Optional[float]], bool],
    run_timeout: int = 900,
    num_warmups: int = 16,
    default_tokenizer: Optional[str] = None,
) -> tuple[Optional[dict], Optional[dict]]:
    """Выполняет SSH заявку: инспекция -> запуск/проверка движка -> SSH Local Tunnel -> vllm bench + телеметрия GPU."""
    stand = job["stand"]
    hf_id = job["variant"]["model"].get("hfId")
    if not hf_id:
        return None, {"error": "В заявке не указан hfId модели", "log": None, "cancelled": False}

    ssh_cfg = _build_ssh_config(stand)
    engine_port = int(stand.get("sshEnginePort") or 8000)

    if report_progress("Подключение по SSH и проверка окружения", 15, None, None):
        return None, {"error": "Отменена пользователем", "log": None, "cancelled": True}

    env_info = inspect_remote_environment(ssh_cfg, engine_port=engine_port)

    # Карта занята чужой задачей – замер был бы занижен: не запускаем, заявка подождёт в очереди
    engine_container = _safe_container_name(stand.get("sshEngineContainer"))
    occupancy = gpu_occupancy(ssh_cfg, "idle", engine_container)
    if occupancy.get("busy"):
        return None, {
            "error": f"Карта занята другой задачей: {occupancy.get('reason')}",
            "log": None,
            "cancelled": False,
            "requeue": True,
            "standBusy": True,
        }

    ok, err_msg = _ensure_engine_running_over_ssh(
        ssh_cfg=ssh_cfg,
        stand=stand,
        job=job,
        env_info=env_info,
        engine_port=engine_port,
        report_progress=report_progress,
    )
    if not ok:
        cancelled = err_msg == "Отменена пользователем"
        return None, {"error": err_msg or "Ошибка подготовки движка", "log": None, "cancelled": cancelled}

    telemetry_samples: list[dict[str, float]] = []
    stop_telemetry = threading.Event()
    # Чужая задача, появившаяся на карте посреди теста: результат тогда ненадёжен
    foreign_during_test: list[str] = []

    def _telemetry_loop() -> None:
        tick = 0
        while not stop_telemetry.is_set():
            sample = sample_remote_gpu_telemetry(ssh_cfg)
            if sample:
                telemetry_samples.append(sample)
            tick += 1
            if tick % 3 == 0 and not foreign_during_test:
                seen = gpu_occupancy(ssh_cfg, "running", engine_container)
                if seen.get("busy") and seen.get("reason"):
                    foreign_during_test.append(str(seen["reason"]))
            stop_telemetry.wait(5.0)

    telemetry_thread = threading.Thread(target=_telemetry_loop, daemon=True)
    telemetry_thread.start()

    try:
        with tunnel_manager.open_local_tunnel(ssh_cfg, remote_port=engine_port) as local_url:
            rtt_ms = measure_http_rtt_ms(local_url, samples=3, timeout=5)
            engine_version = fetch_engine_version(local_url)
            if report_progress("SSH-туннель открыт, запуск бенчмарка", 45, None, rtt_ms):
                return None, {"error": "Отменена пользователем", "log": None, "cancelled": True}

            with tempfile.TemporaryDirectory(prefix="worker_ssh_bench_") as result_dir:
                report_progress("Загрузка токенизатора модели", 48, None, rtt_ms)
                tokenizer, exact_tokenizer = resolve_tokenizer(hf_id, default_tokenizer, result_dir)
                tool_name, tool_version = bench_tool_info(job)
                command = build_bench_command(
                    job=job,
                    base_url=local_url,
                    tokenizer=tokenizer,
                    result_dir=result_dir,
                    num_warmups=num_warmups,
                )
                started_at = now_iso()

                # Прогресс по реально выполненным запросам из полосы tqdm vllm bench: 65% → 95%
                progress_state = {"stage": "Выполняется бенчмарк (SSH-туннель)", "pct": 65}

                def _on_progress(done: int, total: int) -> None:
                    # Сначала vllm bench гонит прогрев (num_warmups запросов) — его в проценты не считаем
                    if total == num_warmups and total != bench_num_prompts(job["load"]["concurrency"]):
                        progress_state["stage"] = f"Прогрев модели: {done} из {total}"
                        return
                    progress_state["stage"] = f"Бенчмарк: {done} из {total} запросов"
                    progress_state["pct"] = 65 + int((95 - 65) * done / total)

                def _should_cancel() -> bool:
                    return report_progress(progress_state["stage"], progress_state["pct"], None, rtt_ms)

                outcome = run_interruptible_command(
                    command=command,
                    env=dict(os.environ),
                    timeout=run_timeout,
                    should_cancel=_should_cancel,
                    tick_interval_s=5.0,
                    on_progress=_on_progress,
                )

                if outcome.cancelled:
                    return None, {"error": "Тест остановлен пользователем", "log": None, "cancelled": True}
                if outcome.timed_out:
                    return None, {
                        "error": f"Таймаут: прогон дольше {run_timeout // 60} минут",
                        "log": redact_secrets(outcome.stderr[-8000:], [ssh_cfg.secret]),
                        "cancelled": False,
                        "cleanupRequired": True,
                    }
                if outcome.returncode != 0:
                    return None, {
                        "error": f"{tool_name} завершился с кодом {outcome.returncode}",
                        "log": redact_secrets(outcome.stderr[-10000:], [ssh_cfg.secret]),
                        "cancelled": False,
                    }

                bench = read_bench_result(job, result_dir)
    finally:
        stop_telemetry.set()
        telemetry_thread.join(timeout=2.0)

    if foreign_during_test:
        return None, {
            "error": "Во время теста на карте появилась другая задача – результат отброшен: "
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

    aggregated_telemetry = _aggregate_telemetry(telemetry_samples)
    runtime = stand.get("runtime") or "vLLM"
    runtime_version = engine_version or stand.get("runtimeVersion") or "не определена"
    payload = bench_json_to_result_payload(
        bench=bench,
        command=command,
        started_at=started_at,
        finished_at=now_iso(),
        runtime=runtime,
        runtime_version=runtime_version,
        num_warmups=num_warmups,
        execution_mode="SSH",
        network_rtt_ms=rtt_ms,
        telemetry=aggregated_telemetry,
        tool=tool_name,
        tool_version=tool_version,
    )
    # Был ли токенизатор именно этой модели (иначе длины в токенах приблизительные)
    payload.setdefault("raw", {})["tokenizerExact"] = exact_tokenizer
    return payload, None


def _aggregate_telemetry(samples: list[dict[str, float]]) -> Optional[dict[str, float]]:
    if not samples:
        return None
    vrams = [s["peakVramGb"] for s in samples if "peakVramGb" in s]
    utils = [s["gpuUtilizationPct"] for s in samples if "gpuUtilizationPct" in s]
    powers = [s["gpuPowerWatts"] for s in samples if "gpuPowerWatts" in s]
    out: dict[str, float] = {}
    if vrams:
        out["peakVramGb"] = round(max(vrams), 2)
    if utils:
        out["gpuUtilizationPct"] = round(sum(utils) / len(utils), 2)
    if powers:
        out["gpuPowerWatts"] = round(sum(powers) / len(powers), 2)
    return out or None
