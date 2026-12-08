"""OAuth untuk server MCP jarak jauh (Fase 12, D10).

Alur (OAuth 2.1 + PKCE + pendaftaran klien dinamis, ditangani SDK `mcp`): pengguna menekan "Sign in" -> backend menyambung ke server
dengan penyedia OAuth -> browser sistem dibuka ke halaman login server -> server mengarahkan ke
`http://127.0.0.1:<port>/api/mcp/oauth/callback?code=...&state=...` -> `deliver` meneruskan kode ke alur yang menunggu -> token disimpan.

Aturan keamanan:
* Token dan data klien OAuth hanya disimpan terenkripsi lewat `secret_store`; tidak pernah ada di tabel, log, atau respons API.
* Satu alur per server, kedaluwarsa 10 menit. Callback hanya diterima bila `state`-nya sama dengan alur yang menunggu dan belum pernah dipakai; selain itu ditolak.
* Alamat otorisasi yang dibuka di browser harus https (http hanya loopback, untuk uji), tanpa kredensial di URL.
* Koneksi otomatis saat start TIDAK pernah membuka browser: tanpa token tersimpan server hanya berstatus "needs sign-in".
* Untuk kanal pesan (Telegram, WhatsApp, Gmail), alur berjalan dengan `open_browser=False` dan tautan dikirim ke pengguna tanpa pernah masuk log atau audit.
"""

from __future__ import annotations

import asyncio
import concurrent.futures
import hmac
import json
import logging
import os
import threading
import time
import webbrowser
from dataclasses import dataclass, field
from typing import Any, Callable, Optional
from urllib.parse import parse_qs, urlparse

import secret_store

for _http_logger in ("httpx", "httpx2", "httpcore", "httpcore2"):
    logging.getLogger(_http_logger).setLevel(logging.WARNING)  # URL OAuth bisa memuat parameter state/code/token
logger = logging.getLogger(__name__)

FLOW_TIMEOUT_SECONDS = 600.0
CALLBACK_PATH = "/api/mcp/oauth/callback"
_LOOPBACK_HOSTS = frozenset({"127.0.0.1", "localhost", "::1"})
CHANNEL_SIGN_IN_TEMPLATE = "Sign in to {name} (one-time, 10 min, open on your PC): {url}"
DESKTOP_CONNECT_TEMPLATE = "Open Works on your PC to connect {name}."


class OAuthError(Exception):
    """Pesan aman ditampilkan ke pengguna (tanpa token atau URL berparameter)."""


# --- penyimpanan token (terenkripsi) -------------------------------------------------------------------------------


def _secret_name(server_id: str, part: str) -> str:
    return f"mcp_oauth_{server_id.replace('-', '_')}_{part}"


class SecretTokenStorage:
    """`TokenStorage` dari SDK `mcp`, disimpan di `secret_store` (Credential Manager menjaga kunci utamanya)."""

    def __init__(self, server_id: str) -> None:
        self.server_id = server_id

    async def _get(self, part: str) -> Optional[dict[str, Any]]:
        raw = await asyncio.to_thread(secret_store.get, _secret_name(self.server_id, part))
        try:
            return json.loads(raw) if raw else None
        except ValueError:
            return None

    async def _put(self, part: str, payload: dict[str, Any]) -> None:
        await asyncio.to_thread(secret_store.put, _secret_name(self.server_id, part), json.dumps(payload))

    async def get_tokens(self):  # noqa: ANN201
        from mcp.shared.auth import OAuthToken

        data = await self._get("tokens")
        return OAuthToken.model_validate(data) if data else None

    async def set_tokens(self, tokens) -> None:  # noqa: ANN001
        await self._put("tokens", tokens.model_dump(mode="json", exclude_none=True))
        # Kedaluwarsa mutlak disimpan sendiri: SDK hanya tahu `expires_in` relatif, sehingga setelah restart token basi dianggap berlaku
        # dan memicu masuk ulang lewat browser alih-alih refresh senyap.
        lifetime = getattr(tokens, "expires_in", None)
        await self._put("expiry", {"at": time.time() + int(lifetime)} if lifetime else {})

    async def get_expiry(self) -> Optional[float]:
        data = await self._get("expiry")
        value = data.get("at") if data else None
        return float(value) if isinstance(value, (int, float)) else None

    async def get_client_info(self):  # noqa: ANN201
        from mcp.shared.auth import OAuthClientInformationFull

        data = await self._get("client")
        return OAuthClientInformationFull.model_validate(data) if data else None

    async def set_client_info(self, client_info) -> None:  # noqa: ANN001
        await self._put("client", client_info.model_dump(mode="json", exclude_none=True))


def has_tokens(server_id: str) -> bool:
    return secret_store.get(_secret_name(server_id, "tokens")) is not None


