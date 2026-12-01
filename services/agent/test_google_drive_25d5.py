"""Fase 25d.5: proxy Google Drive di backend, halaman Picker loopback, PKCE/state, refresh token terenkripsi, scope drive.file, log/API/DB tanpa token. Google ditiru dengan httpx.MockTransport."""

import base64
import hashlib
import http.client
import json
import os
import time
import unittest
import urllib.parse
from unittest import mock

import httpx
from fastapi.testclient import TestClient

_OFFLINE_ENV = {"GEMINI_API_KEY": "offline-dummy-key", "TAVILY_API_KEY": ""}

with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("google.genai.Client", return_value=mock.Mock(name="gemini_offline")),
):
    import drive_picker
    import google_drive
    import google_oauth
    import main
    import remote_access
    import secret_store
    from store import db
    from test_logging_privacy import capture_everything

FAKE_CLIENT_ID = "123456789012-testclient.apps.googleusercontent.com"
FAKE_CLIENT_SECRET = "GOCSPX-fake-client-secret-998877"
FAKE_PICKER_KEY = "AIzaSyFakePickerKey0123456789abcdefk3Qw"
FAKE_APP_ID = "123456789012"
FAKE_REFRESH = "1//drive-refresh-secret-token"
FAKE_ACCESS = "ya29.drive-access-secret-token"
SECRETS = (FAKE_CLIENT_SECRET, FAKE_PICKER_KEY, FAKE_REFRESH, FAKE_ACCESS)
DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file"
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


