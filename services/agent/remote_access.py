"""Gerbang akses jarak jauh (Fase 10): listener terpisah di ``127.0.0.1`` yang dipublikasikan ``tailscale serve`` (tanpa Funnel).

Gerbang ini adalah **satu-satunya** jalan masuk dari luar mesin, jadi semua keputusan keamanan ada di sini dan diuji satu per satu:

1. Permintaan dari Funnel (header ``Tailscale-Funnel-Request``) ditolak: akses hanya dari tailnet.
2. ``Host`` harus nama tailnet yang dikonfigurasi (atau loopback untuk uji lokal); ``Origin`` (bila ada) harus origin sendiri.
3. Semua ``/api/*`` memerlukan token perangkat (hasil pairing; disimpan sebagai hash, kedaluwarsa, dapat dicabut) dan
   hanya rute pada daftar putih ``ALLOWED`` yang diteruskan. Pengaturan, rahasia, folder, MCP, backup, jadwal tulis, dan
   pairing tidak tersedia dari jauh. Mengisi kartu ``request_secret`` juga hanya dari desktop (31.10 K7a, audit 26 S3).
4. Yang diteruskan ke aplikasi utama diberi identitas baru: ``Host`` loopback, token sesi internal, dan kunci scope
   ``works_channel = "web-remote"`` (klien tidak dapat mengisinya karena bukan header).
5. UI statis dilayani tanpa autentikasi (tidak memuat rahasia) dengan CSP ketat yang sama dengan aplikasi desktop.
"""

from __future__ import annotations

import asyncio
import json
import re
from pathlib import Path
from typing import Any, Callable, Optional

from starlette.responses import FileResponse, JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

import webhooks
from local_access import LOOPBACK_HOSTS, configured_token
from store import audit, remote

CHANNEL = "web-remote"
MAX_PAIR_BODY_BYTES = 4096

_GET = frozenset({"GET", "HEAD"})
_ID = r"[^/]+"

# (metode, pola path lengkap). Hanya ini yang boleh dari perangkat jauh; selebihnya 403 ``not_available_remotely``.
ALLOWED: tuple[tuple[frozenset[str], re.Pattern[str]], ...] = tuple(
    (methods, re.compile(rf"^{pattern}\Z"))
    for methods, pattern in (
        (_GET, r"/api/conversations(/latest|/titles)?"),
        (frozenset({"POST"}), r"/api/conversations"),
        (_GET, rf"/api/conversations/{_ID}(/active-path|/messages|/pending-tool-call)?"),
        (frozenset({"PATCH"}), rf"/api/conversations/{_ID}"),
        (frozenset({"POST"}), rf"/api/conversations/{_ID}/archive"),
        (frozenset({"POST"}), r"/api/chat/(stream|ask-user-response|action-response)"),
        (_GET, r"/api/(chat-files|files)/.+"),
        (_GET, rf"/api/messages/{_ID}/action-decisions"),
        (_GET, r"/api/messages/explain-notes"),
        (frozenset({"POST"}), rf"/api/messages/{_ID}/explain-notes(/{_ID}/again)?"),
        (_GET, r"/api/tasks(/[^/]+(/events)?)?"),
        (frozenset({"POST"}), rf"/api/tasks/{_ID}/stop"),
        (_GET, r"/api/notifications(/stream|/channels)?"),
        (frozenset({"POST"}), r"/api/notifications/read"),
        (_GET, r"/api/schedule/jobs(/[^/]+(/runs)?)?"),
        (_GET, r"/api/(memories|memories/search|search|skills|skills/[^/]+)"),
        (_GET, r"/api/(models|roles|providers)"),
        (frozenset({"POST"}), r"/api/tts"),
        # 32.2: tiap perangkat hanya mengurus langganan push miliknya (ID dari identitas gerbang). Tanpa /api/secrets; perangkat view-only boleh.
        (frozenset({"POST", "DELETE"}), r"/api/remote/push-subscription"),
        (_GET, r"/api/remote/push-public-key"),
    )
)

