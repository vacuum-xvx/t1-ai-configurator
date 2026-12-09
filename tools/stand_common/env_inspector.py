"""Инспекция удалённого SSH-окружения (полноценный GPU-сервер vs GPU-контейнер без Docker/DinD),
сбор удалённой телеметрии GPU и безопасная очистка зависших процессов бенчмарка."""
from __future__ import annotations

import json
from typing import Optional

from .bench_core import parse_nvidia_smi_csv
from .ssh_client import SshConfig, run_ssh_command

_INSPECT_SCRIPT = r"""
import json, os, shutil, subprocess, urllib.request

def run(cmd, timeout=10):
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        return p.returncode, p.stdout.strip(), p.stderr.strip()
    except Exception as e:
        return 1, "", str(e)

is_container = os.path.exists("/.dockerenv") or os.path.exists("/run/.containerenv")
if not is_container:
    try:
        with open("/proc/1/cgroup", encoding="utf-8", errors="ignore") as f:
            cg = f.read()
        if any(tok in cg for tok in ("docker", "containerd", "kubepods", "lxc")):
            is_container = True
    except OSError:
        pass

docker_rc, docker_ver, _ = run(["docker", "info", "--format", "{{.ServerVersion}}"], timeout=8)
has_docker = docker_rc == 0 and bool(docker_ver)

is_root = os.geteuid() == 0
sudo_rc, _, _ = run(["sudo", "-n", "true"], timeout=5)
has_sudo = is_root or sudo_rc == 0

# Движки, которые можно запустить процессом прямо в GPU-контейнере без Docker
has_vllm = shutil.which("vllm") is not None
if not has_vllm:
    rc_v, _, _ = run(["python3", "-c", "import vllm"], timeout=8)
    has_vllm = rc_v == 0
rc_s, _, _ = run(["python3", "-c", "import sglang"], timeout=8)
has_sglang = rc_s == 0

disk_free_gb = None
try:
    st = os.statvfs(os.path.expanduser("~"))
    disk_free_gb = round((st.f_bavail * st.f_frsize) / (1024 ** 3), 1)
except OSError:
    pass

gpus = []
nv_rc, nv_out, nv_err = run([
    "nvidia-smi",
    "--query-gpu=name,memory.total,driver_version",
    "--format=csv,noheader,nounits",
], timeout=8)
if nv_rc == 0 and nv_out:
    for line in nv_out.splitlines():
        parts = [p.strip() for p in line.split(",")]
        if len(parts) >= 2:
            vram_gb = round(float(parts[1]) / 1024.0, 1) if parts[1].replace(".", "", 1).isdigit() else None
            gpus.append({
                "vendor": "NVIDIA",
                "name": parts[0],
                "vramGb": vram_gb,
                "driver": parts[2] if len(parts) > 2 else None,
            })
# Драйвер NVIDIA обновился (часто — автообновление Ubuntu), а модуль ядра остался старым до перезагрузки
nvidia_driver_mismatch = nv_rc != 0 and "mismatch" in (nv_out + " " + nv_err).lower()
if nvidia_driver_mismatch:
    gpus.append({"vendor": "NVIDIA", "name": "NVIDIA GPU (драйвер требует перезагрузки)", "vramGb": None})
elif nv_rc != 0:
    mx_rc, mx_out, _ = run(["mx-smi"], timeout=8)
    if mx_rc == 0 and "metax" in mx_out.lower():
        # Объём памяти mx-smi в простом выводе не даёт – не выдумываем, его подтвердит каталог
        gpus.append({"vendor": "MetaX", "name": "MetaX GPU", "vramGb": None})
    elif os.path.exists("/dev/kfd"):
        # AMD ROCm: имя карты берём из rocm-smi, если он есть
        amd_rc, amd_out, _ = run(["rocm-smi", "--showproductname", "--csv"], timeout=8)
        names = []
        if amd_rc == 0:
            for line in amd_out.splitlines()[1:]:
                cells = [c.strip() for c in line.split(",")]
                if len(cells) > 1 and cells[1]:
                    names.append(cells[1])
        for name in names or ["AMD GPU"]:
            gpus.append({"vendor": "AMD", "name": name, "vramGb": None})

# Готов ли Docker отдавать GPU контейнерам: для NVIDIA нужен NVIDIA Container Toolkit
docker_gpu_ready = None
if has_docker and gpus:
    vendor = gpus[0]["vendor"]
    if vendor == "NVIDIA":
        docker_gpu_ready = bool(shutil.which("nvidia-container-runtime-hook") or shutil.which("nvidia-ctk"))
    else:
        docker_gpu_ready = True

engine_port = int(os.environ.get("CHECK_ENGINE_PORT", "8000"))
local_models = []
try:
    with urllib.request.urlopen(f"http://127.0.0.1:{engine_port}/v1/models", timeout=3) as resp:
        data = json.loads(resp.read() or b"{}")
    for item in data.get("data", []):
        if isinstance(item, dict) and item.get("id"):
            local_models.append(item["id"])
except Exception:
    pass

hw_desc = ""
if gpus:
    first = gpus[0]
    vram_part = f" {int(round(first['vramGb']))} ГБ" if first.get("vramGb") else ""
    hw_desc = f"{len(gpus)}× {first['name']}{vram_part} · {first['vendor']}"
else:
    hw_desc = "CPU-окружение (GPU не обнаружен)"

print(json.dumps({
    "hostname": os.uname().nodename,
    "isContainer": is_container,
    "hasDocker": has_docker,
    "dockerVersion": docker_ver or None,
    "isRoot": is_root,
    "hasPasswordlessSudo": has_sudo,
    "hasVllmCli": has_vllm,
    "hasSglang": has_sglang,
    "dockerGpuReady": docker_gpu_ready,
    "nvidiaDriverMismatch": nvidia_driver_mismatch,
    "diskFreeGb": disk_free_gb,
    "gpus": gpus,
    "hardwareDescription": hw_desc,
    "localEngineModels": local_models,
}, ensure_ascii=False))
"""

