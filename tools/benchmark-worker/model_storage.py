"""Диск стенда: где лежат скачанные модели, сколько места свободно и удаление модели.

Веса движок кладёт в кэш Hugging Face (папки models--org--name). Шаблоны стендов держат его
в разных местах, поэтому смотрим те же каталоги, что и поиск уже скачанной модели.
Скрипты выполняются на стенде через «python3 -», параметры – через переменные окружения.
"""
from __future__ import annotations

import json
import os
import re
import shlex
import urllib.error
import urllib.parse
import urllib.request
from typing import Optional

from stand_common.ssh_client import SshConfig, run_ssh_command

# org/name с Hugging Face – из него собирается имя папки; путь со стенда сюда не попадает
HF_ID_RE = re.compile(r"^[A-Za-z0-9][\w.-]*/[\w.-]+$")

# Общая часть: каталоги кэша. PREFERRED – папка из настроек стенда
_ROOTS = r"""
import json, os, shutil

def expand(path):
    return os.path.expanduser(os.path.expandvars(path)) if path else ""

def roots():
    preferred = expand(os.environ.get("PREFERRED", ""))
    hf_home = os.environ.get("HF_HOME", "")
    found, seen = [], set()
    for path in [preferred, preferred and os.path.join(preferred, "hub"),
                 os.environ.get("HF_HUB_CACHE", ""), hf_home and os.path.join(hf_home, "hub"),
                 "/workspace/models", "/models", "/data/models", expand("~/.cache/huggingface/hub")]:
        if not path or not os.path.isdir(path):
            continue
        real = os.path.realpath(path)
        if real not in seen:
            seen.add(real)
            found.append(path)
    return found
"""

STORAGE_SCRIPT = _ROOTS + r"""
WEIGHTS = (".safetensors", ".bin", ".gguf", ".pt")

def size_of(path):
    # Размер того, на что указывают файлы: снапшоты HF – ссылки на blobs, а blobs или веса могут
    # лежать на другом диске (вынесенный кэш, смонтированный том). Каждый настоящий файл – один раз
    total, seen_files, seen_dirs = 0, set(), set()
    stack = [path]
    while stack:
        current = stack.pop()
        real = os.path.realpath(current)
        if real in seen_dirs:
            continue
        seen_dirs.add(real)
        try:
            entries = list(os.scandir(current))
        except OSError:
            continue
        for entry in entries:
            try:
                st = os.stat(entry.path)  # по ссылке – размер цели
            except OSError:
                continue  # битая ссылка
            if entry.is_dir():
                stack.append(entry.path)
            elif (st.st_dev, st.st_ino) not in seen_files:
                seen_files.add((st.st_dev, st.st_ino))
                total += st.st_size
    return total

def complete(path):
    snaps = os.path.join(path, "snapshots")
    has_weights = False
    for base, dirs, files in os.walk(snaps):
        if any(name.endswith(WEIGHTS) for name in files):
            has_weights = True
            break
    blobs = os.path.join(path, "blobs")
    partial = os.path.isdir(blobs) and any(n.endswith(".incomplete") for n in os.listdir(blobs))
    return has_weights and not partial

models = {}
for root in roots():
    try:
        names = os.listdir(root)
    except OSError:
        continue
    for name in names:
        if not name.startswith("models--") or "--" not in name[len("models--"):]:
            continue
        org, repo = name[len("models--"):].split("--", 1)
        hf_id = org + "/" + repo
        path = os.path.join(root, name)
        if os.path.islink(path) or not os.path.isdir(path):
            continue
        item = models.setdefault(hf_id, {"hfId": hf_id, "sizeGb": 0.0, "complete": False})
        item["sizeGb"] = round(item["sizeGb"] + size_of(path) / 1024 ** 3, 1)
        item["complete"] = item["complete"] or complete(path)

# Свободное место там, куда движок будет качать: ближайший существующий каталог
target = (expand(os.environ.get("DOWNLOAD_DIR", "")) or expand(os.environ.get("HF_HOME", ""))
          or expand("~/.cache/huggingface"))
probe = target
while probe and not os.path.exists(probe):
    parent = os.path.dirname(probe.rstrip("/"))
    if parent == probe:
        break
    probe = parent
free_gb = None
try:
    st = os.statvfs(probe or "/")
    free_gb = round(st.f_bavail * st.f_frsize / 1024 ** 3, 1)
except OSError:
    pass

print(json.dumps({
    "freeGb": free_gb,
    "path": target,
    "models": sorted(models.values(), key=lambda item: -item["sizeGb"]),
}, ensure_ascii=False))
"""

