"""Kunci akses backend lokal (Fase 1b).

Backend memegang shell dan file pemilik, jadi hanya proses yang tahu token sesi yang boleh memanggilnya. Tiga pemeriksaan,
semuanya sebelum rute dijalankan:

1. ``Host`` harus loopback (menolak DNS rebinding).
2. ``Origin`` (bila ada) harus ada di daftar origin yang diizinkan; browser selalu mengirimnya, jadi situs web lain ditolak.
3. ``Authorization: Bearer <WORKS_API_TOKEN>`` wajib, kecuali ``/health`` (dipakai peluncur menunggu backend siap).

Tanpa ``WORKS_API_TOKEN`` semua rute selain ``/health`` ditolak (503): gagal tertutup. ``WORKS_DISABLE_LOCAL_ACCESS=1`` mematikan
pemeriksaan dan hanya untuk test offline (``run_offline_tests.py``).
"""

import hmac
import json
import os

import webhooks

from starlette.types import ASGIApp, Message, Receive, Scope, Send

OPEN_PATHS = frozenset({"/health", "/api/mcp/oauth/callback"})  # callback OAuth: dibuka browser tanpa token; hanya diterima bila `state` cocok (routers/admin.py)
LOOPBACK_HOSTS = frozenset({"127.0.0.1", "localhost", "[::1]"})


def configured_token() -> str:
    return (os.getenv("WORKS_API_TOKEN") or "").strip()


def disabled() -> bool:
    return (os.getenv("WORKS_DISABLE_LOCAL_ACCESS") or "").strip().lower() in ("1", "true", "yes")


def _hostname(host_header: str) -> str:
    host = host_header.strip().lower()
    if host.startswith("["):
        return host.split("]", 1)[0] + "]"
    return host.split(":", 1)[0]


class LocalAccessMiddleware:
    """Middleware ASGI murni (aman untuk SSE)."""

    def __init__(self, app: ASGIApp, allowed_origins: list[str]) -> None:
        self.app = app
        self.allowed_origins = frozenset(allowed_origins)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or disabled():
            await self.app(scope, receive, send)
            return
        headers = {name.decode("latin-1").lower(): value.decode("latin-1") for name, value in scope.get("headers", [])}
        denial = self._denial(scope, headers)
        if denial is None:
            await self.app(scope, receive, send)
            return
        status, code = denial
        body = json.dumps({"detail": {"code": code}}).encode()
        start: Message = {
            "type": "http.response.start",
            "status": status,
            "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())],
        }
        await send(start)
        await send({"type": "http.response.body", "body": body})

    def _denial(self, scope: Scope, headers: dict[str, str]) -> tuple[int, str] | None:
        if _hostname(headers.get("host", "")) not in LOOPBACK_HOSTS:
            return 403, "host_not_allowed"
        origin = headers.get("origin")
        if origin is not None and origin not in self.allowed_origins:
            return 403, "origin_not_allowed"
        if scope["path"] in OPEN_PATHS:
            return None
        if webhooks.is_fire_request(scope.get("method", ""), scope["path"]):
            return None  # webhook masuk (15.5-e): memakai token hook sendiri, diperiksa di routers/hooks.py
        token = configured_token()
        if not token:
            return 503, "token_not_configured"
        authorization = headers.get("authorization", "")
        scheme, _, supplied = authorization.partition(" ")
        if scheme.lower() != "bearer" or not hmac.compare_digest(supplied.strip().encode(), token.encode()):
            return 401, "token_required"
        return None
