"""Комплектующие сборки: процессоры, оперативная память, накопители и сетевые карты.

В каталог их не пишем и с каталогом не сопоставляем: они нужны мастеру сборки, чтобы найти
деталь в прайсе и подставить её параметры и цену. Параметры берём из «Характеристик»
(Server-box) или из названия (ServerFlow); чего нет – не выдумываем.
"""
from __future__ import annotations

import re

COMPONENT_KINDS = ("cpu", "ram", "disk", "nic")

# Начало названия → вид. Коммутаторы, кабели, патч-корды и модули сюда не попадают.
_PREFIXES: tuple[tuple[str, str], ...] = (
    ("процессор", "cpu"),
    ("оперативная память", "ram"),
    ("модуль памяти", "ram"),
    ("жесткий диск", "disk"),
    ("жёсткий диск", "disk"),
    ("ssd-накопитель", "disk"),
    ("ssd накопитель", "disk"),
    ("накопитель ssd", "disk"),
    ("сетевая карта", "nic"),
    ("сетевой адаптер", "nic"),
)


def component_kind(title: str) -> str | None:
    lower = title.replace("​", "").strip().lower()
    for prefix, kind in _PREFIXES:
        if lower.startswith(prefix):
            return kind
    return None


def _specs(raw: str) -> dict[str, str]:
    """«Сокет: AM5 · Количество ядер, Шт: 4» → {"сокет": "AM5", "количество ядер, шт": "4"}."""
    result = {}
    for part in raw.split("·"):
        name, sep, value = part.partition(":")
        if sep:
            result[name.strip().lower()] = value.strip()
    return result


def _number(text: str | None) -> float | None:
    if not text:
        return None
    match = re.search(r"\d+(?:[.,]\d+)?", text)
    return float(match.group().replace(",", ".")) if match else None


def _int(text: str | None) -> int | None:
    value = _number(text)
    return int(value) if value is not None else None


def _size_tb(text: str) -> float | None:
    """«3.84TB» → 3.84, «960GB» → 0.96."""
    match = re.search(r"(\d+(?:[.,]\d+)?)\s*(TB|ТБ|GB|ГБ)\b", text, re.I)
    if not match:
        return None
    value = float(match.group(1).replace(",", "."))
    return round(value if match.group(2).upper() in ("TB", "ТБ") else value / 1000, 3)


def component_extra(kind: str, title: str, characteristics: str = "") -> dict:
    """Параметры детали, которые мастер сборки подставит в поля."""
    specs = _specs(characteristics)
    extra: dict = {}
    if kind == "cpu":
        tdp = _int(specs.get("tdp (тепловыделение), w"))
        if tdp is None:
            match = re.search(r"(\d{2,3})\s*W\b", title)
            tdp = int(match.group(1)) if match else None
        cores = _int(specs.get("количество ядер, шт"))
        if cores is None:
            match = re.search(r"\((\d+)c/", title)
            cores = int(match.group(1)) if match else None
        extra = {"tdpW": tdp, "cores": cores, "socket": specs.get("сокет (разъем процессора)")}
    elif kind == "ram":
        size = specs.get("объем модуля") or title
        match = re.search(r"(\d+)\s*GB", size, re.I)
        extra = {
            "moduleGb": int(match.group(1)) if match else None,
            "standard": specs.get("стандарт памяти"),
        }
    elif kind == "disk":
        extra = {
            "capacityTb": _size_tb(specs.get("объем накопителя") or title),
            "interface": specs.get("интерфейс подключения накопителя")
            or specs.get("интерфейс подключения"),
        }
    elif kind == "nic":
        ports = _int(specs.get("количество портов"))
        speed = specs.get("скорость порта")
        if ports is None or speed is None:
            match = re.search(r"\((\d+)x\s*\S+\s+(\d+)\s*G", title, re.I)
            if match:
                ports, speed = ports or int(match.group(1)), speed or match.group(2) + "G"
        extra = {"ports": ports, "portSpeed": speed}
    return {key: value for key, value in extra.items() if value not in (None, "")}
