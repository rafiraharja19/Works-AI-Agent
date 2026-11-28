"""Grant Google sempit untuk kanal Email (19.8, ADR-19.6a) dan Google Drive (25d.5a, ADR §10): OAuth 2.0 untuk aplikasi desktop dengan PKCE dan alamat balik loopback.

* Satu klien OAuth milik pemilik (jenis Desktop app) dipakai bersama: ``gmail_oauth_client_id`` dan ``gmail_oauth_client_secret`` di ``secret_store``.
* Grant Gmail terpisah: scope hanya ``gmail.modify`` dan ``gmail.send``, refresh token di ``gmail_refresh_token``, access token hanya di memori.
* Grant Drive terpisah: scope hanya ``drive.file``, refresh token di ``drive_refresh_token``, access token hanya di memori.
* Kunci Picker Drive: ``google_picker_api_key`` terenkripsi di ``secret_store``; App ID (nomor proyek non-rahasia) dan folder simpan di ``app_settings``.
* Pendengar loopback: ``127.0.0.1`` di port acak, hidup paling lama ``LOGIN_TIMEOUT_SECONDS``, menerima SATU panggilan balik dengan ``state`` yang cocok.
"""

from __future__ import annotations

import base64
import hashlib
import http.server
import json
import logging
import re
import secrets
import threading
import time
import urllib.parse
from typing import Any, Optional

import httpx

import secret_store
from store import db

logging.getLogger("httpx").setLevel(logging.WARNING)  # URL token memuat kode otorisasi

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
REVOKE_URL = "https://oauth2.googleapis.com/revoke"
SCOPES = ("https://www.googleapis.com/auth/gmail.modify", "https://www.googleapis.com/auth/gmail.send")
DRIVE_SCOPES = ("https://www.googleapis.com/auth/drive.file",)
CLIENT_ID_SECRET = "gmail_oauth_client_id"
CLIENT_SECRET_SECRET = "gmail_oauth_client_secret"
REFRESH_SECRET = "gmail_refresh_token"
DRIVE_REFRESH_SECRET = "drive_refresh_token"
PICKER_API_KEY_SECRET = "google_picker_api_key"
DRIVE_APP_ID_SETTING = "google_drive.app_id"
DRIVE_SAVE_FOLDER_SETTING = "google_drive.save_folder"
DRIVE_ACCOUNT_EMAIL_SETTING = "google_drive.account_email"
PICKER_API_KEY_RE = re.compile(r"^AIza[0-9A-Za-z_-]{35}\Z")
APP_ID_RE = re.compile(r"^\d{5,20}\Z")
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


# --- Klien bersama + grant Google Drive terpisah (25d.5a, ADR §10) ---------------------------------------------------------

_drive_lock = threading.Lock()
_drive_access: dict[str, Any] = {"token": "", "expires": 0.0}
_drive_pending: dict[str, Any] = {}
_drive_generation = [0]
_drive_last_error: dict[str, str] = {"code": "", "message": ""}


def _get_app_setting(key: str) -> Optional[str]:
    row = db.row("SELECT value FROM app_settings WHERE key = ?", (key,))
    if row is None or not isinstance(row["value"], str):
        return None
    try:
        parsed = json.loads(row["value"])
    except ValueError:
        return None
    return parsed if isinstance(parsed, str) else None


def _get_app_json(key: str) -> Any:
    row = db.row("SELECT value FROM app_settings WHERE key = ?", (key,))
    if row is None or not isinstance(row["value"], str):
        return None
    try:
        return json.loads(row["value"])
    except ValueError:
        return None


def _put_app_setting(key: str, value: Any) -> None:
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) "
        "ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (key, json.dumps(value), db.now_iso()),
    )


def _delete_app_setting(key: str) -> None:
    db.execute("DELETE FROM app_settings WHERE key = ?", (key,))


def client_id_hint() -> Optional[str]:
    """Petunjuk tersamar untuk Client ID tersimpan (mis. ``1234…apps.googleusercontent.com``); tidak pernah mengembalikan nilai penuh."""
    raw = secret_store.get(CLIENT_ID_SECRET)
    if not raw:
        return None
    suffix = ".apps.googleusercontent.com"
    if raw.endswith(suffix) and len(raw) > len(suffix) + 4:
        return f"{raw[:4]}\u2026apps.googleusercontent.com"
    if len(raw) >= 10:
        return f"{raw[:4]}\u2026{raw[-4:]}"
    return "Saved"


