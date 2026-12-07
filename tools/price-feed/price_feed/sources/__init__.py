"""Источники цен. Каждый – модуль с функцией fetch() -> list[Offer] и константами NAME, TITLE.

Новый поставщик = новый модуль здесь + строка в SOURCES. Падение одного источника не мешает
остальным: сервис отдаёт последний удачный снимок с датой и текстом ошибки.
"""
from __future__ import annotations

from . import serverbox, serverflow

SOURCES = {
    serverbox.NAME: serverbox,
    serverflow.NAME: serverflow,
}
