"""Заглушка API стенда по контракту docs/stand-api.md.

Изображает бэкенд, чтобы проверять агента локально, без Б2.12.
Запуск: python3 tools/stand-agent/stub_api.py
"""
import json
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

TOKEN = "dev-token"
OUT_DIR = Path("/tmp/stub-api")

# Очередь заявок. Агент забирает их по одной через GET /api/stand/jobs/next.
QUEUE = [
    {   # самопроверка: Llama, по одному запросу
        "id": 1,
        "variant": {
            "model": {"id": 1, "name": "Llama 3.1 8B Instruct", "hfId": "meta-llama/Llama-3.1-8B-Instruct"},
            "gpu": {"id": 1, "name": "NVIDIA H100 SXM 80GB"},
            "gpuCount": 1, "platform": None, "tp": 1,
            "weightsPrecision": "BF16", "kvPrecision": "BF16",
        },
        "load": {"inputTokens": 2000, "outputTokens": 200, "concurrency": 1, "requestRate": None},
    },
    {   # модели нет на стенде: агент должен ответить /fail
        "id": 2,
        "variant": {
            "model": {"id": 2, "name": "Llama 3.3 70B Instruct", "hfId": "meta-llama/Llama-3.3-70B-Instruct"},
            "gpu": {"id": 1, "name": "NVIDIA H100 SXM 80GB"},
            "gpuCount": 1, "platform": None, "tp": 1,
            "weightsPrecision": "BF16", "kvPrecision": "BF16",
        },
        "load": {"inputTokens": 1000, "outputTokens": 100, "concurrency": 1, "requestRate": None},
    },
]
RUNNING = set()  # id заявок, которые агент забрал и ещё не закрыл


def now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


class Handler(BaseHTTPRequestHandler):

    def send_json(self, code, body=None):
        self.send_response(code)
        if body is None:                       # 204: ответ без тела
            self.end_headers()
            return
        data = json.dumps(body, ensure_ascii=False).encode()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def authorized(self):
        if self.headers.get("Authorization") != f"Bearer {TOKEN}":
            self.send_json(401, {"error": "нет токена или он неверный"})
            return False
        return True

    def do_GET(self):
        if not self.authorized():
            return
        if self.path != "/api/stand/jobs/next":
            return self.send_json(404, {"error": "нет такого пути"})
        if not QUEUE:
            return self.send_json(204)
        job = QUEUE.pop(0)
        job["createdAt"] = job["startedAt"] = now()
        RUNNING.add(job["id"])
        print(f"→ отдал заявку {job['id']}")
        self.send_json(200, job)

    def do_POST(self):
        if not self.authorized():
            return
        parts = self.path.strip("/").split("/")          # ['api','stand','jobs','1','result']
        if (len(parts) != 5 or parts[:3] != ["api", "stand", "jobs"]
                or not parts[3].isdigit() or parts[4] not in ("result", "fail")):
            return self.send_json(404, {"error": "нет такого пути"})
        job_id, action = int(parts[3]), parts[4]
        if job_id not in RUNNING:
            return self.send_json(409, {"error": "заявка не в статусе RUNNING"})

        length = int(self.headers.get("Content-Length", 0))
        body = json.loads(self.rfile.read(length) or b"{}")
        RUNNING.discard(job_id)

        OUT_DIR.mkdir(exist_ok=True)
        path = OUT_DIR / f"{job_id}-{action}.json"
        path.write_text(json.dumps(body, ensure_ascii=False, indent=2))
        print(f"← заявка {job_id}: {action}, тело сохранил в {path}")
        self.send_json(200, {"testId": 100 + job_id} if action == "result" else {})


if __name__ == "__main__":
    print("Заглушка API стенда слушает http://0.0.0.0:8080")
    HTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
