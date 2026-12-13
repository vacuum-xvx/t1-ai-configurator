"""Сервис цен: раз в N часов скачивает прайсы, нормализует, кэширует, обновляет цены в каталоге
и отдаёт всё это по своему HTTP API.

API (только JSON):
  GET  /health          – жив ли сервис
  GET  /status          – когда обновлялись источники, что изменилось в каталоге, ошибки
  GET  /offers          – нормализованные предложения; фильтры ?kind=gpu|platform|cpu|ram|disk|nic&q=…&matched=1&limit=N
  GET  /prices          – по каждой позиции каталога: текущая цена, новая, по каким предложениям
  POST /refresh         – обновить сейчас (не чаще раза в 10 минут)
  POST /apply           – применить посчитанную цену {"kind": "gpu", "catalogId": 1}

Смотреть может любой вошедший в каталог, обновлять и применять – только ADMIN
(проверяем куку пользователя через /auth/me бэкенда).

Запуск: python -m price_feed.service [--once]
"""
from __future__ import annotations

import argparse
import json
import re
import logging
import os
import threading
import time
from datetime import date, datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from .catalog import Backend
from .http import HttpError
from .components import COMPONENT_KINDS
from .offers import Offer

OFFER_KINDS = ("gpu", "platform", *COMPONENT_KINDS)
from .pricing import Proposal, gpu_body, match_offers, platform_body, propose
from .sources import SOURCES

log = logging.getLogger("price-feed")

# «Обновить сейчас» без токена – не чаще раза в 10 минут: прайсы скачиваются с чужого сайта
MANUAL_REFRESH_COOLDOWN_SECONDS = 600


def _env_float(name: str, default: float) -> float:
    try:
        return float(os.environ.get(name, default))
    except ValueError:
        return default