class DriveBase(unittest.TestCase):
    def setUp(self) -> None:
        db.reset(":memory:")
        self.addCleanup(db.close)
        previous = secret_store._backend
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, previous)
        self.addCleanup(self._reset)
        self._reset()
        env = mock.patch.dict(os.environ, {"WORKS_DISABLE_LOCAL_ACCESS": "1"})
        env.start()
        self.addCleanup(env.stop)
        self.client = TestClient(main.app, base_url="http://127.0.0.1")
        self.requests: list[httpx.Request] = []
        self.token_calls = 0
        self.drive = lambda request: httpx.Response(404, json={})

    @staticmethod
    def _reset() -> None:
        drive_picker.cancel(str(drive_picker._session.get("sid", "")))
        drive_picker._finished.clear()
        google_drive.TRANSPORT = None
        google_oauth.drive_cancel_login()
        google_oauth._drive_access.update({"token": "", "expires": 0.0})
        google_oauth._drive_last_error.update({"code": "", "message": ""})

    def configure(self, connected: bool = True) -> None:
        google_oauth.save_client(FAKE_CLIENT_ID, FAKE_CLIENT_SECRET)
        google_oauth.save_drive_config(picker_api_key=FAKE_PICKER_KEY, app_id=FAKE_APP_ID)
        if connected:
            secret_store.put(google_oauth.DRIVE_REFRESH_SECRET, FAKE_REFRESH)
        google_drive.TRANSPORT = httpx.MockTransport(self._route)

    def _route(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if request.url.host == "oauth2.googleapis.com":
            self.token_calls += 1
            return httpx.Response(200, json={"access_token": FAKE_ACCESS, "expires_in": 3600})
        return self.drive(request)

    def drive_requests(self) -> list[httpx.Request]:
        return [request for request in self.requests if request.url.host == "www.googleapis.com"]


class DriveLoginTests(DriveBase):
    def test_pkce_state_scope_and_encrypted_refresh_token(self) -> None:
        self.configure(connected=False)
        started = google_oauth.drive_begin_login(open_listener=False, transport=google_drive.TRANSPORT)
        query = urllib.parse.parse_qs(urllib.parse.urlparse(started["auth_url"]).query)
        self.assertEqual(query["scope"], [DRIVE_SCOPE])
        self.assertEqual(query["code_challenge_method"], ["S256"])
        verifier = google_oauth._drive_pending["verifier"]
        expected = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode("ascii")).digest()).rstrip(b"=").decode("ascii")
        self.assertEqual(query["code_challenge"], [expected])
        self.assertNotIn(FAKE_CLIENT_SECRET, started["auth_url"])
        with self.assertRaises(google_oauth.GoogleOAuthError) as wrong:
            google_oauth.drive_complete_login("not-the-state", "code")
        self.assertEqual(wrong.exception.code, "state_mismatch")
        self.assertTrue(google_oauth._drive_pending, "state salah tidak boleh menghabiskan sesi")

        exchange: dict[str, str] = {}

        def token(request: httpx.Request) -> httpx.Response:
            exchange.update(urllib.parse.parse_qsl(request.content.decode()))
            return httpx.Response(200, json={"access_token": FAKE_ACCESS, "expires_in": 3600, "refresh_token": FAKE_REFRESH, "scope": DRIVE_SCOPE})

        google_oauth._drive_pending["transport"] = httpx.MockTransport(token)
        self.assertTrue(google_oauth.drive_complete_login(started["state"], "auth-code"))
        self.assertEqual(exchange["code_verifier"], verifier)
        self.assertEqual(exchange["grant_type"], "authorization_code")
        row = db.rows("SELECT ciphertext FROM secrets WHERE name = ?", (google_oauth.DRIVE_REFRESH_SECRET,))[0]
        self.assertNotIn(FAKE_REFRESH, row["ciphertext"])
        self.assertEqual(secret_store.get(google_oauth.DRIVE_REFRESH_SECRET), FAKE_REFRESH)
        self.assertNotIn(FAKE_REFRESH, str(db.rows("SELECT * FROM app_settings")))
        with self.assertRaises(google_oauth.GoogleOAuthError):
            google_oauth.drive_complete_login(started["state"], "auth-code")  # state hanya berlaku sekali

    def test_scope_other_than_drive_file_is_not_saved(self) -> None:
        self.configure(connected=False)
        gmail_payload = {"access_token": FAKE_ACCESS, "expires_in": 3600, "refresh_token": FAKE_REFRESH, "scope": "https://www.googleapis.com/auth/gmail.modify"}
        started = google_oauth.drive_begin_login(open_listener=False, transport=httpx.MockTransport(lambda request: httpx.Response(200, json=gmail_payload)))
        with self.assertRaises(google_oauth.GoogleOAuthError) as ctx:
            google_oauth.drive_complete_login(started["state"], "auth-code")
        self.assertEqual(ctx.exception.code, "scope_missing")
        self.assertFalse(google_oauth.drive_connected())
        self.assertEqual(google_oauth.DRIVE_SCOPES, (DRIVE_SCOPE,))