_CLEANUP_SCRIPT = r"""
import os, signal, tempfile
from pathlib import Path

killed = []
for name in ("ai-configurator-bench.pid", "ai-configurator-engine.pid"):
    pid_file = Path(tempfile.gettempdir()) / name
    if not pid_file.exists():
        continue
    try:
        pid = int(pid_file.read_text(encoding="utf-8").strip())
        os.killpg(pid, signal.SIGTERM)
        killed.append(pid)
    except Exception:
        pass
    try:
        pid_file.unlink(missing_ok=True)
    except OSError:
        pass
# Docker-вариант: контейнер движка и файл состояния движка
import shutil, subprocess
if shutil.which("docker"):
    subprocess.run(["docker", "rm", "-f", os.environ.get("ENGINE_CONTAINER", "ai-configurator-engine")],
                   capture_output=True, timeout=60)
try:
    (Path(tempfile.gettempdir()) / "ai-configurator-engine.json").unlink(missing_ok=True)
except OSError:
    pass
print("CLEANED:" + ",".join(str(p) for p in killed))
"""


def inspect_remote_environment(cfg: SshConfig, engine_port: int = 8000) -> dict:
    """Определяет реальные возможности удалённого SSH-окружения (хост с Docker vs GPU-контейнер без DinD)."""
    remote_cmd = f"CHECK_ENGINE_PORT={int(engine_port)} python3 -"
    rc, stdout, stderr = run_ssh_command(cfg, remote_cmd, stdin_data=_INSPECT_SCRIPT, timeout=30)
    if rc != 0:
        raise RuntimeError(f"Ошибка SSH-инспекции (exit {rc}): {stderr.strip() or stdout.strip()}")
    lines = [line.strip() for line in stdout.splitlines() if line.strip()]
    if not lines:
        raise RuntimeError("SSH-инспекция не вернула данных")
    return json.loads(lines[-1])


def sample_remote_gpu_telemetry(cfg: SshConfig) -> Optional[dict[str, float]]:
    """Снимает мгновенную телеметрию GPU по SSH через nvidia-smi (если доступна)."""
    rc, stdout, _ = run_ssh_command(
        cfg,
        "nvidia-smi --query-gpu=memory.used,utilization.gpu,power.draw --format=csv,noheader,nounits",
        timeout=10,
    )
    if rc != 0 or not stdout.strip():
        return None
    return parse_nvidia_smi_csv(stdout)


def cleanup_remote_benchmark(cfg: SshConfig) -> str:
    """Останавливает зависшие группы процессов бенчмарка/движка на стенде по PID-файлам."""
    rc, stdout, stderr = run_ssh_command(cfg, "python3 -", stdin_data=_CLEANUP_SCRIPT, timeout=90)
    if rc != 0:
        raise RuntimeError(f"Не удалось очистить процессы на стенде (exit {rc}): {stderr.strip() or stdout.strip()}")
    return stdout.strip()
