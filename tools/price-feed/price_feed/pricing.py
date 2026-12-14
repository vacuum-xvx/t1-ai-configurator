"""Сопоставление предложений с каталогом и расчёт действующей цены.

Методика (docs/data-sources.md): цена без НДС; если источников несколько – среднее.
У одного поставщика бывает несколько подходящих строк (H100 HBM2e и HBM3) – берём минимальную,
затем усредняем по поставщикам. Нет ни одной цены – каталог не трогаем.
"""
from __future__ import annotations

import re
from dataclasses import asdict, dataclass, field
from datetime import date

from .normalize import gpu_key, gpu_matches, platform_matches
from .offers import Offer

GPU_FIELDS = (
    "name", "vramGb", "memoryBandwidthTbS", "tflopsFp16", "tflopsFp8", "tflopsFp4", "powerW",
    "formFactor", "priceRub", "supportedPrecisions", "source", "sourceDate", "priceSource",
    "priceDate",
)
PLATFORM_FIELDS = (
    "name", "manufacturer", "gpuSlots", "gpuFormFactor", "nvlink", "cpuCount", "cpuTdpW",
    "otherPowerW", "priceWithoutGpuRub", "source", "sourceDate", "comment",
)
# У платформы нет полей «источник/дата цены» – пишем служебную строку в комментарий
COMPOSED_NOTE = "[Цена из прайсов"
PRICE_NOTE = re.compile(r"\n?\[Цена: [^\]]*\]")
SAME_PRICE_TOLERANCE = 0.005  # разница меньше 0,5% – цену не трогаем


@dataclass
class Proposal:
    kind: str
    catalog_id: int
    catalog_name: str
    current_price: float | None
    new_price: float | None
    offers: list[dict] = field(default_factory=list)  # минимальная строка от каждого поставщика
    # same – цена не изменилась; update – обновить; held – слишком резкое изменение, ждёт человека;
    # no-offers – ни у кого нет цены; applied/failed – итог записи в каталог
    state: str = "no-offers"
    change_pct: float | None = None
    error: str | None = None

    def to_dict(self) -> dict:
        return asdict(self)


def is_composed(platform: dict) -> bool:
    """Сборка с ценой из деталей («[Цена из прайсов …]») или сервер конкретного заказчика."""
    return bool((platform.get("customer") or "").strip()) or COMPOSED_NOTE in (
        platform.get("comment") or ""
    )


def match_offers(offers: list[Offer], gpus: list[dict], platforms: list[dict]) -> None:
    """Проставляет каждому предложению catalog_id/catalog_name (первое совпадение)."""
    gpu_keys = [
        (g, gpu_key(g["name"], memory_gb=g.get("vramGb"), ff=g.get("formFactor"))) for g in gpus
    ]
    # Цена сборки из деталей или сервера заказчика – не цена голого шасси: такие не трогаем,
    # иначе автообновление молча выкинет из цены процессоры, память и сеть
    auto_priced = [p for p in platforms if not is_composed(p)]
    for offer in offers:
        offer.catalog_id = None
        offer.catalog_name = None
        if offer.kind == "gpu":
            key = gpu_key(offer.title)
            for gpu, catalog_key in gpu_keys:
                if gpu_matches(catalog_key, key):
                    offer.catalog_id, offer.catalog_name = gpu["id"], gpu["name"]
                    break
        elif offer.kind == "platform":
            # Комплектующие (cpu, ram, disk, nic) с каталогом не сопоставляем
            for platform in auto_priced:
                if platform_matches(platform["name"], offer.title):
                    offer.catalog_id, offer.catalog_name = platform["id"], platform["name"]
                    break


def _best_per_source(offers: list[Offer]) -> list[Offer]:
    best: dict[str, Offer] = {}
    for offer in offers:
        if offer.price_rub is None:
            continue
        current = best.get(offer.source)
        if current is None or offer.price_rub < current.price_rub:
            best[offer.source] = offer
    return sorted(best.values(), key=lambda o: o.source)


def propose(
    offers: list[Offer], gpus: list[dict], platforms: list[dict], max_change_pct: float
) -> list[Proposal]:
    proposals = []
    for kind, items, price_field in (
        ("gpu", gpus, "priceRub"),
        ("platform", platforms, "priceWithoutGpuRub"),
    ):
        for item in items:
            matched = [o for o in offers if o.kind == kind and o.catalog_id == item["id"]]
            if not matched:
                continue
            best = _best_per_source(matched)
            current = item.get(price_field)
            current = float(current) if current is not None else None
            proposal = Proposal(
                kind=kind,
                catalog_id=item["id"],
                catalog_name=item["name"],
                current_price=current,
                new_price=None,
                offers=[
                    {"source": o.source, "title": o.title, "priceRub": o.price_rub, "url": o.url}
                    for o in best
                ],
            )
            if best:
                proposal.new_price = round(sum(o.price_rub for o in best) / len(best), 2)
                if current:
                    proposal.change_pct = round((proposal.new_price - current) / current * 100, 1)
                if current and abs(proposal.new_price - current) / current < SAME_PRICE_TOLERANCE:
                    proposal.state = "same"
                elif current and abs(proposal.change_pct or 0) > max_change_pct:
                    proposal.state = "held"
                else:
                    proposal.state = "update"
            proposals.append(proposal)
    return proposals


def gpu_body(gpu: dict, proposal: Proposal, today: date) -> dict:
    body = {k: gpu.get(k) for k in GPU_FIELDS}
    body["priceRub"] = proposal.new_price
    body["priceSource"] = "; ".join(o["url"] for o in proposal.offers)
    body["priceDate"] = today.isoformat()
    return body


def platform_body(platform: dict, proposal: Proposal, today: date) -> dict:
    body = {k: platform.get(k) for k in PLATFORM_FIELDS}
    body["priceWithoutGpuRub"] = proposal.new_price
    note = "[Цена: {} – {} (автообновление)]".format(
        "; ".join(o["url"] for o in proposal.offers), today.strftime("%d.%m.%Y")
    )
    comment = PRICE_NOTE.sub("", platform.get("comment") or "").strip()
    body["comment"] = f"{comment}\n{note}" if comment else note
    return body