class Config:
    def __init__(self) -> None:
        self.api_url = os.environ.get("API_URL", "http://backend:8080/api").rstrip("/")
        self.interval_hours = _env_float("PRICE_FEED_INTERVAL_HOURS", 6)
        self.apply = os.environ.get("PRICE_FEED_APPLY", "true").lower() in ("1", "true", "yes")
        self.max_change_pct = _env_float("PRICE_FEED_MAX_CHANGE_PCT", 50)
        # Учётная запись сервиса в каталоге (роль ADMIN). Пусто – ходим без входа (старый бэкенд, тесты)
        self.username = os.environ.get("PRICE_FEED_USERNAME", "")
        self.password = os.environ.get("PRICE_FEED_PASSWORD", "")
        self.port = int(os.environ.get("PRICE_FEED_PORT", "8090"))
        self.cache_dir = Path(os.environ.get("CACHE_DIR", "/data"))
        # Префикс за ingress: /api/price-feed/status → /status (без отдельного middleware в Traefik)
        self.base_path = "/" + os.environ.get("PRICE_FEED_BASE_PATH", "").strip("/")
        names = os.environ.get("PRICE_FEED_SOURCES", ",".join(SOURCES))
        self.sources = [n.strip() for n in names.split(",") if n.strip() in SOURCES]


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class PriceFeed:
    """Состояние сервиса. Снимок пишется на диск атомарно и читается при старте."""

    def __init__(self, config: Config) -> None:
        self.config = config
        self.backend = Backend(config.api_url, config.username, config.password)
        self.lock = threading.Lock()
        self.run_lock = threading.Lock()
        self.sources: dict[str, dict] = {}  # name → {title, fetchedAt, offers, error, errorAt}
        self.proposals: list[dict] = []
        self.last_run: dict = {}
        self._load()

    # ---------- кэш ----------

    @property
    def snapshot_path(self) -> Path:
        return self.config.cache_dir / "snapshot.json"

    def _load(self) -> None:
        try:
            data = json.loads(self.snapshot_path.read_text("utf-8"))
        except FileNotFoundError:
            return
        except (OSError, ValueError) as exc:
            log.warning("Кэш не прочитан: %s", exc)
            return
        self.sources = data.get("sources", {})
        self.proposals = data.get("proposals", [])
        self.last_run = data.get("lastRun", {})
        log.info("Загружен кэш от %s", self.last_run.get("finishedAt"))

    def _save(self) -> None:
        self.config.cache_dir.mkdir(parents=True, exist_ok=True)
        tmp = self.snapshot_path.with_suffix(".tmp")
        tmp.write_text(
            json.dumps(
                {"sources": self.sources, "proposals": self.proposals, "lastRun": self.last_run},
                ensure_ascii=False,
            ),
            "utf-8",
        )
        tmp.replace(self.snapshot_path)

    # ---------- цикл обновления ----------

    def due(self) -> bool:
        finished = self.last_run.get("finishedAt")
        if not finished:
            return True
        age = datetime.now(timezone.utc) - datetime.fromisoformat(finished)
        return age.total_seconds() >= self.config.interval_hours * 3600

    def run(self) -> dict:
        if not self.run_lock.acquire(blocking=False):
            return {"skipped": "обновление уже идёт"}
        try:
            return self._run()
        finally:
            self.run_lock.release()

    def _run(self) -> dict:
        started = _now()
        errors: list[str] = []

        for name in self.config.sources:
            module = SOURCES[name]
            entry = self.sources.setdefault(name, {"title": module.TITLE, "offers": []})
            try:
                offers = module.fetch()
                entry.update(
                    title=module.TITLE,
                    fetchedAt=_now(),
                    offers=[o.to_dict() for o in offers],
                    error=None,
                )
                log.info("%s: %d позиций", name, len(offers))
            except Exception as exc:  # noqa: BLE001 – один источник не должен ронять остальные
                entry.update(error=str(exc), errorAt=_now())
                errors.append(f"{module.TITLE}: {exc}")
                log.error("%s: %s", name, exc)

        applied: list[dict] = []
        try:
            gpus = self.backend.request("GET", "/gpus") or []
            platforms = self.backend.request("GET", "/platforms") or []
        except HttpError as exc:
            errors.append(f"Каталог недоступен: {exc}")
            gpus, platforms = None, None

        if gpus is not None:
            offers = [Offer.from_dict(o) for s in self.sources.values() for o in s.get("offers", [])]
            match_offers(offers, gpus, platforms)
            proposals = propose(offers, gpus, platforms, self.config.max_change_pct)
            by_id = {("gpu", g["id"]): g for g in gpus} | {
                ("platform", p["id"]): p for p in platforms
            }
            for proposal in proposals:
                if proposal.state != "update" or not self.config.apply:
                    continue
                if self._write(proposal, by_id[(proposal.kind, proposal.catalog_id)]):
                    applied.append(proposal.to_dict())
                else:
                    errors.append(f"{proposal.catalog_name}: {proposal.error}")
            # Сопоставление сохраняем в снимке, чтобы /offers показывал, к чему привязана строка
            matched = {(o.source, o.sku): o for o in offers}
            for name, entry in self.sources.items():
                entry["offers"] = [
                    matched.get((name, o["sku"]), Offer.from_dict(o)).to_dict()
                    for o in entry.get("offers", [])
                ]
            with self.lock:
                self.proposals = [p.to_dict() for p in proposals]

        with self.lock:
            self.last_run = {
                "startedAt": started,
                "finishedAt": _now(),
                "applyEnabled": self.config.apply,
                "applied": applied,
                "held": [p for p in self.proposals if p["state"] == "held"],
                "errors": errors,
            }
            self._save()
        return self.last_run

    def _write(self, proposal: Proposal, item: dict) -> bool:
        """PUT новой цены в каталог; остальные поля позиции – как были."""
        path = "gpus" if proposal.kind == "gpu" else "platforms"
        today = date.today()
        body = (
            gpu_body(item, proposal, today)
            if proposal.kind == "gpu"
            else platform_body(item, proposal, today)
        )
        try:
            self.backend.request("PUT", f"/{path}/{proposal.catalog_id}", body)
        except HttpError as exc:
            proposal.state = "failed"
            proposal.error = str(exc)
            return False
        proposal.state = "applied"
        proposal.error = None
        log.info("Цена обновлена: %s %s → %s", proposal.catalog_name, proposal.current_price, proposal.new_price)
        return True

    def apply_one(self, kind: str, catalog_id: int) -> dict:
        """Применить посчитанную цену вручную – например, ту, что ждёт проверки (held)."""
        with self.lock:
            found = next(
                (p for p in self.proposals if p["kind"] == kind and p["catalog_id"] == catalog_id), None
            )
        if found is None:
            raise LookupError("Для этой позиции нет предложения – обновите цены")
        proposal = Proposal(**found)
        if proposal.new_price is None or proposal.state not in ("update", "held", "failed"):
            raise ValueError("Применять нечего: цена не изменилась или у поставщика её нет")
        path = "gpus" if kind == "gpu" else "platforms"
        # Свежая позиция из каталога: за время с обновления её могли поправить руками
        item = self.backend.request("GET", f"/{path}/{catalog_id}")
        ok = self._write(proposal, item)
        with self.lock:
            self.proposals = [
                proposal.to_dict() if p["kind"] == kind and p["catalog_id"] == catalog_id else p
                for p in self.proposals
            ]
            self._save()
        if not ok:
            raise RuntimeError(proposal.error or "Каталог не принял цену")
        return proposal.to_dict()

    def refresh_allowed(self) -> bool:
        finished = self.last_run.get("finishedAt")
        if not finished:
            return True
        age = datetime.now(timezone.utc) - datetime.fromisoformat(finished)
        return age.total_seconds() >= MANUAL_REFRESH_COOLDOWN_SECONDS

    # ---------- данные для API ----------

    def status(self) -> dict:
        with self.lock:
            finished = self.last_run.get("finishedAt")
            next_run = None
            if finished:
                next_ts = datetime.fromisoformat(finished).timestamp() + self.config.interval_hours * 3600
                next_run = datetime.fromtimestamp(next_ts, timezone.utc).isoformat(timespec="seconds")
            return {
                "intervalHours": self.config.interval_hours,
                "nextRunAt": next_run,
                "running": self.run_lock.locked(),
                "sources": [
                    {
                        "name": name,
                        "title": entry.get("title"),
                        "fetchedAt": entry.get("fetchedAt"),
                        "items": len(entry.get("offers", [])),
                        "priced": sum(1 for o in entry.get("offers", []) if o.get("price_rub")),
                        "matched": sum(1 for o in entry.get("offers", []) if o.get("catalog_id")),
                        "error": entry.get("error"),
                        "errorAt": entry.get("errorAt"),
                    }
                    for name, entry in self.sources.items()
                ],
                "lastRun": self.last_run,
            }

    def offers(
        self, kind: str | None, query: str | None, matched_only: bool, limit: int | None = None
    ) -> list[dict]:
        # Все слова запроса в любом порядке: «epyc 9354» найдёт «AMD EPYC 9354P (32c/64t…)».
        # Фраза в кавычках ищется целиком: «"epyc 9"» – только EPYC 9xxx, а не «3.9GHz» у EPYC 4245P
        text = (query or "").lower()
        words = re.findall(r'"([^"]+)"', text) + re.sub(r'"[^"]*"', " ", text).split()
        with self.lock:
            result = []
            for entry in self.sources.values():
                for offer in entry.get("offers", []):
                    if kind and offer.get("kind") != kind:
                        continue
                    if matched_only and not offer.get("catalog_id"):
                        continue
                    title = offer.get("title", "").lower()
                    if any(word not in title for word in words):
                        continue
                    result.append(offer)
        # С ценой – по возрастанию, «по запросу» – в конце
        result.sort(key=lambda o: (o.get("price_rub") is None, o.get("price_rub") or 0))
        return result if limit is None else result[:limit]

    def prices(self) -> list[dict]:
        with self.lock:
            return list(self.proposals)


