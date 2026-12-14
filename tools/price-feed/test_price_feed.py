"""Юнит-тесты сервиса цен: python -m unittest -v (из папки tools/price-feed)."""
from __future__ import annotations

import io
import json
import tempfile
import unittest
import zipfile
from datetime import date
from pathlib import Path
from unittest.mock import patch
from xml.sax.saxutils import escape

from price_feed.catalog import Backend
from price_feed.normalize import gpu_key, gpu_matches, platform_matches
from price_feed.offers import Offer, parse_price
from price_feed.pricing import match_offers, platform_body, propose
from price_feed.service import Config, PriceFeed
from price_feed.sources import serverbox, serverflow
from price_feed.xlsx import read_records

HEADER = [
    "P/N", "Артикул", "Наименование", "Бренд", "Характеристики", "Цена с НДС, ₽",
    "Цена без НДС, ₽", "Цена от 5 шт с НДС, ₽", "Наличие", "Срок поставки", "Количество", "Ссылка",
]


def make_xlsx(rows: list[list[str]]) -> bytes:
    """XLSX как у Server-box: строки – через sharedStrings, числа – числами."""
    shared: list[str] = []
    sheet_rows = []
    for r, row in enumerate(rows, start=1):
        cells = []
        for c, value in enumerate(row):
            if value == "":
                continue
            ref = f"{chr(ord('A') + c)}{r}"
            if value.replace(".", "", 1).isdigit():
                cells.append(f'<c r="{ref}"><v>{value}</v></c>')
            else:
                shared.append(value)
                cells.append(f'<c r="{ref}" t="s"><v>{len(shared) - 1}</v></c>')
        sheet_rows.append(f'<row r="{r}">{"".join(cells)}</row>')
    ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("xl/worksheets/sheet1.xml",
                   f'<worksheet {ns}><sheetData>{"".join(sheet_rows)}</sheetData></worksheet>')
        z.writestr("xl/sharedStrings.xml",
                   f'<sst {ns}>' + "".join(f"<si><t>{escape(s)}</t></si>" for s in shared) + "</sst>")
    return buf.getvalue()


def row(sku, title, with_vat="", without_vat="", url="", specs=""):
    return ["", sku, title, "NVIDIA", specs, with_vat, without_vat, "", "Под заказ", "3–5 недель", "",
            url or f"https://server-box.ru/product/{sku}"]


GPUS = [
    {"id": 1, "name": "NVIDIA H100 PCIe 80GB", "vramGb": 80, "formFactor": "PCIe", "priceRub": 2_000_000,
     "supportedPrecisions": "FP16", "source": "s", "sourceDate": "2026-11-16",
     "priceSource": "old", "priceDate": "2026-11-16"},
    {"id": 2, "name": "NVIDIA H100 SXM 80GB", "vramGb": 80, "formFactor": "SXM", "priceRub": 2_475_901.25,
     "supportedPrecisions": "FP16", "source": "s", "sourceDate": "2026-11-16",
     "priceSource": "old", "priceDate": "2026-11-16"},
    {"id": 3, "name": "GeForce RTX 4090", "vramGb": 24, "formFactor": "PCIe", "priceRub": None,
     "supportedPrecisions": "FP16", "source": "s", "sourceDate": "2026-11-16",
     "priceSource": "old", "priceDate": "2026-11-16"},
]
PLATFORMS = [
    {"id": 10, "name": "ASUS ESC8000A-E13", "manufacturer": "ASUS", "gpuSlots": 8, "gpuFormFactor": "PCIe",
     "nvlink": False, "cpuCount": 2, "cpuTdpW": 400, "otherPowerW": 1200, "priceWithoutGpuRub": 750_000,
     "source": "https://asus.com", "sourceDate": "2026-11-16", "comment": "Проверено вручную"},
]


class XlsxTest(unittest.TestCase):
    def test_reads_shared_strings_numbers_and_gaps(self):
        data = make_xlsx([HEADER, row("SB-1", "Видеокарта NVIDIA L40S 48GB", "1374300", "1126475.41")])
        records = read_records(data)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["Наименование"], "Видеокарта NVIDIA L40S 48GB")
        self.assertEqual(records[0]["Цена без НДС, ₽"], "1126475.41")
        self.assertEqual(records[0]["P/N"], "")


