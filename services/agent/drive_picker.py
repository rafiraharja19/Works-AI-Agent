"""Picker Google Drive di browser sistem lewat halaman loopback sekali pakai (25d.5, ADR §10 D-1, b1).

Alur: renderer meminta sesi -> backend membuka pendengar ``127.0.0.1:<port acak>`` -> renderer membuka ``url`` di browser sistem ->
halaman mengambil ``{access_token, picker_api_key, app_id}`` lewat ``POST /session`` (sekali pakai, header ``X-Picker-Nonce``, bukan query)
-> Picker Google dibangun di halaman -> halaman mengirim balik hanya metadata pilihan ``{id, name, mimeType, sizeBytes}`` lewat ``POST /result``
-> backend menutup pendengar. Renderer membaca hasil dengan polling ``poll(session_id)``; token tidak pernah lewat URL atau respons API aplikasi.

Pagar: Host harus ``127.0.0.1:<port>``, Origin POST harus ``http://127.0.0.1:<port>``, nonce dibandingkan ``compare_digest``,
satu sesi aktif, hidup paling lama ``SESSION_TIMEOUT_SECONDS``.
"""

from __future__ import annotations

import http.server
import json
import os
import secrets
import threading
import time
import urllib.parse
from typing import Any, Optional

import google_drive
import google_oauth

SESSION_TIMEOUT_SECONDS = 300
FINISHED_KEEP_SECONDS = 120
MAX_REQUEST_BYTES = 64 * 1024
MAX_PICKED = 50
MODES = ("files", "folder")

_lock = threading.Lock()
_session: dict[str, Any] = {}
_finished: dict[str, dict[str, Any]] = {}


def _port() -> int:
    """Port acak; ``WORKS_PICKER_PORT`` memaksa satu port tetap bila pembatasan referrer kunci Picker menuntutnya."""
    raw = os.environ.get("WORKS_PICKER_PORT", "").strip()
    return int(raw) if raw.isdigit() and 1024 <= int(raw) <= 65535 else 0


def start(*, mode: str, accept: Optional[str] = None, multiple: bool = True, max_files: Optional[int] = None) -> dict[str, Any]:
    """Buka pendengar loopback dan kembalikan ``url`` untuk browser sistem."""
    if mode not in MODES:
        raise google_oauth.GoogleOAuthError("invalid_mode", "Picker mode must be files or folder.")
    if not google_oauth.drive_configured():
        raise google_oauth.GoogleOAuthError("drive_not_configured", "Save the Google Drive Picker API key and App ID first.")
    if not google_oauth.drive_connected():
        raise google_oauth.GoogleOAuthError("not_connected", "Connect Google Drive in Settings first.")
    sid, nonce = secrets.token_urlsafe(18), secrets.token_urlsafe(24)
    with _lock:
        _finish_locked("cancelled")
        try:
            server = http.server.ThreadingHTTPServer(("127.0.0.1", _port()), _Handler)
        except OSError:
            server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _Handler)  # port tetap terpakai: kembali ke acak
        server.daemon_threads = True
        server.sid = sid  # type: ignore[attr-defined]
        port = server.server_address[1]
        timer = threading.Timer(SESSION_TIMEOUT_SECONDS, _expire, args=(sid,))
        timer.daemon = True
        _session.update(
            {
                "sid": sid,
                "nonce": nonce,
                "mode": mode,
                "mime_types": google_drive.picker_mime_types(accept) if mode == "files" else [],
                "multiple": bool(multiple) and mode == "files",
                "max_files": max(1, min(max_files or MAX_PICKED, MAX_PICKED)) if mode == "files" else 1,
                "server": server,
                "timer": timer,
                "handed_off": False,
            }
        )
        threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.2}, name="drive-picker-loopback", daemon=True).start()
        timer.start()
    return {"session_id": sid, "url": f"http://127.0.0.1:{port}/picker?n={urllib.parse.quote(nonce)}", "expires_in": SESSION_TIMEOUT_SECONDS}


def poll(session_id: str) -> Optional[dict[str, Any]]:
    """Status sesi untuk renderer; ``None`` bila sesi tidak dikenal."""
    with _lock:
        now = time.monotonic()
        for key in [key for key, item in _finished.items() if item["expires"] < now]:
            del _finished[key]
        if _session.get("sid") == session_id:
            return {"status": "opened" if _session["handed_off"] else "pending", "files": [], "error": None}
        done = _finished.get(session_id)
        return None if done is None else {"status": done["status"], "files": done["files"], "error": done["error"]}


def cancel(session_id: str) -> None:
    with _lock:
        if _session.get("sid") == session_id:
            _finish_locked("cancelled")


def _expire(session_id: str) -> None:
    with _lock:
        if _session.get("sid") == session_id:
            _finish_locked("expired")


