"""Grant Google sempit untuk kanal Email (19.8, ADR-19.6a): OAuth 2.0 untuk aplikasi desktop dengan PKCE dan alamat balik loopback.

* Klien OAuth milik pemilik (jenis Desktop app): ``gmail_oauth_client_id`` dan ``gmail_oauth_client_secret`` di ``secret_store``.
* Scope hanya ``gmail.modify`` (baca, beri label) dan ``gmail.send`` (balas). Tidak ada Drive, Kalender, atau kontak: itu grant lain milik workspace-mcp.
* Refresh token hanya di ``secret_store`` (``gmail_refresh_token``). Access token hanya di memori dan tidak pernah ditulis ke log atau audit.
* Pendengar loopback: ``127.0.0.1`` di port acak, hidup paling lama ``LOGIN_TIMEOUT_SECONDS``, menerima SATU panggilan balik dengan ``state`` yang cocok.
"""

from __future__ import annotations

import base64
import hashlib
import http.server
import logging
import secrets
import threading
import time
import urllib.parse
from typing import Any, Optional

import httpx

import secret_store

logging.getLogger("httpx").setLevel(logging.WARNING)  # URL token memuat kode otorisasi

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
REVOKE_URL = "https://oauth2.googleapis.com/revoke"
SCOPES = ("https://www.googleapis.com/auth/gmail.modify", "https://www.googleapis.com/auth/gmail.send")
CLIENT_ID_SECRET = "gmail_oauth_client_id"
CLIENT_SECRET_SECRET = "gmail_oauth_client_secret"
REFRESH_SECRET = "gmail_refresh_token"
LOGIN_TIMEOUT_SECONDS = 300
EXPIRY_MARGIN_SECONDS = 60
HTTP_TIMEOUT_SECONDS = 20