def forget(server_id: str) -> None:
    """Keluar (sign out): hapus token dan data klien."""
    for part in ("tokens", "client", "expiry"):
        secret_store.delete(_secret_name(server_id, part))


# --- alur masuk ----------------------------------------------------------------------------------------------------


@dataclass
class Flow:
    server_id: str
    started: float = field(default_factory=time.monotonic)
    state: Optional[str] = None
    authorization_url: Optional[str] = None
    result: "concurrent.futures.Future[dict[str, Optional[str]]]" = field(default_factory=concurrent.futures.Future)
    open_browser: bool = True
    ttl: Optional[float] = None
    clock: Callable[[], float] = time.monotonic
    url_ready: threading.Event = field(default_factory=threading.Event)
    used: bool = False

    @property
    def timeout_seconds(self) -> float:
        return FLOW_TIMEOUT_SECONDS if self.ttl is None else self.ttl

    @property
    def expired(self) -> bool:
        return self.clock() - self.started > self.timeout_seconds


_flows: dict[str, Flow] = {}
_lock = threading.Lock()


def open_in_browser(url: str) -> None:
    webbrowser.open(url)


# Pengait uji: browser palsu. Produksi memakai browser sistem.
_open_url: Callable[[str], None] = open_in_browser


def set_browser_opener(opener: Callable[[str], None]) -> None:
    global _open_url
    _open_url = opener


def safe_authorization_url(url: str) -> bool:
    if not isinstance(url, str) or not url or any(ch <= " " or ch == "\x7f" for ch in url):
        return False
    parsed = urlparse(url)
    if parsed.username or parsed.password:
        return False
    return parsed.scheme == "https" or (parsed.scheme == "http" and (parsed.hostname or "") in _LOOPBACK_HOSTS)


def begin(
    server_id: str,
    *,
    open_browser: bool = True,
    ttl: Optional[float] = None,
    clock: Callable[[], float] = time.monotonic,
) -> Flow:
    """Mulai alur baru untuk server ini; menolak bila ada yang masih menunggu."""
    with _lock:
        current_flow = _flows.get(server_id)
        if current_flow is not None and not current_flow.used and not current_flow.expired and not current_flow.result.done():
            raise OAuthError("A sign-in for this server is already waiting. Finish it in the browser or wait for it to expire.")
        flow = Flow(server_id, started=clock(), open_browser=open_browser, ttl=ttl, clock=clock)
        _flows[server_id] = flow
        return flow


def current(server_id: str) -> Optional[Flow]:
    with _lock:
        return _flows.get(server_id)


def finish(server_id: str, flow: Optional[Flow] = None) -> None:
    with _lock:
        if flow is None or _flows.get(server_id) is flow:
            _flows.pop(server_id, None)


def deliver(code: Optional[str], state: Optional[str], error: Optional[str] = None) -> Optional[str]:
    """Terima hasil callback dari browser. Mengembalikan id server bila cocok dengan alur yang menunggu, selain itu None (ditolak)."""
    if not state or not isinstance(state, str):
        return None
    with _lock:
        for server_id, flow in _flows.items():
            if flow.state and not flow.used and not flow.result.done() and hmac.compare_digest(flow.state, state):
                flow.used = True
                if flow.expired:
                    flow.result.set_exception(OAuthError("The sign-in timed out. Try again."))
                    return None
                if error or not code:
                    flow.result.set_exception(OAuthError("The server denied the sign-in."))
                else:
                    flow.result.set_result({"code": code, "state": state})
                return server_id
    return None


async def redirect_handler(flow: Flow, url: str) -> None:
    """Dipanggil SDK dengan alamat otorisasi: simpan `state`, lalu buka di browser sistem bila `flow.open_browser` aktif."""
    if not safe_authorization_url(url):
        flow.url_ready.set()
        raise OAuthError("The server returned an unsafe sign-in address.")
    query = parse_qs(urlparse(url).query)
    state = (query.get("state") or [None])[0]
    if not state:
        flow.url_ready.set()
        raise OAuthError("The server returned a sign-in address without state.")
    flow.state = state
    flow.authorization_url = url
    flow.url_ready.set()
    if flow.open_browser:
        await asyncio.to_thread(_open_url, url)


async def callback_handler(flow: Flow):  # noqa: ANN201
    """Tunggu callback dari browser (paling lama `flow.timeout_seconds`)."""
    from mcp.client.auth import AuthorizationCodeResult

    try:
        data = await asyncio.wait_for(asyncio.wrap_future(flow.result), flow.timeout_seconds)
    except TimeoutError:
        raise OAuthError("The sign-in timed out. Try again.") from None
    return AuthorizationCodeResult(code=data["code"] or "", state=data["state"])


def local_callback_url() -> str:
    """Alamat callback loopback backend saat ini (`PORT`, bawaan 8000)."""
    raw = (os.getenv("PORT") or "8000").strip()
    try:
        port = int(raw)
    except ValueError:
        port = 8000
    if not 1 <= port <= 65535:
        port = 8000
    return f"http://127.0.0.1:{port}{CALLBACK_PATH}"