class ServerboxTest(unittest.TestCase):
    def test_parses_prices_vat_and_on_request(self):
        data = make_xlsx([
            HEADER,
            row("SB-1", "Видеокарта NVIDIA L40S 48GB", "1374300", "1126475.41"),
            row("SB-2", "GPU-ускоритель NVIDIA B200 SXM 180 ГБ"),  # цена по запросу
            row("SB-3", "Видеокарта NVIDIA A100 OEM 40GB", "732000"),  # только с НДС
        ])
        offers = {o.sku: o for o in serverbox.parse(data, "gpu")}
        self.assertEqual(offers["SB-1"].price_rub, 1126475.41)
        self.assertIsNone(offers["SB-2"].price_rub)
        self.assertEqual(offers["SB-3"].price_rub, 600000.0)
        self.assertTrue(offers["SB-3"].vat_derived)

    def test_platforms_only_barebones(self):
        data = make_xlsx([
            HEADER,
            row("SB-7", "Серверная платформа ASUS ESC8000A-E13 DR SKU1 6U", "976400", "800327.87"),
            row("SB-8", "Сервер Gooxi RMC2112 2U 12LFF", "2879200", "2360000"),
        ])
        self.assertEqual([o.sku for o in serverbox.parse(data, "platform")], ["SB-7"])


class ServerflowTest(unittest.TestCase):
    HTML = """
      <a class="main__logo" href="/">ServerFlow</a>
      <a href="/upload/legal/policy.pdf">Политика</a>
      <a class="main__pdf" href='https://drive.google.com/file/d/1a36A8tKaxZrZns99HljlE8z2gY6UjYX0/view?usp=drive_link'
         target="_blank">Скачать <br>прайс-лист</a>
    """

    def test_finds_price_link_on_main_page(self):
        self.assertEqual(
            serverflow.find_price_link(self.HTML),
            "https://drive.google.com/uc?export=download&id=1a36A8tKaxZrZns99HljlE8z2gY6UjYX0",
        )
        self.assertEqual(
            serverflow.find_price_link('<a href="/upload/price.pdf">Прайс-лист</a>'),
            "https://serverflow.ru/upload/price.pdf",
        )
        with self.assertRaises(serverflow.FormatError):
            serverflow.find_price_link('<a href="/catalog">Каталог</a>')

    def test_header_vat_and_date(self):
        text = "Актуальный Прайc-лист ServerFlow\n27.11.2026\nЦены указаны за безналичный расчет. Безнал включая НДС 7% / Юкасса."
        self.assertEqual(serverflow.parse_header(text), (0.07, "27.11.2026"))
        with self.assertRaises(serverflow.FormatError):
            serverflow.parse_header("Прайс без ставки")

    def test_rows_new_gpus_and_platforms_only(self):
        rows = [
            ["", "1. Серверные платформы", "", "", "", ""],
            ["[IMP] Серверная платформа ASUS ESC8000A-E13 DR SKU1 6U 8SFF (2x U.2, 4x 2700W, 2x SP5)\n[Новый]",
             None, None, "1", "—", "887 600"],
            ["Серверная платформа Dell R640 1U 10SFF (8x U.2, 2x 750W, 2x LGA3647) [Б/У]", None, None, "2", "—", "114 700"],
            ["Видеокарта NVIDIA H100 OEM 80GB HBM3 [900-21010-0000-000] [Новый]", None, None, "1", "—", "3 339 700"],
            ["[IMP] Видеокарта NVIDIA H100 OEM 80GB HBM3 [900-21010-0000-000] [Новый]", None, None, "5", "—", "3 339 700"],
            ["Система охлаждения для видеокарты NVIDIA (H100, A100) [Новый]", None, None, "2", "—", "2 400"],
            ["Процессор AMD EPYC 7302 (16c/32t) [Б/У]", None, None, "10", "—", "38 500"],
            ["Видеокарта NVIDIA Tesla V100 32GB HBM2 [Б/У]", None, None, "2", "—", "169 800"],
        ]
        offers = serverflow.parse_rows(rows, 0.07, "https://drive.google.com/file/d/x/view", "27.11.2026")
        by_kind = {o.kind: [x for x in offers if x.kind == o.kind] for o in offers}
        self.assertEqual(len(by_kind["platform"]), 1)
        self.assertEqual(len(by_kind["gpu"]), 1)  # H100 дважды (с [IMP] и без) – одна позиция
        h100 = by_kind["gpu"][0]
        self.assertEqual(h100.title, "Видеокарта NVIDIA H100 OEM 80GB HBM3 [900-21010-0000-000]")
        self.assertEqual(h100.price_with_vat_rub, 3339700.0)
        self.assertEqual(h100.price_rub, round(3339700 / 1.07, 2))
        self.assertTrue(gpu_matches(gpu_key("NVIDIA H100 PCIe 80GB", memory_gb=80, ff="PCIe"), gpu_key(h100.title)))
        self.assertTrue(platform_matches("ASUS ESC8000A-E13", by_kind["platform"][0].title))


