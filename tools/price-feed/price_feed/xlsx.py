"""Минимальное чтение XLSX без сторонних библиотек: первый лист → список строк-словарей.

XLSX – это zip с XML. Нам нужны только значения ячеек первого листа: общие строки
(sharedStrings.xml), встроенные строки (inlineStr) и числа. Формулы, стили и даты не нужны.
"""
from __future__ import annotations

import io
import re
import zipfile
import xml.etree.ElementTree as ET

_NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
_MAX_UNZIPPED = 64 * 1024 * 1024  # защита от «zip-бомбы»: прайс весит сотни килобайт


def _column_index(ref: str) -> int:
    """'C12' → 2 (номер колонки с нуля)."""
    letters = re.match(r"[A-Z]+", ref)
    if not letters:
        return 0
    index = 0
    for ch in letters.group(0):
        index = index * 26 + (ord(ch) - ord("A") + 1)
    return index - 1


def _text(node: ET.Element) -> str:
    return "".join(t.text or "" for t in node.iter(f"{_NS}t"))


def read_rows(data: bytes) -> list[list[str]]:
    """Все строки первого листа; пустые ячейки – пустые строки."""
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        if sum(info.file_size for info in archive.infolist()) > _MAX_UNZIPPED:
            raise ValueError("XLSX слишком большой после распаковки")
        names = archive.namelist()
        shared: list[str] = []
        if "xl/sharedStrings.xml" in names:
            root = ET.fromstring(archive.read("xl/sharedStrings.xml"))
            shared = [_text(si) for si in root.findall(f"{_NS}si")]
        sheets = sorted(n for n in names if re.fullmatch(r"xl/worksheets/sheet\d+\.xml", n))
        if not sheets:
            raise ValueError("В XLSX нет листов")
        sheet = ET.fromstring(archive.read(sheets[0]))

    rows: list[list[str]] = []
    for row in sheet.iter(f"{_NS}row"):
        values: list[str] = []
        for cell in row.findall(f"{_NS}c"):
            col = _column_index(cell.get("r", "A1"))
            kind = cell.get("t")
            value_node = cell.find(f"{_NS}v")
            if kind == "inlineStr":
                value = _text(cell)
            elif value_node is None or value_node.text is None:
                value = ""
            elif kind == "s":
                value = shared[int(value_node.text)]
            else:
                value = value_node.text
            while len(values) < col:
                values.append("")
            values.append(value.strip())
        rows.append(values)
    return rows


def read_records(data: bytes) -> list[dict[str, str]]:
    """Первая строка – заголовки; каждая следующая – словарь {заголовок: значение}."""
    rows = read_rows(data)
    if not rows:
        return []
    header = rows[0]
    records = []
    for row in rows[1:]:
        if not any(row):
            continue
        records.append({name: (row[i] if i < len(row) else "") for i, name in enumerate(header)})
    return records