def _clean_label(value: Any, fallback: str) -> str:
    cleaned = " ".join(str(value or "").split())[:80]
    return cleaned or fallback


def format_channel_sign_in(name: str, url: str) -> str:
    """Teks tautan sign-in untuk kanal pesan sesuai ADR §13.3."""
    return CHANNEL_SIGN_IN_TEMPLATE.format(name=_clean_label(name, "this connector"), url=url)


def format_desktop_connect(name: str) -> str:
    """Teks tolakan untuk keadaan non-sign_in di kanal pesan sesuai ADR §13.3."""
    return DESKTOP_CONNECT_TEMPLATE.format(name=_clean_label(name, "this connector"))


def connect_question_target(item: dict[str, Any]) -> tuple[str, str, str]:
    """Ekstrak ``(state, server_id, name)`` dari item kartu ``kind == 'connect'``."""
    connect = item.get("connect") if isinstance(item.get("connect"), dict) else {}
    state = str(connect.get("state") or "").strip()
    server_id = str(connect.get("server") or "").strip()
    name = _clean_label(connect.get("name") or item.get("summary") or server_id, "this connector")
    return state, server_id, name


def start_channel_sign_in(
    server_id: str,
    *,
    redirect_uri: Optional[str] = None,
    wait_timeout: float = 15.0,
    ttl: Optional[float] = None,
    clock: Callable[[], float] = time.monotonic,
    manager: Any = None,
) -> str:
    """Mulai alur OAuth sekali pakai (TTL 10 menit, tanpa membuka browser backend) untuk kanal pesan dan kembalikan tautannya.

    Tautan dan token tidak pernah ditulis ke log atau audit.
    """
    import mcp_manager
    from store import mcp as mcp_store

    if not isinstance(server_id, str) or not mcp_store.valid_id(server_id):
        raise OAuthError("Server not found.")
    server = mcp_store.get(server_id)
    if server is None:
        raise OAuthError("Server not found.")
    if server.get("auth") != "oauth":
        raise OAuthError("This server does not use OAuth.")
    if server["status"] != "approved":
        raise OAuthError("Approve the server before signing in.")
    flow = begin(server_id, open_browser=False, ttl=ttl, clock=clock)
    callback_uri = redirect_uri or local_callback_url()
    target_manager = manager if manager is not None else mcp_manager.manager

    def run() -> None:
        try:
            target_manager.connect(server_id, flow=flow, redirect_uri=callback_uri)
        except Exception as exc:  # noqa: BLE001 - thread latar: hanya tipe galat, tanpa URL/token
            logger.warning("masuk OAuth kanal server MCP gagal: %s", type(exc).__name__)
        finally:
            flow.url_ready.set()
            finish(server_id, flow)

    threading.Thread(target=run, name=f"mcp-oauth-{server_id}", daemon=True).start()
    ready = flow.url_ready.wait(wait_timeout)
    url = flow.authorization_url
    if ready and url and flow.state and safe_authorization_url(url) and not flow.expired:
        return url
    if not flow.result.done():
        flow.result.set_exception(OAuthError("Could not start sign-in. Try again."))
    finish(server_id, flow)
    raise OAuthError("Could not start sign-in. Try again.")


def _provider_class():  # noqa: ANN202
    from mcp.client.auth import OAuthClientProvider

    class WorksOAuthProvider(OAuthClientProvider):
        async def _initialize(self) -> None:
            await super()._initialize()
            expires_at = await self.context.storage.get_expiry()  # type: ignore[attr-defined]
            if expires_at is not None:
                self.context.token_expiry_time = expires_at

    return WorksOAuthProvider


def build_provider(server: dict[str, Any], redirect_uri: str, flow: Optional[Flow]):  # noqa: ANN201
    """Penyedia OAuth SDK untuk satu server. Tanpa `flow` (koneksi otomatis) tidak ada yang bisa membuka browser."""
    from mcp.shared.auth import OAuthClientMetadata

    async def no_browser(url: str) -> None:
        raise OAuthError("This server needs you to sign in again.")

    async def no_callback():  # noqa: ANN202
        raise OAuthError("This server needs you to sign in again.")

    metadata = OAuthClientMetadata(
        redirect_uris=[redirect_uri],  # type: ignore[list-item]
        client_name="Works",
        grant_types=["authorization_code", "refresh_token"],
        response_types=["code"],
        token_endpoint_auth_method="none",
    )
    return _provider_class()(
        server_url=server["url"],
        client_metadata=metadata,
        storage=SecretTokenStorage(server["id"]),
        redirect_handler=(lambda url: redirect_handler(flow, url)) if flow else no_browser,
        callback_handler=(lambda: callback_handler(flow)) if flow else no_callback,
    )