class GoogleOAuthError(Exception):
    """Galat yang aman ditampilkan ke pemilik (tanpa token atau kode)."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


_lock = threading.Lock()
_access: dict[str, Any] = {"token": "", "expires": 0.0}
_pending: dict[str, Any] = {}
_generation = [0]  # naik tiap pemutusan/pembatalan/mulai ulang: hasil penukaran dari generasi lama dibuang (21.6-11, H-31)
_last_error: dict[str, str] = {"code": "", "message": ""}


def configured() -> bool:
    return bool(secret_store.get(CLIENT_ID_SECRET) and secret_store.get(CLIENT_SECRET_SECRET))


def connected() -> bool:
    return bool(secret_store.get(REFRESH_SECRET))


def status() -> dict[str, Any]:
    return {"client_configured": configured(), "connected": connected(), "login_in_progress": bool(_pending), "error": dict(_last_error) if _last_error["code"] else None}


def _pkce() -> tuple[str, str]:
    verifier = secrets.token_urlsafe(64)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode("ascii")).digest()).rstrip(b"=").decode("ascii")
    return verifier, challenge


def _post_token(data: dict[str, str], transport: Optional[httpx.BaseTransport] = None) -> dict[str, Any]:
    try:
        with httpx.Client(timeout=HTTP_TIMEOUT_SECONDS, transport=transport) as client:
            response = client.post(TOKEN_URL, data=data)
        payload = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise GoogleOAuthError("network_error", f"Could not reach Google ({type(exc).__name__}).") from None
    if not isinstance(payload, dict):  # JSON valid tetapi bukan objek (21.6-11, H-32)
        raise GoogleOAuthError("bad_response", "Google sent an unexpected reply.")
    if response.status_code != 200 or "error" in payload:
        code = str(payload.get("error") or f"http_{response.status_code}")[:60]
        raise GoogleOAuthError(code, "Google refused the request. Connect the account again." if code == "invalid_grant" else f"Google refused the request ({code}).")
    return payload


def begin_login(*, open_listener: bool = True, transport: Optional[httpx.BaseTransport] = None) -> dict[str, Any]:
    """Mulai masuk: kembalikan ``auth_url`` untuk dibuka di browser pemilik. Panggilan balik loopback menukar kode dan menyimpan refresh token."""
    client_id, client_secret = secret_store.get(CLIENT_ID_SECRET), secret_store.get(CLIENT_SECRET_SECRET)
    if not client_id or not client_secret:
        raise GoogleOAuthError("client_missing", "Enter the Google OAuth client ID and secret first.")
    with _lock:
        _cancel_locked()
        verifier, challenge = _pkce()
        state = secrets.token_urlsafe(24)
        server: Optional[http.server.HTTPServer] = None
        port = 0
        if open_listener:
            handler = _make_handler(state)
            server = http.server.HTTPServer(("127.0.0.1", 0), handler)
            server.timeout = 1.0
            port = server.server_address[1]
        redirect = f"http://127.0.0.1:{port}/callback"
        _pending.update({"state": state, "verifier": verifier, "redirect": redirect, "server": server, "deadline": time.monotonic() + LOGIN_TIMEOUT_SECONDS, "transport": transport})
        if server is not None:
            threading.Thread(target=_serve, args=(server, state), name="gmail-oauth-loopback", daemon=True).start()
    query = urllib.parse.urlencode(
        {
            "client_id": client_id,
            "redirect_uri": redirect,
            "response_type": "code",
            "scope": " ".join(SCOPES),
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            "state": state,
            "access_type": "offline",
            "prompt": "consent",
        }
    )
    return {"auth_url": f"{AUTH_URL}?{query}", "expires_in": LOGIN_TIMEOUT_SECONDS, "state": state}


def _make_handler(expected_state: str) -> type[http.server.BaseHTTPRequestHandler]:
    class Handler(http.server.BaseHTTPRequestHandler):
        timeout = 5  # klien yang membuka koneksi lalu diam tidak boleh menahan satu-satunya thread pendengar (21.6-11, H-30)

        def log_message(self, *args: Any) -> None:  # tanpa log: URL memuat kode otorisasi
            return

        def do_GET(self) -> None:  # noqa: N802
            parsed = urllib.parse.urlparse(self.path)
            params = urllib.parse.parse_qs(parsed.query)
            if parsed.path != "/callback":
                self.send_response(404)
                self.end_headers()
                return
            ok = False
            try:
                ok = complete_login(params.get("state", [""])[0], params.get("code", [""])[0], params.get("error", [""])[0])
            except GoogleOAuthError as exc:
                _last_error.update({"code": exc.code, "message": str(exc)})
            except Exception as exc:  # noqa: BLE001 - galat tak terduga (mis. penyimpanan rahasia) tetap dijawab 400 dan tercatat (H-29)
                _last_error.update({"code": "internal_error", "message": f"Sign-in failed ({type(exc).__name__})."})
            body = ("<html><body><p>Gmail is connected. You can close this tab and return to Works.</p></body></html>" if ok else "<html><body><p>The sign-in did not finish. Return to Works and try again.</p></body></html>").encode("utf-8")
            self.send_response(200 if ok else 400)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

    return Handler


def _serve(server: http.server.HTTPServer, state: str) -> None:
    try:
        while _pending.get("state") == state and time.monotonic() < _pending.get("deadline", 0):
            server.handle_request()
    finally:
        server.server_close()
        with _lock:
            if _pending.get("state") == state:
                _pending.clear()


def complete_login(state: str, code: str, error: str = "") -> bool:
    """Tukar kode dengan token. ``state`` harus sama persis dan hanya berlaku sekali; selain itu ditolak."""
    with _lock:
        pending = dict(_pending)
        if not pending or not state or not secrets.compare_digest(str(pending.get("state", "")), state):
            raise GoogleOAuthError("state_mismatch", "The sign-in response did not match this request.")
        _pending.clear()
        generation = _generation[0]
    if error or not code:
        raise GoogleOAuthError("access_denied", "Google sign-in was cancelled or refused.")
    payload = _post_token(
        {
            "client_id": secret_store.get(CLIENT_ID_SECRET) or "",
            "client_secret": secret_store.get(CLIENT_SECRET_SECRET) or "",
            "code": code,
            "code_verifier": pending["verifier"],
            "grant_type": "authorization_code",
            "redirect_uri": pending["redirect"],
        },
        pending.get("transport"),
    )
    granted = set(str(payload.get("scope") or "").split())
    if not set(SCOPES) <= granted:
        raise GoogleOAuthError("scope_missing", "Google did not grant both Gmail permissions. Connect again and allow both.")
    refresh = payload.get("refresh_token")
    if not isinstance(refresh, str) or not refresh:
        raise GoogleOAuthError("no_refresh_token", "Google did not return a long-lived sign-in. Remove Works from your Google account permissions and connect again.")
    with _lock:
        if _generation[0] != generation:  # pemilik memutus/memulai ulang selama penukaran: jangan simpan apa pun (H-31)
            raise GoogleOAuthError("cancelled", "The sign-in was cancelled.")
        secret_store.put(REFRESH_SECRET, refresh)
    _remember_access(payload, generation)
    _last_error.update({"code": "", "message": ""})
    return True


def _remember_access(payload: dict[str, Any], generation: Optional[int] = None) -> None:
    token = payload.get("access_token")
    if isinstance(token, str) and token:
        with _lock:
            if generation is not None and _generation[0] != generation:
                return
            _access.update({"token": token, "expires": time.monotonic() + float(payload.get("expires_in") or 0) - EXPIRY_MARGIN_SECONDS})


def access_token(transport: Optional[httpx.BaseTransport] = None) -> str:
    """Access token yang masih berlaku (disegarkan dari refresh token). ``invalid_grant`` = refresh token mati: dihapus dan pemilik diminta masuk lagi."""
    with _lock:
        if _access["token"] and time.monotonic() < _access["expires"]:
            return str(_access["token"])
        generation = _generation[0]
    refresh = secret_store.get(REFRESH_SECRET)
    if not refresh:
        raise GoogleOAuthError("not_connected", "Gmail is not connected.")
    try:
        payload = _post_token(
            {"client_id": secret_store.get(CLIENT_ID_SECRET) or "", "client_secret": secret_store.get(CLIENT_SECRET_SECRET) or "", "refresh_token": refresh, "grant_type": "refresh_token"},
            transport,
        )
        token = payload.get("access_token")
        if not isinstance(token, str) or not token:
            raise GoogleOAuthError("bad_response", "Google sent an unexpected reply.")
        with _lock:
            if _generation[0] != generation:  # diputus saat penyegaran berjalan: token baru tidak boleh dihidupkan lagi (H-31)
                raise GoogleOAuthError("cancelled", "Gmail was disconnected.")
    except GoogleOAuthError as exc:
        _last_error.update({"code": exc.code, "message": str(exc)})
        if exc.code == "invalid_grant":
            secret_store.delete(REFRESH_SECRET)
            with _lock:
                _access.update({"token": "", "expires": 0.0})
        raise
    _remember_access(payload, generation)
    return token


def _cancel_locked() -> None:
    _pending.clear()
    _generation[0] += 1


def cancel_login() -> None:
    with _lock:
        _cancel_locked()


def disconnect(transport: Optional[httpx.BaseTransport] = None) -> bool:
    """Cabut di Google (sebisanya) dan hapus refresh token lokal."""
    refresh = secret_store.get(REFRESH_SECRET)
    had = bool(refresh)
    if refresh:
        try:
            with httpx.Client(timeout=HTTP_TIMEOUT_SECONDS, transport=transport) as client:
                client.post(REVOKE_URL, data={"token": refresh})
        except httpx.HTTPError:
            pass  # pencabutan di Google hanya upaya terbaik; token lokal tetap dihapus
        secret_store.delete(REFRESH_SECRET)
    with _lock:
        _access.update({"token": "", "expires": 0.0})
        _cancel_locked()
    _last_error.update({"code": "", "message": ""})
    return had