class DriveProxyTests(DriveBase):
    def test_meta_download_and_native_export(self) -> None:
        self.configure()

        def handler(request: httpx.Request) -> httpx.Response:
            self.assertEqual(request.headers["Authorization"], f"Bearer {FAKE_ACCESS}")
            path = request.url.path
            if path == "/drive/v3/files/plain1":
                if request.url.params.get("alt") == "media":
                    return httpx.Response(200, content=b"hello", headers={"Content-Type": "text/plain"})
                return httpx.Response(200, json={"id": "plain1", "name": "a.txt", "mimeType": "text/plain", "size": "5"})
            if path == "/drive/v3/files/doc1":
                return httpx.Response(200, json={"id": "doc1", "name": "Plan", "mimeType": "application/vnd.google-apps.document"})
            if path == "/drive/v3/files/doc1/export":
                self.assertEqual(request.url.params["mimeType"], DOCX)
                return httpx.Response(200, content=b"DOCXBYTES")
            if path == "/drive/v3/files/form1":
                return httpx.Response(200, json={"id": "form1", "name": "Form", "mimeType": "application/vnd.google-apps.form"})
            return httpx.Response(404, json={})

        self.drive = handler
        meta = google_drive.file_meta("plain1")
        self.assertEqual((meta["name"], meta["size"], meta["native"], meta["export"]), ("a.txt", 5, False, None))
        self.assertEqual(google_drive.file_content("plain1"), (b"hello", "text/plain"))
        native = google_drive.file_meta("doc1")
        self.assertEqual(native["export"], {"mime": DOCX, "ext": "docx"})
        self.assertEqual(google_drive.file_content("doc1"), (b"DOCXBYTES", DOCX))
        with self.assertRaises(google_drive.DriveError) as unsupported:
            google_drive.file_content("form1")
        self.assertEqual(unsupported.exception.code, "drive_unsupported")
        with self.assertRaises(google_drive.DriveError) as bad_id:
            google_drive.file_meta("../etc/passwd")
        self.assertEqual(bad_id.exception.status, 422)

    def test_size_limits_before_and_during_download(self) -> None:
        self.configure()
        self.drive = lambda request: httpx.Response(200, json={"id": "big1", "name": "big.bin", "mimeType": "application/octet-stream", "size": "11"}) if request.url.params.get("alt") != "media" else httpx.Response(200, content=b"x" * 11)
        with mock.patch.object(google_drive, "MAX_DOWNLOAD_BYTES", 10):
            with self.assertRaises(google_drive.DriveError) as before:
                google_drive.file_content("big1")
            self.assertEqual((before.exception.code, before.exception.status), ("drive_too_large", 413))
            self.assertFalse([r for r in self.drive_requests() if r.url.params.get("alt") == "media"], "ukuran dari metadata menolak sebelum unduh")
        # metadata bohong (tanpa size): batas tetap berlaku selama aliran
        self.drive = lambda request: httpx.Response(200, json={"id": "big1", "name": "big.bin", "mimeType": "application/octet-stream"}) if request.url.params.get("alt") != "media" else httpx.Response(200, content=b"x" * 11)
        with mock.patch.object(google_drive, "MAX_DOWNLOAD_BYTES", 10):
            with self.assertRaises(google_drive.DriveError) as during:
                google_drive.file_content("big1")
            self.assertEqual(during.exception.code, "drive_too_large")

    def test_expired_token_is_refreshed_once_then_reports_auth(self) -> None:
        self.configure()
        calls = {"n": 0}

        def flaky(request: httpx.Request) -> httpx.Response:
            calls["n"] += 1
            return httpx.Response(401, json={}) if calls["n"] == 1 else httpx.Response(200, json={"id": "f1", "name": "n", "mimeType": "text/plain"})

        self.drive = flaky
        self.assertEqual(google_drive.file_meta("f1")["name"], "n")
        self.assertEqual(self.token_calls, 2, "401 membuang token di memori lalu menyegarkan sekali")
        self.drive = lambda request: httpx.Response(401, json={})
        with self.assertRaises(google_drive.DriveError) as ctx:
            google_drive.file_meta("f1")
        self.assertEqual((ctx.exception.code, ctx.exception.status), ("drive_auth", 409))

    def test_denied_network_and_not_connected_errors(self) -> None:
        self.configure(connected=False)
        with self.assertRaises(google_drive.DriveError) as nc:
            google_drive.file_meta("f1")
        self.assertEqual((nc.exception.code, nc.exception.status), ("drive_not_connected", 409))
        secret_store.put(google_oauth.DRIVE_REFRESH_SECRET, FAKE_REFRESH)
        for status, code, http_status in ((403, "drive_denied", 403), (404, "drive_denied", 403), (429, "drive_network", 502), (503, "drive_network", 502), (400, "drive_unavailable", 502)):
            self.drive = lambda request, status=status: httpx.Response(status, json={})
            with self.assertRaises(google_drive.DriveError) as ctx:
                google_drive.file_meta("f1")
            self.assertEqual((ctx.exception.code, ctx.exception.status), (code, http_status), status)

        def boom(request: httpx.Request) -> httpx.Response:
            raise httpx.ConnectError("no route")

        self.drive = boom
        with self.assertRaises(google_drive.DriveError) as net:
            google_drive.file_meta("f1")
        self.assertEqual(net.exception.code, "drive_network")

    def test_invalid_refresh_token_deletes_it_and_asks_to_reconnect(self) -> None:
        self.configure()
        google_drive.TRANSPORT = httpx.MockTransport(lambda request: httpx.Response(400, json={"error": "invalid_grant"}))
        with self.assertRaises(google_drive.DriveError) as ctx:
            google_drive.file_meta("f1")
        self.assertEqual(ctx.exception.code, "drive_auth")
        self.assertFalse(google_oauth.drive_connected())

    def test_upload_multipart_resumable_and_location_host_check(self) -> None:
        self.configure()
        self.drive = lambda request: httpx.Response(200, json={"id": "up1", "name": "r.txt", "webViewLink": "https://drive.google.com/file/d/up1/view"})
        result = google_drive.upload_file(b"small", "r.txt", "text/plain", "folder1")
        self.assertEqual(result, {"id": "up1", "name": "r.txt", "web_view_link": "https://drive.google.com/file/d/up1/view"})
        sent = self.drive_requests()[-1]
        self.assertEqual(sent.url.params["uploadType"], "multipart")
        self.assertIn("multipart/related", sent.headers["Content-Type"])
        self.assertIn(b'"parents": ["folder1"]', sent.content)
        self.assertIn(b"small", sent.content)

        seen: list[tuple[str, str]] = []

        def resumable(request: httpx.Request) -> httpx.Response:
            seen.append((request.method, request.url.params.get("uploadType", "")))
            if request.method == "POST":
                return httpx.Response(200, headers={"Location": "https://www.googleapis.com/upload/drive/v3/files?upload_id=abc"})
            self.assertEqual(request.content, b"x" * 20)
            return httpx.Response(200, json={"id": "up2", "name": "big.bin"})

        self.drive = resumable
        with mock.patch.object(google_drive, "MULTIPART_MAX_BYTES", 10):
            self.assertEqual(google_drive.upload_file(b"x" * 20, "big.bin", "application/octet-stream")["id"], "up2")
            self.assertEqual(seen[0], ("POST", "resumable"))
            self.assertEqual(seen[1][0], "PUT")
            self.requests.clear()
            self.drive = lambda request: httpx.Response(200, headers={"Location": "https://evil.example/upload"})
            with self.assertRaises(google_drive.DriveError):
                google_drive.upload_file(b"x" * 20, "big.bin", "application/octet-stream")
            self.assertFalse([r for r in self.requests if r.url.host == "evil.example"], "token tidak boleh ikut ke host lain")
        with mock.patch.object(google_drive, "MAX_UPLOAD_BYTES", 4):
            with self.assertRaises(google_drive.DriveError) as big:
                google_drive.upload_file(b"12345", "x", "text/plain")
            self.assertEqual(big.exception.status, 413)
        for args in ((b"", "x"), (b"a", ""), (b"a", "x" * 256)):
            with self.assertRaises(google_drive.DriveError):
                google_drive.upload_file(*args)

    def test_list_and_create_folder(self) -> None:
        self.configure()

        def handler(request: httpx.Request) -> httpx.Response:
            if request.method == "POST":
                self.assertEqual(json.loads(request.content), {"name": "Reports", "mimeType": google_drive.FOLDER_MIME, "parents": ["root"]})
                return httpx.Response(200, json={"id": "fld9", "name": "Reports", "mimeType": google_drive.FOLDER_MIME})
            self.assertEqual(request.url.params["q"], "'fld1' in parents and trashed = false")
            return httpx.Response(200, json={"files": [{"id": "a", "name": "A", "mimeType": "text/plain", "size": "3"}, "junk"], "nextPageToken": "next"})

        self.drive = handler
        listed = google_drive.list_files(folder_id="fld1")
        self.assertEqual(listed["next_page_token"], "next")
        self.assertEqual([item["id"] for item in listed["files"]], ["a"])
        self.assertEqual(google_drive.create_folder("Reports", "root")["id"], "fld9")
        with self.assertRaises(google_drive.DriveError):
            google_drive.list_files(folder_id="x' or name contains 'secret")  # tidak boleh menyusup ke query Drive

    def test_picker_mime_types(self) -> None:
        self.assertEqual(google_drive.picker_mime_types(None), [])
        self.assertEqual(google_drive.picker_mime_types(".pdf,.docx"), [])
        mimes = google_drive.picker_mime_types("image/*,application/pdf,.png,bad mime")
        self.assertIn("image/png", mimes)
        self.assertIn("application/pdf", mimes)
        self.assertIn("application/vnd.google-apps.document", mimes)
        self.assertNotIn("bad mime", mimes)