# ---------- HTTP ----------


def make_handler(feed: PriceFeed):
    base = feed.config.base_path.rstrip("/")

    def route(raw_path: str) -> str:
        path = urlparse(raw_path).path
        if base and (path == base or path.startswith(base + "/")):
            path = path[len(base):]
        return path.rstrip("/") or "/"

    class Handler(BaseHTTPRequestHandler):
        server_version = "price-feed/1.0"

        def log_message(self, fmt, *args):  # в stdout через logging, без IP-адресов в каждой строке
            log.debug(fmt, *args)

        def _json(self, status: int, payload) -> None:
            body = json.dumps(payload, ensure_ascii=False).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def _allowed(self, admin: bool) -> bool:
            """Пускаем вошедших в каталог; менять – только ADMIN. Ответ 401/403 уже отправлен, если нет."""
            if not feed.config.username:
                return True  # каталог без входа (локальный запуск, тесты)
            role = feed.backend.caller_role(self.headers.get("Cookie"))
            if role is None:
                self._json(401, {"error": "Войдите в систему"})
                return False
            if admin and role != "ADMIN":
                self._json(403, {"error": "Доступно только администратору"})
                return False
            return True

        def do_GET(self):  # noqa: N802
            url = urlparse(self.path)
            params = {k: v[0] for k, v in parse_qs(url.query).items()}
            path = route(self.path)
            if path == "/health":
                return self._json(200, {"status": "ok"})
            if not self._allowed(admin=False):
                return None
            if path == "/status":
                return self._json(200, feed.status())
            if path == "/offers":
                kind = params.get("kind") if params.get("kind") in OFFER_KINDS else None
                raw_limit = params.get("limit", "")
                limit = min(int(raw_limit), 200) if raw_limit.isdigit() and int(raw_limit) > 0 else None
                matched = params.get("matched") in ("1", "true")
                return self._json(200, feed.offers(kind, params.get("q"), matched, limit))
            if path == "/prices":
                return self._json(200, feed.prices())
            return self._json(404, {"error": "not found"})

        def _body(self) -> dict:
            length = min(int(self.headers.get("Content-Length") or 0), 10_000)
            try:
                data = json.loads(self.rfile.read(length) or b"{}")
            except ValueError:
                return {}
            return data if isinstance(data, dict) else {}

        def do_POST(self):  # noqa: N802
            path = route(self.path)
            if path not in ("/refresh", "/apply"):
                return self._json(404, {"error": "not found"})
            content_type = (self.headers.get("Content-Type") or "").split(";", 1)[0].strip().lower()
            has_csrf_header = bool(self.headers.get("X-Requested-With") or self.headers.get("X-XSRF-TOKEN"))
            if content_type != "application/json" and not has_csrf_header:
                return self._json(403, {"error": "Требуется заголовок Content-Type: application/json"})
            if not self._allowed(admin=True):
                return None
            if path == "/refresh":
                return self._refresh()
            if path == "/apply":
                return self._apply()
            return self._json(404, {"error": "not found"})

        def _refresh(self):
            # Прайсы качаются с чужих сайтов – не чаще раза в 10 минут
            if feed.run_lock.locked():
                return self._json(409, {"error": "Обновление уже идёт"})
            if not feed.refresh_allowed():
                return self._json(429, {"error": "Цены обновлялись меньше 10 минут назад"})
            threading.Thread(target=feed.run, daemon=True).start()
            return self._json(202, {"status": "запущено"})

        def _apply(self):
            # Цена берётся из снимка, а не из запроса: подставить свою цену нельзя
            body = self._body()
            kind = body.get("kind")
            catalog_id = body.get("catalogId")
            if kind not in ("gpu", "platform") or not isinstance(catalog_id, int):
                return self._json(400, {"error": "нужны kind (gpu|platform) и catalogId"})
            try:
                return self._json(200, feed.apply_one(kind, catalog_id))
            except LookupError as exc:
                return self._json(404, {"error": str(exc)})
            except ValueError as exc:
                return self._json(409, {"error": str(exc)})
            except (RuntimeError, HttpError) as exc:
                return self._json(502, {"error": str(exc)})

    return Handler