# 32.1: rute yang menyetujui sesuatu atas nama pemilik. Perangkat dengan ``can_approve = 0`` (view-only) ditolak 403 ``device_read_only``;
# membaca dan mengirim pesan (``/api/chat/stream``) tetap boleh. Rute pengubah izin sengaja TIDAK ada di ``ALLOWED``.
APPROVAL_ROUTES: tuple[tuple[frozenset[str], re.Pattern[str]], ...] = tuple(
    (methods, re.compile(rf"^{pattern}\Z"))
    for methods, pattern in (
        (frozenset({"POST"}), r"/api/chat/(ask-user-response|action-response)"),
        (frozenset({"POST"}), rf"/api/tasks/{_ID}/stop"),
    )
)

# Satu-satunya rute tanpa token perangkat selain berkas statis.
PUBLIC_API = {("GET", "/health"), ("HEAD", "/health"), ("POST", "/api/remote/pair")}


def is_allowed(method: str, path: str) -> bool:
    method = method.upper()
    return any(method in methods and pattern.match(path) for methods, pattern in ALLOWED)


def needs_approval(method: str, path: str) -> bool:
    method = method.upper()
    return any(method in methods and pattern.match(path) for methods, pattern in APPROVAL_ROUTES)


def _hostname(value: str) -> str:
    value = value.strip().lower()
    if value.startswith("["):
        return value.split("]", 1)[0] + "]"
    return value.split(":", 1)[0]


# Sama dengan WEBAPP_FRAME_CSP di apps/desktop/src/csp.mjs: dokumen iframe widget web-app (origin opak, tanpa jaringan).
WEBAPP_FRAME_CSP = "; ".join(
    (
        "default-src 'none'",
        "script-src 'unsafe-inline'",
        "style-src 'unsafe-inline'",
        "img-src data: blob:",
        "media-src data: blob:",
        "font-src data:",
        "connect-src 'none'",
        "frame-src 'none'",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
        "frame-ancestors 'self'",
    )
)


def csp(*, sandbox_frame: bool, webapp_frame: bool = False) -> str:
    if webapp_frame:
        return WEBAPP_FRAME_CSP
    directives = {
        "default-src": "'none'",
        "script-src": "'self' 'wasm-unsafe-eval'" + (" 'unsafe-eval'" if sandbox_frame else ""),
        "style-src": "'self' 'unsafe-inline'",
        "img-src": "'self' data: blob:",
        "media-src": "'self' blob: data:",
        "font-src": "'self' data:",
        "connect-src": "'self' https://cdn.jsdelivr.net/pyodide/",
        "worker-src": "'self' blob: data:",
        "manifest-src": "'self'",
        "frame-src": "'self' blob: data: about:",
        "object-src": "'none'",
        "base-uri": "'self'",
        "form-action": "'none'",
        "frame-ancestors": "'self'" if sandbox_frame else "'none'",
    }
    return "; ".join(f"{name} {value}" for name, value in directives.items())


def _source(scope: Scope, headers: dict[str, str]) -> str:
    """Sumber permintaan untuk pembatas laju: entri TERAKHIR ``X-Forwarded-For`` (ditambahkan ``tailscale serve``; entri sebelumnya bisa
    dipalsukan klien) bila ada, selain itu alamat klien soket. Dipotong dan disanitasi: dipakai sebagai kunci dictionary saja."""
    forwarded = headers.get("x-forwarded-for", "").split(",")[-1].strip()
    client = scope.get("client")
    raw = forwarded or (client[0] if client else "local")
    return "".join(ch for ch in raw if ch.isalnum() or ch in ".:-_")[:64] or "local"


