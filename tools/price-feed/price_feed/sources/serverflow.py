"""ServerFlow: актуальный прайс-лист PDF.

Ссылка на прайс меняется, поэтому берём её с главной страницы (кнопка «Скачать прайс-лист»
в шапке – сейчас это файл в Google Drive), скачиваем PDF и разбираем таблицы.
robots.txt сайта главную не запрещает.

Строка прайса: «[IMP] Видеокарта NVIDIA H100 OEM 80GB HBM3 [900-…] [Новый] | СПб | МСК | 3 339 700».
Цены – «включая НДС N%» (ставка в шапке, сейчас 7%); в каталог пишем без НДС.
Б/у позиции в расчёт не берём. Артикула и ссылки на товар в PDF нет – ссылка ведёт на сам прайс.
"""
from __future__ import annotations

import hashlib
import io
import re
from html import unescape

from ..http import download
from ..components import component_extra, component_kind
from ..offers import Offer

NAME = "serverflow"
TITLE = "ServerFlow"
MAIN_PAGE = "https://serverflow.ru/"

_ANCHOR = re.compile(r"<a\b[^>]*?href\s*=\s*(['\"])(?P<href>[^'\"]+)\1[^>]*>(?P<text>.*?)</a>", re.I | re.S)
_DRIVE_FILE = re.compile(r"drive\.google\.com/file/d/(?P<id>[\w-]{10,})")
_VAT = re.compile(r"НДС\s*(\d{1,2})\s*%", re.I)
_DATE = re.compile(r"\b(\d{2}\.\d{2}\.\d{4})\b")
_PRICE = re.compile(r"^\d{1,3}(?: \d{3})*$")
_CONDITION = re.compile(r"\[(Новый|Б/У)\]\s*$", re.I)
_PREFIXES = re.compile(r"^(?:\[IMP\]|\(РФ\)|\s)+", re.I)


class FormatError(RuntimeError):
    """Прайс изменился так, что разбирать его вслепую опасно."""


def find_price_link(html: str) -> str:
    """Ссылка из кнопки «Скачать прайс-лист»; Google Drive-«просмотр» → прямое скачивание."""
    for match in _ANCHOR.finditer(html):
        text = re.sub(r"<[^>]+>", " ", match.group("text"))
        if "прайс" not in unescape(text).lower():
            continue
        href = unescape(match.group("href")).strip()
        drive = _DRIVE_FILE.search(href)
        if drive:
            return f"https://drive.google.com/uc?export=download&id={drive.group('id')}"
        if href.startswith("/"):
            href = MAIN_PAGE.rstrip("/") + href
        return href
    raise FormatError("На главной ServerFlow не найдена ссылка «Скачать прайс-лист»")


def parse_header(text: str) -> tuple[float, str | None]:
    """Ставка НДС (0.07) и дата прайса из шапки первой страницы."""
    vat = _VAT.search(text)
    if not vat:
        raise FormatError("В шапке прайса ServerFlow не найдена ставка НДС")
    date = _DATE.search(text)
    return int(vat.group(1)) / 100, date.group(1) if date else None


def _kind(title: str) -> str | None:
    lower = title.lower()
    if lower.startswith(("видеокарта", "gpu-ускоритель", "графический ускоритель")):
        return "gpu"
    if lower.startswith("серверная платформа"):
        return "platform"
    return component_kind(title)


def parse_rows(rows: list[list[str | None]], vat_rate: float, list_url: str, list_date: str | None) -> list[Offer]:
    """Строки таблиц PDF → предложения. Только новые GPU, серверные платформы и комплектующие."""
    offers: dict[str, Offer] = {}
    for raw in rows:
        cells = [(c or "").strip() for c in raw]
        if len(cells) < 2 or not cells[0] or not _PRICE.match(cells[-1]):
            continue
        title = " ".join(cells[0].split())
        condition = _CONDITION.search(title)
        if not condition or condition.group(1).lower() != "новый":
            continue  # б/у или без пометки состояния
        title = _PREFIXES.sub("", _CONDITION.sub("", title)).strip()
        kind = _kind(title)
        if kind is None:
            continue
        with_vat = float(cells[-1].replace(" ", ""))
        sku = "sf-" + hashlib.sha1(title.lower().encode()).hexdigest()[:12]
        offer = Offer(
            source=NAME,
            sku=sku,
            kind=kind,
            title=title,
            price_rub=round(with_vat / (1 + vat_rate), 2),
            price_with_vat_rub=with_vat,
            vat_derived=True,
            url=list_url,
            availability="в наличии" if any(c not in ("", "—", "0") for c in cells[-3:-1]) else "",
            extra={
                "vatRate": vat_rate,
                **({"priceListDate": list_date} if list_date else {}),
                **(component_extra(kind, title) if kind not in ("gpu", "platform") else {}),
            },
        )
        # Одна и та же позиция бывает в двух разделах – оставляем дешёвую
        if sku not in offers or offer.price_rub < offers[sku].price_rub:
            offers[sku] = offer
    return list(offers.values())


def extract(pdf_bytes: bytes) -> tuple[str, list[list[str | None]]]:
    """Текст первой страницы и строки всех таблиц PDF."""
    import pdfplumber  # тяжёлая зависимость нужна только этому источнику

    rows: list[list[str | None]] = []
    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        if not pdf.pages:
            raise FormatError("Пустой PDF")
        header = pdf.pages[0].extract_text() or ""
        for page in pdf.pages:
            for table in page.extract_tables():
                rows.extend(table)
    return header, rows


def fetch() -> list[Offer]:
    html = download(MAIN_PAGE).decode("utf-8", "replace")
    link = find_price_link(html)
    pdf = download(link)
    if not pdf.startswith(b"%PDF"):
        raise FormatError("По ссылке на прайс ServerFlow пришёл не PDF")
    header, rows = extract(pdf)
    vat_rate, list_date = parse_header(header)
    view_url = link
    drive = re.search(r"[?&]id=([\w-]+)", link)
    if drive and "drive.google.com" in link:
        view_url = f"https://drive.google.com/file/d/{drive.group(1)}/view"
    offers = parse_rows(rows, vat_rate, view_url, list_date)
    if not offers:
        raise FormatError("В прайсе ServerFlow не найдено ни одной GPU или платформы")
    return offers
