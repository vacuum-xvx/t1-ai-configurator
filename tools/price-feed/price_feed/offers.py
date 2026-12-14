"""Единый формат предложения из любого прайса – то, что сервис кэширует и отдаёт по API."""
from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Literal

# cpu/ram/disk/nic – комплектующие сборки: только для поиска в мастере, в каталог не пишутся
Kind = Literal["gpu", "platform", "cpu", "ram", "disk", "nic"]

# НДС для пересчёта, если в прайсе есть только цена с НДС (с 2026 года – 22%)
VAT_RATE = 0.22


@dataclass
class Offer:
    source: str  # код источника: "serverbox"
    sku: str  # артикул поставщика – стабильный ключ строки
    kind: Kind
    title: str
    brand: str = ""
    price_rub: float | None = None  # без НДС; None – «по запросу»
    price_with_vat_rub: float | None = None
    vat_derived: bool = False  # True – цену без НДС посчитали сами из цены с НДС
    url: str = ""
    availability: str = ""
    lead_time: str = ""
    # Заполняется при сопоставлении с каталогом
    catalog_id: int | None = None
    catalog_name: str | None = None
    extra: dict = field(default_factory=dict)

    def to_dict(self) -> dict:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict) -> "Offer":
        known = {f for f in cls.__dataclass_fields__}  # noqa: SLF001
        return cls(**{k: v for k, v in data.items() if k in known})


def parse_price(raw: str | None) -> float | None:
    """'4922622.95' / '4 922 622,95' / '' → число или None; ноль и мусор – None."""
    if raw is None:
        return None
    text = str(raw).replace(" ", "").replace(" ", "").replace(",", ".").strip()
    if not text:
        return None
    try:
        value = float(text)
    except ValueError:
        return None
    return value if value > 0 else None
