"""Нормализация названий GPU и платформ: из «Видеокарта NVIDIA H100 OEM 80GB HBM2e [900-…]»
и «NVIDIA H100 PCIe 80GB» получаем сравнимые ключи (модель, память, форм-фактор).

Правило сопоставления строгое: лучше «не распознано», чем чужая цена в каталоге.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

# Слова, которые не отличают одну модель от другой
_STOPWORDS = {
    "видеокарта", "графический", "ускоритель", "вычислительный", "модуль", "карта", "серверная",
    "nvidia", "amd", "huawei", "intel", "oem", "bulk", "retail", "tray", "new", "original",
    "tesla", "radeon", "instinct", "tensor", "core", "gpu", "accelerator", "card", "graphics",
    "hbm", "hbm2", "hbm2e", "hbm3", "hbm3e", "gddr6", "gddr6x", "gddr7", "ecc", "memory", "with",
    "passive", "active", "cooling", "fan", "fanless", "for", "server", "datacenter", "data", "center",
    "pci", "express", "gen4", "gen5", "x16", "dual", "slot", "fhfl", "fh", "fl",
    "в", "и", "с", "для", "пассивное", "активное", "охлаждение", "версия",
    # Бренды игровых карт и сборщиков: RTX 4090 от GIGABYTE и от NVIDIA – одна модель GPU
    "geforce", "quadro", "gigabyte", "asus", "msi", "palit", "inno3d", "zotac", "pny", "leadtek",
    "manli", "colorful", "gainward", "galax", "kfa2", "sapphire", "xfx", "powercolor", "biostar",
    "founders", "edition", "turbo", "blower", "gaming", "oc",
}
# Форм-факторы: сравниваются отдельно от модели
_FORM_FACTORS = {"sxm": "SXM", "sxm2": "SXM", "sxm3": "SXM", "sxm4": "SXM", "sxm5": "SXM",
                 "sxm6": "SXM", "oam": "OAM", "pcie": "PCIe", "mxm": "MXM"}
# Память: «80GB», «141 ГБ», «24G»; цифры внутри названия модели («L40G») – не память
_MEMORY = re.compile(r"(?<![0-9a-zа-яё])(\d{1,4})\s*(?:gb|гб|g)\b", re.IGNORECASE)
_BRACKETS = re.compile(r"\[[^\]]*\]|\([^)]*\)")
_SPLIT = re.compile(r"[^0-9a-zа-яё+]+")


@dataclass(frozen=True)
class GpuKey:
    model: frozenset[str]
    memory_gb: int | None
    form_factor: str | None  # SXM / OAM / PCIe / MXM; None – не указан

    def label(self) -> str:
        return f"{' '.join(sorted(self.model))} {self.memory_gb or '?'}GB {self.form_factor or '?'}"


def form_factor(value: str | None) -> str | None:
    if not value:
        return None
    return _FORM_FACTORS.get(value.strip().lower().replace("-", "").replace(" ", ""))


def gpu_key(name: str, *, memory_gb: int | None = None, ff: str | None = None) -> GpuKey:
    """Ключ GPU. memory_gb и ff из полей каталога важнее того, что написано в названии."""
    text = _BRACKETS.sub(" ", name.lower()).replace("×", "x")
    found_memory = None
    for match in _MEMORY.finditer(text):
        found_memory = int(match.group(1))
    text = _MEMORY.sub(" ", text)

    model: set[str] = set()
    found_ff = None
    for token in _SPLIT.split(text):
        if not token or token in _STOPWORDS:
            continue
        if token in _FORM_FACTORS:
            found_ff = _FORM_FACTORS[token]
            continue
        model.add(token)
    return GpuKey(
        model=frozenset(model),
        memory_gb=memory_gb if memory_gb is not None else found_memory,
        form_factor=form_factor(ff) or found_ff,
    )


def gpu_matches(catalog: GpuKey, offer: GpuKey) -> bool:
    """Та же модель, та же память, совместимый форм-фактор.

    Модель – равенство наборов слов: «H100» ≠ «H100 NVL», «RTX PRO 6000 Server» ≠ «… Workstation».
    Видеокарта без указанного форм-фактора считается PCIe; модули SXM/OAM всегда подписаны.
    """
    if not catalog.model or catalog.model != offer.model:
        return False
    if catalog.memory_gb is None or catalog.memory_gb != offer.memory_gb:
        return False
    catalog_ff = catalog.form_factor or "PCIe"
    offer_ff = offer.form_factor or "PCIe"
    return catalog_ff == offer_ff


# ---------- Платформы ----------

# Код модели платформы: буквы+цифры через дефис, например SYS-421GE-TNRT3, ESC8000A-E13, 4124GS-TNR
# Границы – не \b: у «4124GS-TNR+» плюс входит в код и отличает модель от «4124GS-TNR»
_PLATFORM_CODE = re.compile(
    r"(?<![a-z0-9+-])(?=[a-z0-9+-]*\d)(?=[a-z0-9+-]*[a-z])[a-z0-9]+(?:-[a-z0-9+]+)+(?![a-z0-9+-])"
)


def platform_codes(name: str) -> set[str]:
    """Коды моделей из названия: «Supermicro SYS-421GE-TNRT3» → {'sys-421ge-tnrt3', '421ge-tnrt3'}."""
    codes = set()
    for code in _PLATFORM_CODE.findall(name.lower()):
        if len(code) < 6:
            continue
        codes.add(code)
        # «SYS-»/«AS-» у Supermicro часто опускают
        stripped = re.sub(r"^(sys|as|ars)-", "", code)
        if stripped != code and len(stripped) >= 6:
            codes.add(stripped)
    return codes


def platform_matches(catalog_name: str, offer_title: str) -> bool:
    """Совпадает хотя бы один код модели целиком; «4124GS-TNR» ≠ «4124GS-TNR+»."""
    catalog = platform_codes(catalog_name)
    if not catalog:
        return False
    offer = platform_codes(offer_title)
    return bool(catalog & offer)
