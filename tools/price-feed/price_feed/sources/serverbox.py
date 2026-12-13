"""Server-box: официальный прайс-лист XLSX по категориям (https://server-box.ru/prays-list).

robots.txt сайта разрешает /prays-list/download. Колонки файла:
P/N, Артикул, Наименование, Бренд, Характеристики, Цена с НДС ₽, Цена без НДС ₽,
Цена от 5 шт с НДС ₽, Наличие, Срок поставки, Количество, Ссылка.
Пустая цена – «по запросу»: такая строка есть в снимке, но в расчёт цены не идёт.
"""
from __future__ import annotations

from ..http import download
from ..components import component_extra, component_kind
from ..offers import VAT_RATE, Kind, Offer, parse_price
from ..xlsx import read_records

NAME = "serverbox"
TITLE = "Server-box"
PAGE = "https://server-box.ru/prays-list"
DOWNLOAD = "https://server-box.ru/prays-list/download?category={category}"

# Категория прайса → раздел каталога
CATEGORIES: dict[str, Kind] = {
    "videokarty": "gpu",  # видеокарты и GPU-ускорители
    "servery-shd": "platform",  # серверы и СХД; берём только «Серверная платформа …» (без GPU)
    # Комплектующие сборки – из своих разделов, вид уточняем по названию
    "processory": "cpu",
    "pamyat": "ram",
    "ssd-hdd": "disk",
    "set": "nic",  # из сети – только сетевые карты, без коммутаторов и кабелей
}


def parse(data: bytes, kind: Kind) -> list[Offer]:
    offers = []
    for row in read_records(data):
        title = row.get("Наименование", "").strip()
        sku = row.get("Артикул", "").strip()
        if not title or not sku:
            continue
        if kind == "platform" and not title.lower().startswith("серверная платформа"):
            # Готовые серверы с CPU/RAM/дисками – не «платформа без GPU», цена несравнима
            continue
        extra = {"pn": row.get("P/N", "").strip()} if row.get("P/N") else {}
        if kind in ("cpu", "ram", "disk", "nic"):
            if component_kind(title) != kind:
                continue
            title = title.replace("\u200b", "").strip()
            extra.update(component_extra(kind, title, row.get("Характеристики", "")))
        with_vat = parse_price(row.get("Цена с НДС, ₽"))
        without_vat = parse_price(row.get("Цена без НДС, ₽"))
        derived = False
        if without_vat is None and with_vat is not None:
            without_vat = round(with_vat / (1 + VAT_RATE), 2)
            derived = True
        offers.append(
            Offer(
                source=NAME,
                sku=sku,
                kind=kind,
                title=title,
                brand=row.get("Бренд", "").strip(),
                price_rub=without_vat,
                price_with_vat_rub=with_vat,
                vat_derived=derived,
                url=row.get("Ссылка", "").strip() or PAGE,
                availability=row.get("Наличие", "").strip(),
                lead_time=row.get("Срок поставки", "").strip(),
                extra=extra,
            )
        )
    return offers


def fetch() -> list[Offer]:
    offers: list[Offer] = []
    for category, kind in CATEGORIES.items():
        data = download(DOWNLOAD.format(category=category))
        offers.extend(parse(data, kind))
    return offers