def scheduler(feed: PriceFeed, stop: threading.Event) -> None:
    while not stop.is_set():
        if feed.due():
            try:
                feed.run()
            except Exception:  # noqa: BLE001
                log.exception("Цикл обновления упал")
        stop.wait(60)


def main() -> None:
    logging.basicConfig(
        level=os.environ.get("LOG_LEVEL", "INFO"),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    parser = argparse.ArgumentParser(description="Сервис цен из прайс-листов поставщиков")
    parser.add_argument("--once", action="store_true", help="одно обновление и выход")
    args = parser.parse_args()

    config = Config()
    feed = PriceFeed(config)
    if args.once:
        result = feed.run()
        print(json.dumps(result, ensure_ascii=False, indent=2))
        raise SystemExit(1 if result.get("errors") else 0)

    stop = threading.Event()
    threading.Thread(target=scheduler, args=(feed, stop), daemon=True).start()
    server = ThreadingHTTPServer(("0.0.0.0", config.port), make_handler(feed))  # noqa: S104
    log.info(
        "Слушаю :%d, источники: %s, раз в %s ч, запись в каталог: %s",
        config.port, ", ".join(config.sources), config.interval_hours, config.apply,
    )
    try:
        server.serve_forever()
    finally:
        stop.set()
        time.sleep(0)


if __name__ == "__main__":
    main()