class ComponentsTest(unittest.TestCase):
    def test_serverbox_components_with_params(self):
        cpu = make_xlsx([
            HEADER,
            row("C-1", "\u200bПроцессор AMD EPYC 9354P (32c/64t, 3.25GHz-3.8GHz, 280W)", "", "250000",
                specs="Сокет (Разъем процессора): SP5 · Количество ядер, Шт: 32 · TDP (тепловыделение), W: 280"),
        ])
        [offer] = serverbox.parse(cpu, "cpu")
        self.assertEqual(offer.title, "Процессор AMD EPYC 9354P (32c/64t, 3.25GHz-3.8GHz, 280W)")
        self.assertEqual((offer.extra["tdpW"], offer.extra["cores"], offer.extra["socket"]), (280, 32, "SP5"))

        net = make_xlsx([
            HEADER,
            row("N-1", "Сетевая карта Mellanox ConnectX-6 (2x QSFP56 200GBE)", "", "90000",
                specs="Количество портов: 2 · Скорость порта: 200G"),
            row("N-2", "Коммутатор Arista DCS-7010TX-48 (48x RJ45 1 Гбит/с)", "", "600000"),
            row("N-3", "DAC кабель 100G QSFP28 3м", "", "5000"),
        ])
        self.assertEqual([(o.sku, o.extra["ports"], o.extra["portSpeed"]) for o in serverbox.parse(net, "nic")],
                         [("N-1", 2, "200G")])

        disk = make_xlsx([HEADER, row("D-1", 'SSD-накопитель Kioxia CD8P 3.84TB 2.5" U.2', "", "70000")])
        self.assertEqual(serverbox.parse(disk, "disk")[0].extra["capacityTb"], 3.84)
        ram = make_xlsx([HEADER, row("R-1", "Оперативная память 64GB DDR5 ECC REG 4800Mhz", "", "40000")])
        self.assertEqual(serverbox.parse(ram, "ram")[0].extra["moduleGb"], 64)

    def test_serverflow_components_from_title(self):
        rows = [
            ["Процессор Intel Xeon Gold 6448Y (32c/64t, 2.1GHz, 225W) [Новый]", None, None, "3", "—", "321 000"],
            ["Оперативная память 96GB DDR5 ECC REG 5600Mhz [Новый]", None, None, "8", "—", "53 500"],
        ]
        offers = {o.kind: o for o in serverflow.parse_rows(rows, 0.07, "https://x", None)}
        self.assertEqual((offers["cpu"].extra["tdpW"], offers["cpu"].extra["cores"]), (225, 32))
        self.assertEqual(offers["ram"].extra["moduleGb"], 96)

    def test_components_are_not_matched_to_catalog(self):
        offer = Offer(source="serverbox", sku="C-1", kind="cpu", title="Процессор ASUS ESC8000A-E13", price_rub=1)
        match_offers([offer], [], [{"id": 1, "name": "ASUS ESC8000A-E13"}])
        self.assertIsNone(offer.catalog_id)