def _finish_locked(status: str, files: Optional[list[dict[str, Any]]] = None, error: Optional[dict[str, str]] = None) -> None:
    if not _session:
        return
    server = _session["server"]
    _session["timer"].cancel()
    _finished[_session["sid"]] = {"status": status, "files": files or [], "error": error, "expires": time.monotonic() + FINISHED_KEEP_SECONDS}
    _session.clear()

    def stop() -> None:
        server.shutdown()
        server.server_close()

    threading.Thread(target=stop, daemon=True).start()


def _clean_docs(raw: Any, limit: int) -> list[dict[str, Any]]:
    files: list[dict[str, Any]] = []
    for item in raw if isinstance(raw, list) else []:
        if not isinstance(item, dict) or not google_drive.valid_id(str(item.get("id") or "")):
            continue
        size = item.get("sizeBytes")
        files.append(
            {
                "id": str(item["id"]),
                "name": str(item.get("name") or "")[:500],
                "mime_type": str(item.get("mimeType") or "")[:200],
                "size": size if isinstance(size, int) and not isinstance(size, bool) and size >= 0 else None,
            }
        )
        if len(files) >= limit:
            break
    return files


class _Handler(http.server.BaseHTTPRequestHandler):
    timeout = 5  # klien yang membuka koneksi lalu diam tidak menahan pendengar
    server_version = "WorksPicker"

    def log_message(self, *args: Any) -> None:  # tanpa log: URL halaman memuat nonce
        return

    def _reply(self, status: int, body: bytes, ctype: str, headers: Optional[dict[str, str]] = None) -> None:
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "strict-origin")  # kunci Picker dibatasi referrer: kirim origin, bukan nonce di query
        for name, value in (headers or {}).items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(body)

    def _json(self, status: int, payload: dict[str, Any]) -> None:
        self._reply(status, json.dumps(payload).encode("utf-8"), "application/json; charset=utf-8")

    def _own_host(self) -> bool:
        return self.headers.get("Host", "") == f"127.0.0.1:{self.server.server_address[1]}"  # tolak DNS rebinding

    def _nonce_ok(self, supplied: str) -> bool:
        with _lock:
            expected = str(_session.get("nonce", "")) if _session.get("sid") == getattr(self.server, "sid", None) else ""
        return bool(expected) and bool(supplied) and secrets.compare_digest(expected, supplied)

    def do_GET(self) -> None:  # noqa: N802
        parsed = urllib.parse.urlparse(self.path)
        if not self._own_host():
            return self._reply(421, b"", "text/plain")
        if parsed.path == "/picker.js":
            return self._reply(200, _PAGE_JS.encode("utf-8"), "application/javascript; charset=utf-8")
        if parsed.path != "/picker":
            return self._reply(404, b"", "text/plain")
        if not self._nonce_ok(urllib.parse.parse_qs(parsed.query).get("n", [""])[0]):
            return self._reply(403, b"<html><body><p>This Picker link is no longer valid. Return to Works and try again.</p></body></html>", "text/html; charset=utf-8")
        self._reply(200, _PAGE_HTML.encode("utf-8"), "text/html; charset=utf-8", {"Content-Security-Policy": _CSP})

    def do_POST(self) -> None:  # noqa: N802
        port = self.server.server_address[1]
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = -1
        if length < 0 or length > MAX_REQUEST_BYTES:
            return self._json(413, {"error": "too_large"})
        try:
            self._raw = self.rfile.read(length)  # body dibaca habis sebelum membalas, agar penolakan tidak memutus koneksi (RST)
        except OSError:
            return
        if not self._own_host() or self.headers.get("Origin") != f"http://127.0.0.1:{port}":
            return self._json(403, {"error": "bad_origin"})
        if not self.headers.get("Content-Type", "").lower().startswith("application/json"):
            return self._json(415, {"error": "bad_content_type"})
        if not self._nonce_ok(self.headers.get("X-Picker-Nonce", "")):
            return self._json(403, {"error": "bad_nonce"})
        path = urllib.parse.urlparse(self.path).path
        if path == "/session":
            return self._session_handoff()
        if path == "/result":
            return self._result()
        self._json(404, {"error": "not_found"})

    def _body(self) -> Optional[dict[str, Any]]:
        try:
            parsed = json.loads(self._raw or b"{}")
        except ValueError:
            return None
        return parsed if isinstance(parsed, dict) else None

    def _session_handoff(self) -> None:
        sid = getattr(self.server, "sid", None)
        with _lock:
            if _session.get("sid") != sid:
                return self._json(410, {"error": "gone"})
            if _session["handed_off"]:
                return self._json(410, {"error": "already_used"})  # token diserahkan sekali per sesi
            _session["handed_off"] = True
            snapshot = {key: _session[key] for key in ("mode", "mime_types", "multiple", "max_files")}
        try:
            token = google_drive.access_token()
            creds = google_oauth.picker_session_credentials()
        except (google_drive.DriveError, google_oauth.GoogleOAuthError) as exc:
            with _lock:
                if _session.get("sid") == sid:
                    _finish_locked("error", error={"code": getattr(exc, "code", "drive_auth"), "message": str(exc)})
            return self._json(502, {"error": getattr(exc, "code", "drive_auth")})
        self._json(200, {"access_token": token, "picker_api_key": creds["picker_api_key"], "app_id": creds["app_id"], **snapshot})

    def _result(self) -> None:
        body = self._body()
        if body is None:
            return self._json(400, {"error": "bad_body"})
        sid = getattr(self.server, "sid", None)
        action = body.get("action")
        with _lock:
            if _session.get("sid") != sid:
                return self._json(410, {"error": "gone"})
            if action == "picked":
                files = _clean_docs(body.get("docs"), int(_session["max_files"]))
                _finish_locked("picked" if files else "cancelled", files)
            elif action == "error":
                _finish_locked("error", error={"code": "picker_error", "message": "Google Picker could not open. Check the Picker API key and App ID in Settings."})
            else:
                _finish_locked("cancelled")
        self._json(200, {"ok": True})