class PickerLoopbackTests(DriveBase):
    def http(self, port: int, method: str, path: str, *, headers: dict | None = None, body: dict | None = None) -> tuple[int, dict, bytes]:
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        try:
            payload = json.dumps(body).encode() if body is not None else None
            conn.request(method, path, body=payload, headers=headers or {})
            response = conn.getresponse()
            return response.status, dict(response.getheaders()), response.read()
        finally:
            conn.close()

    @staticmethod
    def parse(url: str) -> tuple[int, str]:
        parsed = urllib.parse.urlparse(url)
        assert parsed.hostname == "127.0.0.1" and parsed.path == "/picker"
        return int(parsed.port), urllib.parse.parse_qs(parsed.query)["n"][0]

    def post_headers(self, port: int, nonce: str, **extra: str) -> dict:
        return {"Content-Type": "application/json", "Origin": f"http://127.0.0.1:{port}", "X-Picker-Nonce": nonce, **extra}

    def test_flow_hands_off_token_once_and_returns_only_metadata(self) -> None:
        self.configure()
        started = drive_picker.start(mode="files", accept="image/*", multiple=True, max_files=2)
        sid = started["session_id"]
        port, nonce = self.parse(started["url"])
        self.assertEqual(drive_picker.poll(sid)["status"], "pending")

        status, headers, page = self.http(port, "GET", f"/picker?n={nonce}")
        self.assertEqual(status, 200)
        csp = headers["Content-Security-Policy"]
        self.assertIn("script-src 'self' https://apis.google.com https://docs.google.com https://*.gstatic.com", csp)
        self.assertNotIn("*.google.com", csp)
        self.assertEqual(headers["Referrer-Policy"], "strict-origin")
        status, _, script = self.http(port, "GET", "/picker.js")
        self.assertEqual(status, 200)
        self.assertIn(b".setOrigin(location.origin)", script)
        self.assertIn(b"typeof gapi === 'undefined'", script)
        for blob in (page, script):
            self.assertNotIn(nonce.encode(), blob)
            for secret in SECRETS:
                self.assertNotIn(secret.encode(), blob)

        status, _, raw = self.http(port, "POST", "/session", headers=self.post_headers(port, nonce), body={})
        self.assertEqual(status, 200)
        creds = json.loads(raw)
        self.assertEqual((creds["access_token"], creds["picker_api_key"], creds["app_id"]), (FAKE_ACCESS, FAKE_PICKER_KEY, FAKE_APP_ID))
        self.assertEqual((creds["mode"], creds["multiple"], creds["max_files"]), ("files", True, 2))
        self.assertIn("image/png", creds["mime_types"])
        self.assertEqual(drive_picker.poll(sid)["status"], "opened")
        self.assertEqual(self.http(port, "POST", "/session", headers=self.post_headers(port, nonce), body={})[0], 410, "token hanya diserahkan sekali")

        docs = [
            {"id": "f1", "name": "a.png", "mimeType": "image/png", "sizeBytes": 12},
            {"id": "bad id!", "name": "evil", "mimeType": "x/y"},
            {"id": "f2", "name": "b.png", "mimeType": "image/png", "sizeBytes": "huge", "access_token": FAKE_ACCESS},
            {"id": "f3", "name": "c.png", "mimeType": "image/png"},
        ]
        status, _, _ = self.http(port, "POST", "/result", headers=self.post_headers(port, nonce), body={"action": "picked", "docs": docs})
        self.assertEqual(status, 200)
        result = drive_picker.poll(sid)
        self.assertEqual(result["status"], "picked")
        self.assertEqual(result["files"], [{"id": "f1", "name": "a.png", "mime_type": "image/png", "size": 12}, {"id": "f2", "name": "b.png", "mime_type": "image/png", "size": None}])
        self.assertNotIn(FAKE_ACCESS, json.dumps(result))
        for _ in range(40):  # pendengar ditutup setelah hasil diterima
            try:
                self.http(port, "GET", "/picker.js")
            except OSError:
                break
            time.sleep(0.05)
        else:
            self.fail("pendengar loopback masih terbuka")

    def test_rejects_wrong_nonce_host_origin_content_type_and_stale_session(self) -> None:
        self.configure()
        started = drive_picker.start(mode="folder")
        port, nonce = self.parse(started["url"])
        self.assertEqual(self.http(port, "GET", "/picker?n=wrong")[0], 403)
        self.assertEqual(self.http(port, "GET", f"/picker?n={nonce}", headers={"Host": "evil.example"})[0], 421)
        self.assertEqual(self.http(port, "GET", "/nope")[0], 404)
        base = self.post_headers(port, nonce)
        self.assertEqual(self.http(port, "POST", "/session", headers={**base, "X-Picker-Nonce": "wrong"}, body={})[0], 403)
        self.assertEqual(self.http(port, "POST", "/session", headers={**base, "Origin": "http://evil.example"}, body={})[0], 403)
        self.assertEqual(self.http(port, "POST", "/session", headers={**base, "Origin": f"http://127.0.0.1:{port + 1}"}, body={})[0], 403)
        no_origin = {k: v for k, v in base.items() if k != "Origin"}
        self.assertEqual(self.http(port, "POST", "/session", headers=no_origin, body={})[0], 403)
        self.assertEqual(self.http(port, "POST", "/session", headers={**base, "Host": "evil.example"}, body={})[0], 403)
        self.assertEqual(self.http(port, "POST", "/session", headers={**base, "Content-Type": "text/plain"}, body={})[0], 415)
        self.assertFalse(self.drive_requests(), "permintaan ditolak tidak boleh menyentuh token atau Google")
        self.assertEqual(drive_picker.poll(started["session_id"])["status"], "pending")
        self.assertEqual(self.http(port, "POST", "/result", headers=base, body={"action": "cancel"})[0], 200)
        self.assertEqual(drive_picker.poll(started["session_id"])["status"], "cancelled")
        self.assertEqual(drive_picker.poll("unknown"), None)

    def test_folder_mode_single_pick_and_cancel(self) -> None:
        self.configure()
        started = drive_picker.start(mode="folder", multiple=True, max_files=9)
        port, nonce = self.parse(started["url"])
        creds = json.loads(self.http(port, "POST", "/session", headers=self.post_headers(port, nonce), body={})[2])
        self.assertEqual((creds["mode"], creds["multiple"], creds["max_files"], creds["mime_types"]), ("folder", False, 1, []))
        docs = [{"id": "d1", "name": "Reports", "mimeType": google_drive.FOLDER_MIME}, {"id": "d2", "name": "Other", "mimeType": google_drive.FOLDER_MIME}]
        self.http(port, "POST", "/result", headers=self.post_headers(port, nonce), body={"action": "picked", "docs": docs})
        self.assertEqual([item["id"] for item in drive_picker.poll(started["session_id"])["files"]], ["d1"])

    def test_picker_error_and_session_refresh_failure(self) -> None:
        self.configure()
        started = drive_picker.start(mode="files")
        port, nonce = self.parse(started["url"])
        self.http(port, "POST", "/session", headers=self.post_headers(port, nonce), body={})
        self.http(port, "POST", "/result", headers=self.post_headers(port, nonce), body={"action": "error", "message": f"leak {FAKE_PICKER_KEY}"})
        result = drive_picker.poll(started["session_id"])
        self.assertEqual((result["status"], result["error"]["code"]), ("error", "picker_error"))
        self.assertNotIn(FAKE_PICKER_KEY, json.dumps(result))

        google_oauth._drive_access.update({"token": "", "expires": 0.0})
        google_drive.TRANSPORT = httpx.MockTransport(lambda request: httpx.Response(400, json={"error": "invalid_grant"}))
        again = drive_picker.start(mode="files")
        port, nonce = self.parse(again["url"])
        status, _, _ = self.http(port, "POST", "/session", headers=self.post_headers(port, nonce), body={})
        self.assertEqual(status, 502)
        self.assertEqual(drive_picker.poll(again["session_id"])["status"], "error")

    def test_expiry_and_single_active_session(self) -> None:
        self.configure()
        with mock.patch.object(drive_picker, "SESSION_TIMEOUT_SECONDS", 0.2):
            short = drive_picker.start(mode="files")
        time.sleep(0.6)
        self.assertEqual(drive_picker.poll(short["session_id"])["status"], "expired")
        first = drive_picker.start(mode="files")
        port, _ = self.parse(first["url"])
        second = drive_picker.start(mode="files")
        self.assertEqual(drive_picker.poll(first["session_id"])["status"], "cancelled")
        self.assertEqual(drive_picker.poll(second["session_id"])["status"], "pending")
        for _ in range(40):
            try:
                self.http(port, "GET", "/picker.js")
            except OSError:
                break
            time.sleep(0.05)
        else:
            self.fail("pendengar sesi lama masih terbuka")
        drive_picker.cancel(second["session_id"])
        self.assertEqual(drive_picker.poll(second["session_id"])["status"], "cancelled")

    def test_start_requires_config_and_connection(self) -> None:
        with self.assertRaises(google_oauth.GoogleOAuthError) as unconfigured:
            drive_picker.start(mode="files")
        self.assertEqual(unconfigured.exception.code, "drive_not_configured")
        self.configure(connected=False)
        with self.assertRaises(google_oauth.GoogleOAuthError) as disconnected:
            drive_picker.start(mode="files")
        self.assertEqual(disconnected.exception.code, "not_connected")
        with self.assertRaises(google_oauth.GoogleOAuthError):
            drive_picker.start(mode="bogus")

    def test_fixed_port_from_environment_falls_back_to_random_when_busy(self) -> None:
        self.configure()
        first = drive_picker.start(mode="files")
        busy_port, _ = self.parse(first["url"])
        with mock.patch.dict(os.environ, {"WORKS_PICKER_PORT": str(busy_port)}):
            second = drive_picker.start(mode="files")  # sesi pertama dibatalkan dulu; port bebas lagi atau acak, keduanya sah
        self.assertEqual(drive_picker.poll(second["session_id"])["status"], "pending")


