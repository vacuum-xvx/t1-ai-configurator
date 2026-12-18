"""HTTP без сторонних библиотек: скачивание прайсов и JSON-запросы к API каталога."""
from __future__ import annotations

import urllib.error
import urllib.request

# Честный User-Agent: не притворяемся браузером. Если поставщик закрыт для ботов – не обходим
USER_AGENT = "ai-configurator-price-feed/1.0"
TIMEOUT_SECONDS = 60
MAX_DOWNLOAD_BYTES = 30 * 1024 * 1024


class HttpError(RuntimeError):
    pass


def download(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:  # noqa: S310
            data = response.read(MAX_DOWNLOAD_BYTES + 1)
    except urllib.error.HTTPError as exc:
        raise HttpError(f"{url}: HTTP {exc.code}") from exc
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise HttpError(f"{url}: {getattr(exc, 'reason', exc)}") from exc
    if len(data) > MAX_DOWNLOAD_BYTES:
        raise HttpError(f"{url}: файл больше {MAX_DOWNLOAD_BYTES // (1024 * 1024)} МБ")
    return data