class NormalizeTest(unittest.TestCase):
    def check(self, catalog, offer, expected):
        name, mem, ff = catalog
        self.assertEqual(
            gpu_matches(gpu_key(name, memory_gb=mem, ff=ff), gpu_key(offer)), expected, f"{catalog} ~ {offer}"
        )

    def test_gpu_matching(self):
        h100 = ("NVIDIA H100 PCIe 80GB", 80, "PCIe")
        self.check(h100, "Видеокарта NVIDIA H100 OEM 80GB HBM2e [900-21010-0000-000]", True)
        self.check(h100, "Видеокарта NVIDIA H100 NVL 94GB HBM3", False)
        self.check(h100, "Видеокарта NVIDIA H100 SXM5 80 GB [692-2G520-0200]", False)
        self.check(h100, "Видеокарта NVIDIA H100 OEM 96GB HBM3", False)
        self.check(("NVIDIA H100 SXM 80GB", 80, "SXM"), "Видеокарта NVIDIA H100 SXM5 80 GB", True)
        self.check(("NVIDIA H200 SXM 141GB", 141, "SXM5"), "GPU-ускоритель NVIDIA H200 SXM 141 ГБ", True)
        self.check(("AMD Instinct MI300X 192GB", 192, "OAM"),
                   "Видеокарта AMD Radeon Instinct MI300X OAM 192 GB [100-300000045H]", True)
        rtx = ("GeForce RTX 4090", 24, "PCIe")
        self.check(rtx, "Видеокарта GIGABYTE RTX 4090 Turbo 24GB GDDR6X [GV-N4090WF3-24GD-T]", True)
        self.check(rtx, "Видеокарта NVIDIA RTX 4090 Founders Edition 24GB GDDR6X", True)
        self.check(rtx, "Видеокарта NVIDIA RTX 4090D 24GB GDDR6X", False)
        self.check(("NVIDIA L40", 48, "PCIe"), "Видеокарта Nvidia L40G 24GB GDDR6", False)
        self.check(("NVIDIA H200 NVL 141GB", 141, "PCIe"), "Мост NVLINK P3945 H200 NVL (2-slot)", False)

    def test_platform_matching(self):
        self.assertTrue(platform_matches("ASUS ESC8000A-E13", "Серверная платформа ASUS ESC8000A-E13 DR SKU1"))
        self.assertTrue(platform_matches("Supermicro SYS-421GE-TNRT3", "Серверная платформа Supermicro 421GE-TNRT3"))
        self.assertFalse(platform_matches("Supermicro A+ Server 4124GS-TNR",
                                          "Серверная платформа Supermicro A+ Server 4124GS-TNR+ 4U"))
        self.assertFalse(platform_matches("Платформа PCIe на 8 GPU", "Серверная платформа ASUS ESC8000A-E13"))

    def test_parse_price(self):
        self.assertEqual(parse_price("4 922 622,95"), 4922622.95)
        self.assertIsNone(parse_price(""))
        self.assertIsNone(parse_price("по запросу"))
        self.assertIsNone(parse_price("0"))


def offer(sku, title, price, source="serverbox", kind="gpu"):
    return Offer(source=source, sku=sku, kind=kind, title=title, price_rub=price,
                 url=f"https://{source}/{sku}")


class PricingTest(unittest.TestCase):
    def test_min_per_source_then_average(self):
        offers = [
            offer("a", "Видеокарта NVIDIA H100 OEM 80GB HBM2e", 2_513_688.52),
            offer("b", "Видеокарта NVIDIA H100 OEM 80GB HBM3", 3_011_229.51),
            offer("c", "NVIDIA H100 80GB", 2_100_000, source="other"),
            offer("d", "Видеокарта NVIDIA RTX 4090 Founders Edition 24GB", 333_770.49),
            offer("e", "GPU-ускоритель NVIDIA H100 SXM5 80 GB", None),
        ]
        match_offers(offers, GPUS, PLATFORMS)
        proposals = {p.catalog_id: p for p in propose(offers, GPUS, PLATFORMS, max_change_pct=50)}
        h100 = proposals[1]
        self.assertEqual(h100.new_price, round((2_513_688.52 + 2_100_000) / 2, 2))
        self.assertEqual(h100.state, "update")
        self.assertEqual(len(h100.offers), 2)
        self.assertEqual(proposals[3].state, "update")  # раньше цены не было
        self.assertEqual(proposals[2].state, "no-offers")  # нашлась строка, но без цены

    def test_same_and_held(self):
        offers = [offer("a", "Видеокарта NVIDIA H100 OEM 80GB", 2_005_000),
                  offer("b", "Видеокарта NVIDIA H100 SXM5 80 GB", 5_260_901.64)]
        match_offers(offers, GPUS, PLATFORMS)
        proposals = {p.catalog_id: p for p in propose(offers, GPUS, PLATFORMS, max_change_pct=50)}
        self.assertEqual(proposals[1].state, "same")
        self.assertEqual(proposals[2].state, "held")
        self.assertGreater(proposals[2].change_pct, 100)

    def test_platform_comment_note_is_replaced(self):
        offers = [offer("p", "Серверная платформа ASUS ESC8000A-E13 DR SKU1", 800_327.87, kind="platform")]
        match_offers(offers, GPUS, PLATFORMS)
        proposal = propose(offers, GPUS, PLATFORMS, max_change_pct=50)[0]
        body = platform_body(PLATFORMS[0], proposal, date(2026, 12, 8))
        self.assertEqual(body["priceWithoutGpuRub"], 800_327.87)
        self.assertTrue(body["comment"].startswith("Проверено вручную\n[Цена: https://serverbox/p"))
        again = platform_body({**PLATFORMS[0], "comment": body["comment"]}, proposal, date(2026, 12, 9))
        self.assertEqual(again["comment"].count("[Цена:"), 1)
        self.assertIn("09.12.2026", again["comment"])