DELETE_SCRIPT = _ROOTS + r"""
hf_id = os.environ["HF_ID"]
org, repo = hf_id.split("/", 1)
name = "models--" + org + "--" + repo
deleted, freed = [], 0
for root in roots():
    target = os.path.join(root, name)
    # Только прямой подкаталог кэша с ровно этим именем и не ссылка – больше ничего не трогаем
    if os.path.islink(target) or not os.path.isdir(target):
        continue
    if os.path.dirname(os.path.realpath(target)) != os.path.realpath(root):
        continue
    for base, dirs, files in os.walk(target):
        for file in files:
            full = os.path.join(base, file)
            if not os.path.islink(full):
                try:
                    freed += os.lstat(full).st_size
                except OSError:
                    pass
    shutil.rmtree(target)
    deleted.append(target)
print(json.dumps({"deleted": deleted, "freedGb": round(freed / 1024 ** 3, 1)}, ensure_ascii=False))
"""


def download_dir(stand: dict, process_mode: bool) -> str:
    """Куда движок скачает веса: в Docker – смонтированный кэш, процессом – HF_HOME стенда
    (пустая строка: скрипт на стенде сам возьмёт HF_HOME или ~/.cache/huggingface)."""
    if process_mode:
        return ""
    return stand.get("sshHfCacheDir") or "$HOME/.cache/huggingface"


def _env(values: dict[str, Optional[str]]) -> str:
    return " ".join(f"{key}={shlex.quote(value)}" for key, value in values.items() if value)


def _last_json(stdout: str) -> Optional[dict]:
    lines = [line for line in (stdout or "").splitlines() if line.strip()]
    try:
        value = json.loads(lines[-1]) if lines else None
    except ValueError:
        return None
    return value if isinstance(value, dict) else None


def storage_report(cfg: SshConfig, stand: dict, process_mode: bool) -> Optional[dict]:
    """{freeGb, path, models: [{hfId, sizeGb, complete}]}; None – стенд не ответил."""
    env = _env({"PREFERRED": stand.get("sshHfCacheDir"), "DOWNLOAD_DIR": download_dir(stand, process_mode)})
    try:
        rc, out, _ = run_ssh_command(cfg, f"{env} python3 -", stdin_data=STORAGE_SCRIPT, timeout=120)
    except Exception:
        return None
    return _last_json(out) if rc == 0 else None


def delete_cached_model(cfg: SshConfig, stand: dict, hf_id: str) -> dict:
    """Удаляет папку модели из кэша на стенде. ValueError – некорректный ID, RuntimeError – сбой."""
    if not HF_ID_RE.match(hf_id or "") or ".." in hf_id:
        raise ValueError(f"Некорректный ID модели: {hf_id!r}")
    env = _env({"PREFERRED": stand.get("sshHfCacheDir"), "HF_ID": hf_id})
    rc, out, err = run_ssh_command(cfg, f"{env} python3 -", stdin_data=DELETE_SCRIPT, timeout=600)
    report = _last_json(out) if rc == 0 else None
    if report is None:
        raise RuntimeError(f"Не удалось удалить модель со стенда: {(err or out or '').strip()[-300:]}")
    return report