class RemoteGateway:
    """ASGI: autentikasi + daftar putih + penggantian identitas di depan aplikasi utama."""

    def __init__(
        self,
        inner: ASGIApp,
        *,
        ui_dir: Optional[Path] = None,
        settings: Callable[[], dict[str, Any]] = remote.get_settings,
        session_token: Callable[[], str] = configured_token,
        listen_port: int = 0,
    ) -> None:
        self.inner = inner
        self.ui_dir = Path(ui_dir).resolve() if ui_dir else None
        self.settings = settings
        self.session_token = session_token
        self.listen_port = listen_port

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "lifespan":
            while True:
                message = await receive()
                if message["type"] == "lifespan.startup":
                    await send({"type": "lifespan.startup.complete"})
                elif message["type"] == "lifespan.shutdown":
                    await send({"type": "lifespan.shutdown.complete"})
                    return
        if scope["type"] != "http":
            return  # WebSocket tidak dipakai; sambungan ditutup
        headers = {name.decode("latin-1").lower(): value.decode("latin-1") for name, value in scope.get("headers", [])}
        denial = self._network_denial(headers)
        if denial is not None:
            await self._json(denial[0], denial[1], scope, receive, send)
            return
        method, path = scope["method"].upper(), scope["path"]
        if path.startswith("/api/") or path == "/health":
            await self._api(scope, receive, send, headers, method, path)
        elif method in _GET:
            await self._static(scope, receive, send, path)
        else:
            await self._json(405, "method_not_allowed", scope, receive, send)

    # --- pemeriksaan jaringan -------------------------------------------------------------------------------------

    def _network_denial(self, headers: dict[str, str]) -> Optional[tuple[int, str]]:
        if "tailscale-funnel-request" in headers:
            return 403, "funnel_not_allowed"
        configured = self.settings().get("remote_hostname") or ""
        host = _hostname(headers.get("host", ""))
        if host not in LOOPBACK_HOSTS and not (configured and host == configured):
            return 403, "host_not_allowed"
        origin = headers.get("origin")
        if origin is not None:
            allowed = {f"http://{name}:{self.listen_port}" for name in ("127.0.0.1", "localhost")}
            if configured:
                allowed.add(f"https://{configured}")
            if origin not in allowed:
                return 403, "origin_not_allowed"
        return None

    # --- API --------------------------------------------------------------------------------------------------------

    async def _api(self, scope: Scope, receive: Receive, send: Send, headers: dict[str, str], method: str, path: str) -> None:
        if not self.settings().get("remote_enabled"):
            await self._json(503, "remote_disabled", scope, receive, send)
            return
        source = _source(scope, headers)
        if (method, path) == ("POST", "/api/remote/pair"):
            await self._pair(scope, receive, send, headers, source)
            return
        if (method, path) in PUBLIC_API:
            await self._forward(scope, receive, send, device=None)
            return
        if webhooks.is_fire_request(method, path):  # 15.5-e: token hook diperiksa aplikasi; sumber asli diteruskan untuk pembatas kegagalan
            await self._forward(scope, receive, send, device=None, hook_source=source)
            return
        if remote.token_limiter.locked(source):
            await self._json(429, "too_many_attempts", scope, receive, send)
            return
        scheme, _, supplied = headers.get("authorization", "").partition(" ")
        device = await asyncio.to_thread(remote.verify_token, supplied.strip()) if scheme.lower() == "bearer" else None
        if device is None:
            remote.token_limiter.record(source)  # token salah/tanpa token dihitung per sumber
            await self._json(401, "device_token_required", scope, receive, send)
            return
        if remote.request_limiter.locked(device["id"]):
            await self._json(429, "rate_limited", scope, receive, send)
            return
        remote.request_limiter.record(device["id"])
        if not is_allowed(method, path):
            await asyncio.to_thread(self._audit_denied, method, path, device)
            await self._json(403, "not_available_remotely", scope, receive, send)
            return
        if not device["can_approve"] and needs_approval(method, path):
            await asyncio.to_thread(self._audit_denied, method, path, device)
            await self._json(403, "device_read_only", scope, receive, send)
            return
        await self._forward(scope, receive, send, device=device)

    @staticmethod
    def _audit_denied(method: str, path: str, device: dict[str, Any]) -> None:
        try:
            audit.record("remote_request", "admin", "blocked", summary=f"{method} {path}", detail={"device": device["id"]}, channel=CHANNEL, actor="user")
        except Exception:  # noqa: BLE001 - audit tidak boleh mengubah hasil penolakan
            pass

    @staticmethod
    def _audit_paired(device: dict[str, Any]) -> None:
        try:
            audit.record("remote_pair", "admin", "allowed", summary=f"perangkat dipasangkan: {device['name']}", detail={"device": device["id"]}, channel=CHANNEL, actor="user")
        except Exception:  # noqa: BLE001
            pass

    async def _pair(self, scope: Scope, receive: Receive, send: Send, headers: dict[str, str], source: str = "local") -> None:
        if remote.limiter.locked() or remote.source_limiter.locked(source):
            await self._json(429, "too_many_attempts", scope, receive, send)
            return
        body = b""
        while True:
            message = await receive()
            body += message.get("body", b"")
            if len(body) > MAX_PAIR_BODY_BYTES:
                await self._json(413, "body_too_large", scope, receive, send)
                return
            if not message.get("more_body"):
                break
        try:
            data = json.loads(body or b"{}")
            code, name = str(data.get("code", "")), str(data.get("name", ""))
        except (ValueError, AttributeError):
            await self._json(400, "invalid_body", scope, receive, send)
            return
        device = await asyncio.to_thread(remote.redeem_device, code, name, source)
        if device is None:  # pesan sama untuk kode salah, kedaluwarsa, terpakai, atau batas perangkat: tanpa petunjuk bagi penebak
            await self._json(401, "pairing_failed", scope, receive, send)
            return
        await asyncio.to_thread(self._audit_paired, device)
        await JSONResponse({"token": device["token"], "device": {"id": device["id"], "name": device["name"]}, "expires_at": device["expires_at"]}, headers={"Cache-Control": "no-store"})(scope, receive, send)

    async def _forward(self, scope: Scope, receive: Receive, send: Send, *, device: Optional[dict[str, Any]], hook_source: Optional[str] = None) -> None:
        """Teruskan dengan identitas internal. Header klien yang menentukan identitas dibuang."""
        drop = {b"authorization", b"host", b"origin", b"cookie", b"x-forwarded-for", b"x-forwarded-host", b"x-forwarded-proto"}
        headers = [(name, value) for name, value in scope["headers"] if name.lower() not in drop and not name.lower().startswith((b"tailscale-", b"x-works-"))]
        headers.append((b"host", b"127.0.0.1"))
        if hook_source is not None:
            # Webhook: token hook milik klien dipertahankan, token sesi aplikasi TIDAK ditambahkan.
            client_auth = next((value for name, value in scope["headers"] if name.lower() == b"authorization"), None)
            if client_auth is not None:
                headers.append((b"authorization", client_auth))
        else:
            token = self.session_token()
            if token:
                headers.append((b"authorization", f"Bearer {token}".encode()))
        inner_scope = dict(scope)
        inner_scope["headers"] = headers
        inner_scope["works_channel"] = CHANNEL
        inner_scope["works_device"] = device["id"] if device else None
        if hook_source is not None:
            inner_scope["works_source"] = hook_source
        await self.inner(inner_scope, receive, send)

    # --- UI statis --------------------------------------------------------------------------------------------------

    async def _static(self, scope: Scope, receive: Receive, send: Send, path: str) -> None:
        if self.ui_dir is None or not (self.ui_dir / "index.html").is_file():
            await self._json(404, "ui_not_available", scope, receive, send)
            return
        from urllib.parse import unquote

        relative = unquote(path).lstrip("/")
        if "\x00" in relative or "\\" in relative:
            await self._json(404, "not_found", scope, receive, send)
            return
        target = (self.ui_dir / (relative or "index.html")).resolve()
        if self.ui_dir != target and self.ui_dir not in target.parents:
            await self._json(404, "not_found", scope, receive, send)
            return
        if not target.is_file():
            if "." in Path(relative).name:
                await self._json(404, "not_found", scope, receive, send)
                return
            target = self.ui_dir / "index.html"  # rute SPA
        headers = {"X-Content-Type-Options": "nosniff", "Cache-Control": "no-cache"}
        if target.suffix.lower() in (".html", ".htm"):
            headers["Content-Security-Policy"] = csp(sandbox_frame=target.name == "python-frame.html", webapp_frame=target.name == "webapp-frame.html")
            headers["Referrer-Policy"] = "no-referrer"
        if target.name == "manifest.webmanifest":  # mimetypes tidak mengenalnya di semua OS
            headers["Content-Type"] = "application/manifest+json"
        elif target.name == "sw.js":  # 32.3: service worker push; tidak butuh sumber daya apa pun
            headers["Content-Type"] = "text/javascript; charset=utf-8"
            headers["Content-Security-Policy"] = "default-src 'none'"
        if relative.startswith("pyodide/"):
            headers["Access-Control-Allow-Origin"] = "*"  # iframe sandbox beroigin opak memuat inti Pyodide
        await FileResponse(target, headers=headers)(scope, receive, send)

    @staticmethod
    async def _json(status: int, code: str, scope: Scope, receive: Receive, send: Send) -> None:
        await JSONResponse({"detail": {"code": code}}, status_code=status, headers={"Cache-Control": "no-store"})(scope, receive, send)

