"""Клиент API каталога (бэкенд) с входом по логину и паролю.

Бэкенд пускает только вошедших: сессия в куке AI_SESSION и CSRF-токен в заголовке X-XSRF-TOKEN.
Сервис входит как обычный пользователь (нужна роль ADMIN, чтобы менять цены):
  1. GET  /auth/csrf  → токен и кука XSRF-TOKEN
  2. POST /auth/login → кука AI_SESSION
  3. дальше каждый запрос несёт обе куки и заголовок с токеном.
Куки храним сами: у бэкенда они с флагом Secure, а внутри кластера мы ходим по HTTP.
"""
from __future__ import annotations

import json
import threading
import time
import urllib.error
import urllib.request
from http.cookies import SimpleCookie

from .http import TIMEOUT_SECONDS, USER_AGENT, HttpError


class Backend:
    def __init__(self, api_url: str, username: str = "", password: str = "") -> None:
        self.api_url = api_url.rstrip("/")
        self.username = username
        self.password = password
        self.cookies: dict[str, str] = {}
        self.lock = threading.Lock()
        # Кто заходил к сервису из браузера: кука → (роль, когда проверили)
        self._callers: dict[str, tuple[str | None, float]] = {}

    # ---------- низкий уровень ----------

    def _send(self, method: str, path: str, body=None, cookie_header: str | None = None):
        """Один запрос. Возвращает (код, JSON или None). Куки из ответа запоминает."""
        headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
        payload = None
        if body is not None:
            payload = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        own_session = cookie_header is None
        if own_session:
            cookie_header = "; ".join(f"{k}={v}" for k, v in self.cookies.items())
            if "XSRF-TOKEN" in self.cookies:
                headers["X-XSRF-TOKEN"] = self.cookies["XSRF-TOKEN"]
        if cookie_header:
            headers["Cookie"] = cookie_header

        request = urllib.request.Request(self.api_url + path, data=payload, method=method, headers=headers)
        try:
            with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:  # noqa: S310
                status, raw, set_cookies = response.status, response.read(), response.headers.get_all("Set-Cookie")
        except urllib.error.HTTPError as exc:
            status, raw, set_cookies = exc.code, exc.read(2000), exc.headers.get_all("Set-Cookie")
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            raise HttpError(f"{method} {path}: {getattr(exc, 'reason', exc)}") from exc

        # Куки запоминаем только для своей сессии, не для проверки чужой
        for line in (set_cookies or []) if own_session else []:
            for name, morsel in SimpleCookie(line).items():
                self.cookies[name] = morsel.value
        try:
            data = json.loads(raw) if raw else None
        except ValueError:
            data = None
        return status, data

    # ---------- сервис как пользователь ----------

    def login(self) -> None:
        self.cookies.clear()
        status, data = self._send("GET", "/auth/csrf")
        if status == 200 and isinstance(data, dict) and data.get("token"):
            self.cookies.setdefault("XSRF-TOKEN", data["token"])
        status, data = self._send("POST", "/auth/login", {"username": self.username, "password": self.password})
        if status != 200:
            raise HttpError(f"Вход в каталог не удался (HTTP {status}): проверьте логин и пароль сервиса цен")
        # После входа бэкенд может выдать новый CSRF-токен
        self._send("GET", "/auth/csrf")

    def request(self, method: str, path: str, body=None):
        """Запрос от имени сервиса. Сессия истекла – входим заново один раз."""
        with self.lock:
            if self.username and "AI_SESSION" not in self.cookies:
                self.login()
            status, data = self._send(method, path, body)
            if status in (401, 403) and self.username:
                self.login()
                status, data = self._send(method, path, body)
        if status >= 400:
            detail = data.get("message") or data.get("error") if isinstance(data, dict) else None
            raise HttpError(f"{method} {path}: HTTP {status}{f' {detail}' if detail else ''}")
        return data

    # ---------- кто пришёл из браузера ----------

    def caller_role(self, cookie_header: str | None) -> str | None:
        """Роль пользователя по его куке (ADMIN, USER) или None, если он не вошёл.
        Ответ бэкенда помним минуту, чтобы не спрашивать на каждый запрос."""
        if not cookie_header or "AI_SESSION=" not in cookie_header:
            return None
        cached = self._callers.get(cookie_header)
        if cached and time.monotonic() - cached[1] < 60:
            return cached[0]
        try:
            status, data = self._send("GET", "/auth/me", cookie_header=cookie_header)
        except HttpError:
            return None
        role = data.get("role") if status == 200 and isinstance(data, dict) else None
        if len(self._callers) > 1000:
            self._callers.clear()
        self._callers[cookie_header] = (role, time.monotonic())
        return role