def save_client(client_id: str, client_secret: str) -> None:
    """Simpan klien OAuth Desktop app bersama secara atomik dan terenkripsi di ``secret_store``."""
    cid = client_id.strip()
    csec = client_secret.strip()
    if len(cid) < 10 or len(csec) < 6:
        raise GoogleOAuthError("invalid_client", "Enter a valid Google OAuth client ID and secret.")
    with secret_store.atomic():
        secret_store.put(CLIENT_ID_SECRET, cid)
        secret_store.put(CLIENT_SECRET_SECRET, csec)


def remove_client(transport: Optional[httpx.BaseTransport] = None) -> None:
    """Putuskan Gmail dan Google Drive lalu hapus klien OAuth bersama."""
    disconnect(transport)
    drive_disconnect(transport)
    for name in (CLIENT_ID_SECRET, CLIENT_SECRET_SECRET):
        secret_store.delete(name)


def picker_key_configured() -> bool:
    return bool(secret_store.get(PICKER_API_KEY_SECRET))


def picker_key_hint() -> Optional[str]:
    """Petunjuk tersamar untuk Picker API key (``AIza…k3Qw``); tidak pernah mengembalikan nilai penuh."""
    raw = secret_store.get(PICKER_API_KEY_SECRET)
    if not raw:
        return None
    if raw.startswith("AIza") and len(raw) >= 12:
        return f"AIza\u2026{raw[-4:]}"
    if len(raw) >= 12:
        return f"\u2026{raw[-4:]}"
    return "Saved"


def get_drive_app_id() -> Optional[str]:
    value = _get_app_setting(DRIVE_APP_ID_SETTING)
    return value if value and APP_ID_RE.match(value) else None


def get_drive_save_folder() -> Optional[dict[str, str]]:
    raw = _get_app_json(DRIVE_SAVE_FOLDER_SETTING)
    if isinstance(raw, dict):
        name = str(raw.get("name") or "").strip()
        if name:
            return {"id": str(raw.get("id") or "").strip(), "name": name}
    return None


def get_drive_account_email() -> Optional[str]:
    value = _get_app_setting(DRIVE_ACCOUNT_EMAIL_SETTING)
    return value.strip() if value and value.strip() else None


def drive_configured() -> bool:
    return configured() and picker_key_configured() and bool(get_drive_app_id())


def drive_connected() -> bool:
    return bool(secret_store.get(DRIVE_REFRESH_SECRET))


def save_drive_config(*, picker_api_key: Optional[str] = None, app_id: Optional[str] = None) -> None:
    """Simpan Picker API key (terenkripsi di ``secret_store``) dan App ID (di ``app_settings``). Nilai kunci tidak pernah dipantulkan di galat."""
    if not configured():
        raise GoogleOAuthError("client_missing", "Save the Google sign-in client first.")
    clean_key: Optional[str] = None
    if picker_api_key is not None:
        clean_key = picker_api_key.strip()
        if not PICKER_API_KEY_RE.match(clean_key):
            raise GoogleOAuthError("picker_key_rejected", "Google rejected this key. Check that the Picker API is enabled for it.")
    clean_app_id: Optional[str] = None
    if app_id is not None:
        clean_app_id = app_id.strip()
        if not APP_ID_RE.match(clean_app_id):
            raise GoogleOAuthError("invalid_app_id", "App ID must be your numeric Google Cloud project number.")
    will_have_key = clean_key is not None or picker_key_configured()
    will_have_app_id = clean_app_id is not None or bool(get_drive_app_id())
    if not will_have_key or not will_have_app_id:
        raise GoogleOAuthError("drive_config_incomplete", "Enter both the Picker API key and App ID.")
    with secret_store.atomic():
        if clean_key is not None:
            secret_store.put(PICKER_API_KEY_SECRET, clean_key)
        if clean_app_id is not None:
            _put_app_setting(DRIVE_APP_ID_SETTING, clean_app_id)


def set_drive_save_folder(folder: Optional[dict[str, str]]) -> Optional[dict[str, str]]:
    """Simpan atau hapus preferensi folder tujuan simpan Drive (metadata non-rahasia)."""
    if folder is None:
        _delete_app_setting(DRIVE_SAVE_FOLDER_SETTING)
        return None
    name = str(folder.get("name") or "").strip()
    folder_id = str(folder.get("id") or "").strip()
    if not name:
        _delete_app_setting(DRIVE_SAVE_FOLDER_SETTING)
        return None
    if len(name) > 200 or len(folder_id) > 200:
        raise GoogleOAuthError("invalid_folder", "Folder name or ID is too long.")
    stored = {"id": folder_id, "name": name}
    _put_app_setting(DRIVE_SAVE_FOLDER_SETTING, stored)
    return stored