class DriveApiTests(DriveBase):
    def test_endpoints_proxy_without_exposing_token(self) -> None:
        self.assertEqual(self.client.post("/api/google/drive/picker", json={"mode": "files"}).json()["detail"]["code"], "drive_not_configured")
        self.configure()

        def handler(request: httpx.Request) -> httpx.Response:
            path = request.url.path
            if request.method == "POST" and path == "/upload/drive/v3/files":
                return httpx.Response(200, json={"id": "up1", "name": "r.txt", "webViewLink": "https://drive.google.com/x"})
            if request.method == "POST":
                return httpx.Response(200, json={"id": "fld1", "name": "Reports", "mimeType": google_drive.FOLDER_MIME})
            if path == "/drive/v3/files":
                return httpx.Response(200, json={"files": [{"id": "a", "name": "A", "mimeType": "text/plain"}]})
            if path.endswith("/export"):
                return httpx.Response(200, content=b"DOCXBYTES")
            if path == "/drive/v3/files/doc1":
                return httpx.Response(200, json={"id": "doc1", "name": "Plan", "mimeType": "application/vnd.google-apps.document"})
            return httpx.Response(403, json={})

        self.drive = handler
        with capture_everything() as logs:
            started = self.client.post("/api/google/drive/picker", json={"mode": "folder"})
            self.assertEqual(started.status_code, 200)
            self.assertTrue(started.json()["url"].startswith("http://127.0.0.1:"))
            sid = started.json()["session_id"]
            self.assertEqual(self.client.get(f"/api/google/drive/picker/{sid}").json()["status"], "pending")
            self.assertEqual(self.client.delete(f"/api/google/drive/picker/{sid}").status_code, 200)
            self.assertEqual(self.client.get(f"/api/google/drive/picker/{sid}").json()["status"], "cancelled")
            self.assertEqual(self.client.get("/api/google/drive/picker/nope").status_code, 404)
            self.assertEqual(self.client.post("/api/google/drive/picker", json={"mode": "bogus"}).status_code, 422)

            self.assertEqual(self.client.get("/api/google/drive/files").json()["files"][0]["id"], "a")
            meta = self.client.get("/api/google/drive/files/doc1")
            self.assertEqual(meta.json()["export"], {"mime": DOCX, "ext": "docx"})
            content = self.client.get("/api/google/drive/files/doc1/content")
            self.assertEqual((content.status_code, content.content, content.headers["content-type"]), (200, b"DOCXBYTES", DOCX))
            self.assertEqual(content.headers["cache-control"], "no-store")
            denied = self.client.get("/api/google/drive/files/other1")
            self.assertEqual((denied.status_code, denied.json()["detail"]["code"]), (403, "drive_denied"))

            up = self.client.post("/api/google/drive/files", params={"name": "r.txt", "folder_id": "fld1"}, content=b"data", headers={"Content-Type": "text/plain"})
            self.assertEqual((up.status_code, up.json()["id"]), (200, "up1"))
            self.assertEqual(self.client.post("/api/google/drive/files", params={"name": "r.txt"}, content=b"").status_code, 422)
            self.assertEqual(self.client.post("/api/google/drive/folders", json={"name": "Reports"}).json()["id"], "fld1")
            self.assertEqual(self.client.get("/api/google/drive/files/bad.id").status_code, 422)
            captured_logs = logs()
        self.assertNotIn(FAKE_ACCESS, content.text + meta.text + up.text + started.text)
        for secret in SECRETS:
            self.assertNotIn(secret, captured_logs)
        status = self.client.get("/api/google")
        for secret in SECRETS:
            self.assertNotIn(secret, status.text)
        dump = str(db.rows("SELECT * FROM audit_log")) + str(db.rows("SELECT * FROM app_settings"))
        for secret in SECRETS:
            self.assertNotIn(secret, dump)
        self.assertNotIn(FAKE_ACCESS, str(db.rows("SELECT ciphertext FROM secrets")), "access token tidak pernah disimpan")

    def test_drive_routes_are_desktop_only(self) -> None:
        for method, path in (
            ("POST", "/api/google/drive/picker"),
            ("GET", "/api/google/drive/picker/abc"),
            ("DELETE", "/api/google/drive/picker/abc"),
            ("GET", "/api/google/drive/files"),
            ("GET", "/api/google/drive/files/abc"),
            ("GET", "/api/google/drive/files/abc/content"),
            ("POST", "/api/google/drive/files"),
            ("POST", "/api/google/drive/folders"),
        ):
            self.assertFalse(remote_access.is_allowed(method, path), f"{method} {path}")


if __name__ == "__main__":
    unittest.main()