_CSP = (
    "default-src 'none'; base-uri 'none'; form-action 'none'; "
    "script-src 'self' https://apis.google.com https://docs.google.com https://*.gstatic.com; "
    "style-src 'unsafe-inline' https://*.gstatic.com https://docs.google.com https://apis.google.com; "
    "frame-src https://docs.google.com https://apis.google.com; img-src https: data:; font-src https://*.gstatic.com; "
    "connect-src 'self' https://docs.google.com https://apis.google.com https://*.googleapis.com"
)

_PAGE_HTML = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Works: Google Drive</title>
<style>:root{color-scheme:light dark;font:14px/1.5 system-ui,sans-serif}body{margin:24px}</style>
</head>
<body><p id="status">Opening Google Drive Picker…</p>
<script src="https://apis.google.com/js/api.js"></script>
<script src="/picker.js"></script>
</body></html>
"""

_PAGE_JS = """(function () {
  var nonce = new URLSearchParams(location.search).get('n') || '';
  var statusEl = document.getElementById('status');
  function say(text) { statusEl.textContent = text; }
  function post(path, body) {
    return fetch(path, { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json', 'X-Picker-Nonce': nonce }, body: JSON.stringify(body || {}) });
  }
  function finish(payload, message) {
    return post('/result', payload).then(function () { say(message); }, function () { say('Return to Works and try again.'); });
  }
  function build(cfg) {
    var g = google.picker, view;
    if (cfg.mode === 'folder') {
      view = new g.DocsView(g.ViewId.FOLDERS);
      view.setIncludeFolders(true);
      view.setSelectFolderEnabled(true);
      view.setMimeTypes('application/vnd.google-apps.folder');
    } else {
      view = new g.DocsView(g.ViewId.DOCS);
      view.setIncludeFolders(false);
      if (cfg.mime_types.length) view.setMimeTypes(cfg.mime_types.join(','));
    }
    var builder = new g.PickerBuilder().setOrigin(location.origin).setAppId(cfg.app_id).setOAuthToken(cfg.access_token).setDeveloperKey(cfg.picker_api_key).addView(view).setCallback(function (data) {
      var action = data[g.Response.ACTION];
      if (action === g.Action.CANCEL) return finish({ action: 'cancel' }, 'Cancelled. You can close this tab and return to Works.');
      if (action !== g.Action.PICKED) return;
      var docs = (data[g.Response.DOCUMENTS] || []).map(function (doc) {
        return { id: doc[g.Document.ID], name: doc[g.Document.NAME], mimeType: doc[g.Document.MIME_TYPE], sizeBytes: doc[g.Document.SIZE_BYTES] };
      });
      finish({ action: 'picked', docs: docs }, 'Done. Your selection has been sent to Works. You can close this tab and return to Works.');
    });
    if (cfg.multiple) builder.enableFeature(g.Feature.MULTISELECT_ENABLED);
    builder.build().setVisible(true);
    say('Choose in Google Drive. When finished, return to Works.');
  }
  post('/session').then(function (response) {
    if (!response.ok) throw new Error('session');
    return response.json();
  }).then(function (cfg) {
    if (typeof gapi === 'undefined' || !gapi.load) {
      return finish({ action: 'error' }, 'Google Picker could not load. Return to Works and try again.');
    }
    gapi.load('picker', { callback: function () { build(cfg); cfg = null; }, onerror: function () { finish({ action: 'error' }, 'Google Picker could not load. Return to Works and try again.'); } });
  }).catch(function () { say('This Picker link is no longer valid. Return to Works and try again.'); });
})();
"""