def hf_weights_gb(hf_id: str, token: Optional[str]) -> Optional[float]:
    """Сколько весят файлы весов модели на Hugging Face – столько движок и скачает.

    Берём *.safetensors (vLLM и SGLang качают их, если они есть), иначе *.bin. Папки вроде
    original/ (второй формат тех же весов) не считаем. None – узнать не удалось.
    """
    endpoint = (os.environ.get("HF_ENDPOINT") or "https://huggingface.co").rstrip("/")
    url = f"{endpoint}/api/models/{urllib.parse.quote(hf_id, safe='/')}?blobs=true"
    request = urllib.request.Request(url)
    if token:
        request.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            info = json.loads(response.read(5_000_000))
    except (urllib.error.URLError, OSError, ValueError):
        return None
    files = [
        item for item in (info.get("siblings") or [])
        if isinstance(item, dict) and "/" not in str(item.get("rfilename", ""))
    ]
    for suffix in (".safetensors", ".bin"):
        sizes = [item.get("size") for item in files if str(item.get("rfilename", "")).endswith(suffix)]
        if sizes and all(isinstance(size, (int, float)) for size in sizes):
            return round(sum(sizes) / 1024 ** 3, 1)
    return None


def _gb(value: float) -> str:
    return f"{value:g}".replace(".", ",")


def disk_space_error(report: Optional[dict], need_gb: Optional[float]) -> Optional[str]:
    """Не хватит места на веса – текст для пользователя со списком того, что можно удалить."""
    if not report or need_gb is None or report.get("freeGb") is None:
        return None
    free = float(report["freeGb"])
    # Запас 10% и 2 ГБ: токенизатор, конфиги и временные файлы загрузки
    need = need_gb * 1.1 + 2
    if free >= need:
        return None
    models = report.get("models") or []
    listed = ", ".join(f"{m['hfId']} ({_gb(m['sizeGb'])} ГБ)" for m in models[:5])
    hint = f" На стенде лежат: {listed} – ненужные можно удалить в карточке стенда." if listed else ""
    return (
        f"Не хватит места на диске стенда: весам нужно ≈ {_gb(need_gb)} ГБ, "
        f"свободно {_gb(free)} ГБ в {report.get('path') or 'папке загрузки'}.{hint}"
    )


def stand_vram_gb(env_info: Optional[dict], stand: dict) -> Optional[float]:
    """Сколько видеопамяти на всех картах стенда, ГБ. None – не знаем, не ограничиваем.

    Берём то, что показал сам стенд (nvidia-smi), а если он объём не дал (MetaX, AMD) –
    карточку стенда: память карты по каталогу × карт на стенде.
    """
    gpus = (env_info or {}).get("gpus") or []
    measured = [g.get("vramGb") for g in gpus]
    if measured and all(isinstance(v, (int, float)) and v > 0 for v in measured):
        return round(float(sum(measured)), 1)
    per_card = stand.get("gpuVramGb")
    count = stand.get("gpuCount")
    if isinstance(per_card, (int, float)) and per_card > 0 and isinstance(count, int) and count > 0:
        return float(per_card * count)
    return None


def vram_error(total_vram_gb: Optional[float], weights_gb: Optional[float]) -> Optional[str]:
    """Веса больше всей видеопамяти стенда – модель не запустится ни при каком TP: не качаем.

    Сравниваем только веса с полной памятью, без запаса: впритык (как 27B на 64 ГБ) пробуем,
    движок сам скажет, хватило ли места под KV-кэш.
    """
    if total_vram_gb is None or weights_gb is None or weights_gb <= total_vram_gb:
        return None
    return (
        f"Модель не влезет в видеопамять стенда: веса ≈ {_gb(weights_gb)} ГБ, "
        f"а на всех картах стенда {_gb(total_vram_gb)} ГБ. Веса не скачиваем – возьмите "
        f"модель поменьше, вариант в FP8, INT8 или INT4, либо стенд с большим числом карт."
    )