class ServiceTest(unittest.TestCase):
    def test_run_applies_updates_and_caches(self):
        data = make_xlsx([HEADER, row("SB-1", "Видеокарта NVIDIA H100 OEM 80GB HBM2e", "3066700", "2513688.52")])
        calls = []

        def fake_api(method, url, body=None):
            calls.append((method, url, body))
            if url.endswith("/gpus"):
                return GPUS
            if url.endswith("/platforms"):
                return PLATFORMS
            return body

        with tempfile.TemporaryDirectory() as tmp, \
                patch.dict("os.environ", {"CACHE_DIR": tmp, "PRICE_FEED_SOURCES": "serverbox"}), \
                patch.object(serverbox, "download", return_value=data), \
                patch.object(Backend, "request", side_effect=fake_api):
            feed = PriceFeed(Config())
            result = feed.run()
            self.assertEqual(result["errors"], [])
            self.assertEqual([p["catalog_name"] for p in result["applied"]], ["NVIDIA H100 PCIe 80GB"])
            puts = [c for c in calls if c[0] == "PUT"]
            self.assertEqual(puts[0][1], "/gpus/1")
            self.assertEqual(puts[0][2]["priceRub"], 2513688.52)
            self.assertEqual(puts[0][2]["priceSource"], "https://server-box.ru/product/SB-1")
            self.assertEqual(puts[0][2]["name"], "NVIDIA H100 PCIe 80GB")  # остальное – без изменений

            # Кэш переживает перезапуск, сопоставление сохранено
            snapshot = json.loads((Path(tmp) / "snapshot.json").read_text("utf-8"))
            self.assertEqual(snapshot["sources"]["serverbox"]["offers"][0]["catalog_id"], 1)
            reloaded = PriceFeed(Config())
            self.assertFalse(reloaded.due())
            self.assertEqual(len(reloaded.offers("gpu", "h100", matched_only=True)), 1)

    def test_source_failure_keeps_last_snapshot(self):
        with tempfile.TemporaryDirectory() as tmp, \
                patch.dict("os.environ", {"CACHE_DIR": tmp, "PRICE_FEED_APPLY": "false",
                                          "PRICE_FEED_SOURCES": "serverbox"}):
            feed = PriceFeed(Config())
            feed.sources = {"serverbox": {"title": "Server-box", "fetchedAt": "2026-12-07T00:00:00+00:00",
                                          "offers": [offer("a", "Видеокарта NVIDIA H100 OEM 80GB", 2_513_688.52).to_dict()]}}
            with patch.object(serverbox, "download", side_effect=RuntimeError("HTTP 503")), \
                    patch.object(Backend, "request",
                                 side_effect=lambda m, u, b=None: GPUS if u.endswith("/gpus") else PLATFORMS):
                result = feed.run()
            self.assertIn("Server-box: HTTP 503", result["errors"])
            self.assertEqual(result["applied"], [])  # запись в каталог выключена
            status = feed.status()["sources"][0]
            self.assertEqual(status["items"], 1)  # прошлый снимок на месте
            self.assertEqual(status["fetchedAt"], "2026-12-07T00:00:00+00:00")
            self.assertEqual(feed.prices()[0]["state"], "update")


