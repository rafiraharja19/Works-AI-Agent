"""OAuth untuk server MCP jarak jauh (Fase 12, D10).

Alur (OAuth 2.1 + PKCE + pendaftaran klien dinamis, ditangani SDK `mcp`): pengguna menekan "Sign in" -> backend menyambung ke server
dengan penyedia OAuth -> browser sistem dibuka ke halaman login server -> server mengarahkan ke
`http://127.0.0.1:<port>/api/mcp/oauth/callback?code=...&state=...` -> `deliver` meneruskan kode ke alur yang menunggu -> token disimpan.

Aturan keamanan:
* Token dan data klien OAuth hanya disimpan terenkripsi lewat `secret_store`; tidak pernah ada di tabel, log, atau respons API.
* Satu alur per server, kedaluwarsa 5 menit. Callback hanya diterima bila `state`-nya sama dengan alur yang menunggu; selain itu ditolak.
* Alamat otorisasi yang dibuka di browser harus https (http hanya loopback, untuk uji), tanpa kredensial di URL.
* Koneksi otomatis saat start TIDAK pernah membuka browser: tanpa token tersimpan server hanya berstatus "needs sign-in".
"""

from __future__ import annotations

import asyncio
import concurrent.futures
import json
import logging
import threading
import time
import webbrowser
from dataclasses import dataclass, field
from typing import Any, Callable, Optional
from urllib.parse import parse_qs, urlparse

import secret_store

logger = logging.getLogger(__name__)

FLOW_TIMEOUT_SECONDS = 300.0
CALLBACK_PATH = "/api/mcp/oauth/callback"
_LOOPBACK_HOSTS = frozenset({"127.0.0.1", "localhost", "::1"})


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

    @property
    def expired(self) -> bool:
        return time.monotonic() - self.started > FLOW_TIMEOUT_SECONDS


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
    parsed = urlparse(url)
    if parsed.username or parsed.password:
        return False
    return parsed.scheme == "https" or (parsed.scheme == "http" and (parsed.hostname or "") in _LOOPBACK_HOSTS)


def begin(server_id: str) -> Flow:
    """Mulai alur baru untuk server ini; menolak bila ada yang masih menunggu."""
    with _lock:
        current_flow = _flows.get(server_id)
        if current_flow is not None and not current_flow.expired and not current_flow.result.done():
            raise OAuthError("A sign-in for this server is already waiting. Finish it in the browser or wait for it to expire.")
        flow = Flow(server_id)
        _flows[server_id] = flow
        return flow


def current(server_id: str) -> Optional[Flow]:
    with _lock:
        return _flows.get(server_id)


def finish(server_id: str) -> None:
    with _lock:
        _flows.pop(server_id, None)


def deliver(code: Optional[str], state: Optional[str], error: Optional[str] = None) -> Optional[str]:
    """Terima hasil callback dari browser. Mengembalikan id server bila cocok dengan alur yang menunggu, selain itu None (ditolak)."""
    if not state:
        return None
    with _lock:
        for server_id, flow in _flows.items():
            if flow.state == state and not flow.expired and not flow.result.done():
                if error or not code:
                    flow.result.set_exception(OAuthError("The server denied the sign-in."))
                else:
                    flow.result.set_result({"code": code, "state": state})
                return server_id
    return None


async def redirect_handler(flow: Flow, url: str) -> None:
    """Dipanggil SDK dengan alamat otorisasi: simpan `state`, lalu buka di browser sistem."""
    if not safe_authorization_url(url):
        raise OAuthError("The server returned an unsafe sign-in address.")
    query = parse_qs(urlparse(url).query)
    flow.state = (query.get("state") or [None])[0]
    flow.authorization_url = url
    await asyncio.to_thread(_open_url, url)


async def callback_handler(flow: Flow):  # noqa: ANN201
    """Tunggu callback dari browser (paling lama FLOW_TIMEOUT_SECONDS)."""
    from mcp.client.auth import AuthorizationCodeResult

    try:
        data = await asyncio.wait_for(asyncio.wrap_future(flow.result), FLOW_TIMEOUT_SECONDS)
    except TimeoutError:
        raise OAuthError("The sign-in timed out. Try again.") from None
    return AuthorizationCodeResult(code=data["code"] or "", state=data["state"])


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