def remove_drive_config(transport: Optional[httpx.BaseTransport] = None) -> None:
    """Hapus kunci Picker, App ID, preferensi folder, dan putuskan Drive; klien OAuth dan Gmail tetap utuh."""
    drive_disconnect(transport)
    secret_store.delete(PICKER_API_KEY_SECRET)
    for key in (DRIVE_APP_ID_SETTING, DRIVE_SAVE_FOLDER_SETTING, DRIVE_ACCOUNT_EMAIL_SETTING):
        _delete_app_setting(key)


def picker_session_credentials() -> dict[str, str]:
    """Hanya untuk inisialisasi sesi Picker loopback backend (25d.5). Tidak diekspos oleh endpoint status 25d.5a."""
    api_key = secret_store.get(PICKER_API_KEY_SECRET)
    app_id = get_drive_app_id()
    if not api_key or not app_id:
        raise GoogleOAuthError("drive_not_configured", "Save the Google Drive Picker API key and App ID first.")
    return {"picker_api_key": api_key, "app_id": app_id}


def drive_begin_login(*, open_listener: bool = True, transport: Optional[httpx.BaseTransport] = None) -> dict[str, Any]:
    """Mulai masuk Google Drive (scope ``drive.file`` saja, terpisah dari Gmail)."""
    client_id, client_secret = secret_store.get(CLIENT_ID_SECRET), secret_store.get(CLIENT_SECRET_SECRET)
    if not client_id or not client_secret:
        raise GoogleOAuthError("client_missing", "Save the Google sign-in client first.")
    with _drive_lock:
        _drive_cancel_locked()
        verifier, challenge = _pkce()
        state = secrets.token_urlsafe(24)
        server: Optional[http.server.HTTPServer] = None
        port = 0
        if open_listener:
            handler = _make_drive_handler(state)
            server = http.server.HTTPServer(("127.0.0.1", 0), handler)
            server.timeout = 1.0
            port = server.server_address[1]
        redirect = f"http://127.0.0.1:{port}/callback"
        _drive_pending.update({"state": state, "verifier": verifier, "redirect": redirect, "server": server, "deadline": time.monotonic() + LOGIN_TIMEOUT_SECONDS, "transport": transport})
        if server is not None:
            threading.Thread(target=_drive_serve, args=(server, state), name="drive-oauth-loopback", daemon=True).start()
    query = urllib.parse.urlencode(
        {
            "client_id": client_id,
            "redirect_uri": redirect,
            "response_type": "code",
            "scope": " ".join(DRIVE_SCOPES),
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            "state": state,
            "access_type": "offline",
            "prompt": "consent",
        }
    )
    return {"auth_url": f"{AUTH_URL}?{query}", "expires_in": LOGIN_TIMEOUT_SECONDS, "state": state}


def _make_drive_handler(expected_state: str) -> type[http.server.BaseHTTPRequestHandler]:
    class Handler(http.server.BaseHTTPRequestHandler):
        timeout = 5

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
                ok = drive_complete_login(params.get("state", [""])[0], params.get("code", [""])[0], params.get("error", [""])[0])
            except GoogleOAuthError as exc:
                _drive_last_error.update({"code": exc.code, "message": str(exc)})
            except Exception as exc:  # noqa: BLE001
                _drive_last_error.update({"code": "internal_error", "message": f"Sign-in failed ({type(exc).__name__})."})
            body = ("<html><body><p>Google Drive is connected. You can close this tab and return to Works.</p></body></html>" if ok else "<html><body><p>The sign-in did not finish. Return to Works and try again.</p></body></html>").encode("utf-8")
            self.send_response(200 if ok else 400)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

    return Handler


def _drive_serve(server: http.server.HTTPServer, state: str) -> None:
    try:
        while _drive_pending.get("state") == state and time.monotonic() < _drive_pending.get("deadline", 0):
            server.handle_request()
    finally:
        server.server_close()
        with _drive_lock:
            if _drive_pending.get("state") == state:
                _drive_pending.clear()


def drive_complete_login(state: str, code: str, error: str = "") -> bool:
    """Tukar kode otorisasi Drive dengan refresh token ``drive.file`` terpisah dari Gmail."""
    with _drive_lock:
        pending = dict(_drive_pending)
        if not pending or not state or not secrets.compare_digest(str(pending.get("state", "")), state):
            raise GoogleOAuthError("state_mismatch", "The sign-in response did not match this request.")
        _drive_pending.clear()
        generation = _drive_generation[0]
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
    if not set(DRIVE_SCOPES) <= granted:
        raise GoogleOAuthError("scope_missing", "Google did not grant the Google Drive file permission. Connect again and allow access.")
    refresh = payload.get("refresh_token")
    if not isinstance(refresh, str) or not refresh:
        raise GoogleOAuthError("no_refresh_token", "Google did not return a long-lived sign-in. Remove Works from your Google account permissions and connect again.")
    with _drive_lock:
        if _drive_generation[0] != generation:
            raise GoogleOAuthError("cancelled", "The sign-in was cancelled.")
        secret_store.put(DRIVE_REFRESH_SECRET, refresh)
    _drive_remember_access(payload, generation)
    _drive_last_error.update({"code": "", "message": ""})
    return True