class ApplyTest(unittest.TestCase):
    def test_apply_held_price_with_fresh_catalog_item(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict("os.environ", {"CACHE_DIR": tmp}):
            feed = PriceFeed(Config())
            feed.proposals = [{
                "kind": "gpu", "catalog_id": 2, "catalog_name": "NVIDIA H100 SXM 80GB",
                "current_price": 2475901.25, "new_price": 5260901.64, "state": "held", "change_pct": 112.5,
                "error": None, "offers": [{"source": "serverbox", "title": "H100 SXM5", "priceRub": 5260901.64,
                                           "url": "https://server-box.ru/product/x"}],
            }]
            calls = []

            def fake_api(method, url, body=None):
                calls.append((method, url, body))
                return {**GPUS[1], "comment": "fresh"} if method == "GET" else body

            with patch.object(Backend, "request", side_effect=fake_api):
                result = feed.apply_one("gpu", 2)
            self.assertEqual(result["state"], "applied")
            self.assertEqual([c[0] for c in calls], ["GET", "PUT"])
            self.assertEqual(calls[1][2]["priceRub"], 5260901.64)
            self.assertEqual(feed.prices()[0]["state"], "applied")
            with self.assertRaises(ValueError):  # повторно применять нечего
                feed.apply_one("gpu", 2)
            with self.assertRaises(LookupError):
                feed.apply_one("gpu", 99)


class BackendLoginTest(unittest.TestCase):
    """Вход в каталог как у настоящего бэкенда: CSRF-кука и заголовок, затем сессия."""

    def test_login_csrf_session_and_relogin(self):
        import threading
        from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

        sessions = {"valid": set()}
        calls = []

        class FakeBackend(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def cookies(self):
                return dict(p.strip().split("=", 1) for p in (self.headers.get("Cookie") or "").split(";") if "=" in p)

            def reply(self, status, body=None, set_cookie=None):
                data = json.dumps(body).encode() if body is not None else b""
                self.send_response(status)
                if set_cookie:
                    self.send_header("Set-Cookie", set_cookie + "; Path=/api; Secure; HttpOnly")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def do_GET(self):  # noqa: N802
                calls.append(("GET", self.path))
                if self.path == "/api/auth/csrf":
                    return self.reply(200, {"headerName": "X-XSRF-TOKEN", "token": "t1"}, "XSRF-TOKEN=t1")
                if self.cookies().get("AI_SESSION") not in sessions["valid"]:
                    return self.reply(401)
                return self.reply(200, GPUS)

            def do_PUT(self):  # noqa: N802
                calls.append(("PUT", self.path))
                ok = self.cookies().get("AI_SESSION") in sessions["valid"] and self.headers.get("X-XSRF-TOKEN") == "t1"
                return self.reply(200 if ok else 403, {})

            def do_POST(self):  # noqa: N802
                calls.append(("POST", self.path))
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                if self.headers.get("X-XSRF-TOKEN") != "t1" or body != {"username": "svc", "password": "pw"}:
                    return self.reply(401)
                session = f"s{len(sessions['valid']) + 1}"
                sessions["valid"].add(session)
                return self.reply(200, {"username": "svc", "role": "ADMIN"}, f"AI_SESSION={session}")

        server = ThreadingHTTPServer(("127.0.0.1", 0), FakeBackend)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            backend = Backend(f"http://127.0.0.1:{server.server_address[1]}/api", "svc", "pw")
            self.assertEqual(backend.request("GET", "/gpus")[0]["id"], 1)
            backend.request("PUT", "/gpus/1", {"priceRub": 1})
            # Сессия истекла на бэкенде – клиент сам входит заново
            sessions["valid"].clear()
            self.assertEqual(len(backend.request("GET", "/gpus")), len(GPUS))
            self.assertEqual(sum(1 for c in calls if c == ("POST", "/api/auth/login")), 2)

            bad = Backend(f"http://127.0.0.1:{server.server_address[1]}/api", "svc", "wrong")
            with self.assertRaises(Exception) as failed:
                bad.request("GET", "/gpus")
            self.assertIn("логин и пароль", str(failed.exception))
        finally:
            server.shutdown()
            server.server_close()


class HttpApiTest(unittest.TestCase):
    def test_routes_with_base_path_and_refresh_token(self):
        import threading
        import urllib.error
        import urllib.request
        from http.server import ThreadingHTTPServer

        from price_feed.service import make_handler

        with tempfile.TemporaryDirectory() as tmp, patch.dict("os.environ", {
            "CACHE_DIR": tmp, "PRICE_FEED_BASE_PATH": "/api/price-feed",
            "PRICE_FEED_USERNAME": "price-feed", "PRICE_FEED_PASSWORD": "x",
        }):
            feed = PriceFeed(Config())
            feed.sources = {"serverbox": {"title": "Server-box", "offers": [
                offer("a", "Видеокарта NVIDIA H100 OEM 80GB", 1.0).to_dict(),
                offer("p", "Серверная платформа X", 2.0, kind="platform").to_dict(),
            ]}}
            # Роль пользователя по куке – как ответил бы /auth/me бэкенда
            roles = {"AI_SESSION=admin": "ADMIN", "AI_SESSION=user": "USER"}
            feed.backend.caller_role = lambda cookie: roles.get(cookie or "")
            server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(feed))
            threading.Thread(target=server.serve_forever, daemon=True).start()
            base = f"http://127.0.0.1:{server.server_address[1]}"

            def get(path, cookie="AI_SESSION=user"):
                request = urllib.request.Request(base + path, headers={"Cookie": cookie})
                with urllib.request.urlopen(request) as resp:
                    return json.loads(resp.read())

            try:
                self.assertEqual(get("/api/price-feed/health", cookie=""), {"status": "ok"})
                with self.assertRaises(urllib.error.HTTPError) as anonymous_get:
                    get("/api/price-feed/prices", cookie="")
                self.assertEqual(anonymous_get.exception.code, 401)
                self.assertEqual(get("/health"), {"status": "ok"})
                self.assertEqual(len(get("/api/price-feed/offers?kind=platform")), 1)
                self.assertEqual(get("/api/price-feed/status")["sources"][0]["items"], 2)
                def post(path, body=None, cookie="AI_SESSION=admin"):
                    headers = {"Content-Type": "application/json", "Cookie": cookie}
                    data = json.dumps(body).encode() if body is not None else None
                    return urllib.request.urlopen(
                        urllib.request.Request(base + path, data=data, method="POST", headers=headers))

                with self.assertRaises(urllib.error.HTTPError) as anonymous:
                    post("/api/price-feed/refresh", cookie="")
                self.assertEqual(anonymous.exception.code, 401)
                with self.assertRaises(urllib.error.HTTPError) as user:
                    post("/api/price-feed/refresh", cookie="AI_SESSION=user")
                self.assertEqual(user.exception.code, 403)  # обычный пользователь только смотрит
                with self.assertRaises(urllib.error.HTTPError) as csrf_blocked:
                    urllib.request.urlopen(urllib.request.Request(
                        base + "/api/price-feed/refresh",
                        data=b"x=1",
                        method="POST",
                        headers={"Content-Type": "text/plain", "Cookie": "AI_SESSION=admin"},
                    ))
                self.assertEqual(csrf_blocked.exception.code, 403)
                feed.last_run = {"finishedAt": "2999-01-01T00:00:00+00:00"}  # только что обновлялись
                with self.assertRaises(urllib.error.HTTPError) as cooldown:
                    post("/api/price-feed/refresh")
                self.assertEqual(cooldown.exception.code, 429)
                with patch.object(PriceFeed, "run", return_value={}):
                    feed.last_run = {}
                    self.assertEqual(post("/api/price-feed/refresh").status, 202)
                with self.assertRaises(urllib.error.HTTPError) as bad:
                    post("/api/price-feed/apply", {"kind": "gpu"})
                self.assertEqual(bad.exception.code, 400)
            finally:
                server.shutdown()
                server.server_close()


class ComposedPlatformsTest(unittest.TestCase):
    def test_composed_and_customer_platforms_are_not_auto_priced(self):
        from price_feed.pricing import is_composed

        plain = {"id": 1, "name": "Supermicro AS-1024US-TRT"}
        composed = {
            "id": 2,
            "name": "Supermicro AS-1024US-TRT · вариант",
            "comment": "[Цена из прайсов, 14.12.2026: CPU: AMD EPYC 9124 × 2 – 148 972 ₽]",
        }
        customer = {"id": 3, "name": "Supermicro AS-1024US-TRT", "customer": "Заказчик"}
        self.assertFalse(is_composed(plain))
        self.assertTrue(is_composed(composed))
        self.assertTrue(is_composed(customer))
        offer = Offer(source="t", sku="1", kind="platform",
                      title="Серверная платформа Supermicro AS-1024US-TRT", price_rub=100.0)
        match_offers([offer], [], [composed, customer, plain])
        self.assertEqual(offer.catalog_id, 1)


if __name__ == "__main__":
    unittest.main()