def _drive_remember_access(payload: dict[str, Any], generation: Optional[int] = None) -> None:
    token = payload.get("access_token")
    if isinstance(token, str) and token:
        with _drive_lock:
            if generation is not None and _drive_generation[0] != generation:
                return
            _drive_access.update({"token": token, "expires": time.monotonic() + float(payload.get("expires_in") or 0) - EXPIRY_MARGIN_SECONDS})


def drive_access_token(transport: Optional[httpx.BaseTransport] = None) -> str:
    """Access token Drive di memori (disegarkan dari ``drive_refresh_token``). Tidak pernah dicampur dengan token Gmail."""
    with _drive_lock:
        if _drive_access["token"] and time.monotonic() < _drive_access["expires"]:
            return str(_drive_access["token"])
        generation = _drive_generation[0]
    refresh = secret_store.get(DRIVE_REFRESH_SECRET)
    if not refresh:
        raise GoogleOAuthError("not_connected", "Google Drive is not connected.")
    try:
        payload = _post_token(
            {"client_id": secret_store.get(CLIENT_ID_SECRET) or "", "client_secret": secret_store.get(CLIENT_SECRET_SECRET) or "", "refresh_token": refresh, "grant_type": "refresh_token"},
            transport,
        )
        token = payload.get("access_token")
        if not isinstance(token, str) or not token:
            raise GoogleOAuthError("bad_response", "Google sent an unexpected reply.")
        with _drive_lock:
            if _drive_generation[0] != generation:
                raise GoogleOAuthError("cancelled", "Google Drive was disconnected.")
    except GoogleOAuthError as exc:
        _drive_last_error.update({"code": exc.code, "message": str(exc)})
        if exc.code == "invalid_grant":
            secret_store.delete(DRIVE_REFRESH_SECRET)
            with _drive_lock:
                _drive_access.update({"token": "", "expires": 0.0})
        raise
    _drive_remember_access(payload, generation)
    return token


def drive_forget_access() -> None:
    """Buang access token Drive di memori (mis. Google menjawab 401); refresh token tetap, token baru diminta pada panggilan berikutnya."""
    with _drive_lock:
        _drive_access.update({"token": "", "expires": 0.0})


def _drive_cancel_locked() -> None:
    _drive_pending.clear()
    _drive_generation[0] += 1


def drive_cancel_login() -> None:
    with _drive_lock:
        _drive_cancel_locked()


def drive_disconnect(transport: Optional[httpx.BaseTransport] = None) -> bool:
    """Cabut grant Drive di Google (sebisanya) dan hapus refresh token Drive lokal tanpa menyentuh Gmail."""
    refresh = secret_store.get(DRIVE_REFRESH_SECRET)
    had = bool(refresh)
    if refresh:
        try:
            with httpx.Client(timeout=HTTP_TIMEOUT_SECONDS, transport=transport) as client:
                client.post(REVOKE_URL, data={"token": refresh})
        except httpx.HTTPError:
            pass
        secret_store.delete(DRIVE_REFRESH_SECRET)
    _delete_app_setting(DRIVE_ACCOUNT_EMAIL_SETTING)
    with _drive_lock:
        _drive_access.update({"token": "", "expires": 0.0})
        _drive_cancel_locked()
    _drive_last_error.update({"code": "", "message": ""})
    return had


def google_status(*, gmail_address: str = "") -> dict[str, Any]:
    """Status gabungan untuk Settings › Models & keys › Google. Tidak pernah memuat rahasia atau token."""
    gmail = status()
    gmail_used = gmail["connected"] or bool(gmail_address)
    drive_conn = drive_connected()
    used_by: list[str] = []
    if gmail_used:
        used_by.append("Gmail")
    if drive_conn:
        used_by.append("Google Drive")
    return {
        "oauth_client": {
            "configured": configured(),
            "hint": client_id_hint(),
            "used_by": used_by,
        },
        "gmail": {
            **gmail,
            "address": gmail_address,
        },
        "drive": {
            "configured": drive_configured(),
            "picker_key_configured": picker_key_configured(),
            "picker_key_hint": picker_key_hint(),
            "app_id": get_drive_app_id(),
            "connected": drive_conn,
            "login_in_progress": bool(_drive_pending),
            "account_email": get_drive_account_email(),
            "save_folder": get_drive_save_folder(),
            "error": dict(_drive_last_error) if _drive_last_error["code"] else None,
        },
    }
