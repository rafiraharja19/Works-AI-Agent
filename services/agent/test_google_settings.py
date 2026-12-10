"""Fase 25d.5a: Settings › Models & keys › Google — klien OAuth bersama, konfigurasi Drive terenkripsi, isolasi scope/token, alias Email, dan privasi log/API."""

import os
import unittest

import offline_stubs
import urllib.parse
from unittest import mock

import httpx
from fastapi.testclient import TestClient

_OFFLINE_ENV = {
    "GEMINI_API_KEY": "offline-dummy-key",
    "TAVILY_API_KEY": "",
}

with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("google.genai.Client", return_value=mock.Mock(name="gemini_offline")),
):
    import google_oauth
    import main
    import remote_access
    import secret_patterns
    import secret_store
    from store import db
    from test_logging_privacy import capture_everything


FAKE_CLIENT_ID = "123456789012-testclient.apps.googleusercontent.com"
FAKE_CLIENT_SECRET = "GOCSPX-fake-client-secret-998877"
FAKE_PICKER_KEY = "AIzaSyFakePickerKey0123456789abcdefk3Qw"
FAKE_PICKER_KEY_2 = "AIzaSyFakePickerKey9876543210fedcbaz9Xy"
FAKE_APP_ID = "123456789012"
FAKE_GMAIL_REFRESH = "1//gmail-refresh-secret-token"
FAKE_DRIVE_REFRESH = "1//drive-refresh-secret-token"
FAKE_GMAIL_ACCESS = "ya29.gmail-access-secret-token"
FAKE_DRIVE_ACCESS = "ya29.drive-access-secret-token"


class GoogleSettingsTests(unittest.TestCase):
    def setUp(self) -> None:
        offline_stubs.block(self, "revoke")
        db.reset(":memory:")
        self.addCleanup(db.close)
        self._prev_backend = secret_store._backend
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, self._prev_backend)
        self.addCleanup(self._reset_oauth_state)
        self._reset_oauth_state()
        self._env_patch = mock.patch.dict(os.environ, {"WORKS_DISABLE_LOCAL_ACCESS": "1"})
        self._env_patch.start()
        self.addCleanup(self._env_patch.stop)
        self.client = TestClient(main.app, base_url="http://127.0.0.1")

    @staticmethod
    def _reset_oauth_state() -> None:
        google_oauth.cancel_login()
        google_oauth.drive_cancel_login()
        google_oauth._access.update({"token": "", "expires": 0.0})
        google_oauth._drive_access.update({"token": "", "expires": 0.0})
        google_oauth._last_error.update({"code": "", "message": ""})
        google_oauth._drive_last_error.update({"code": "", "message": ""})

    @staticmethod
    def _transport(payload: dict, status: int = 200) -> httpx.MockTransport:
        return httpx.MockTransport(lambda request: httpx.Response(status, json=payload))

    def test_shared_client_and_encrypted_drive_storage(self) -> None:
        empty = self.client.get("/api/google")
        self.assertEqual(empty.status_code, 200)
        self.assertFalse(empty.json()["oauth_client"]["configured"])
        self.assertFalse(empty.json()["drive"]["configured"])

        # Simpan klien bersama via /api/google/oauth-client
        saved = self.client.put(
            "/api/google/oauth-client",
            json={"client_id": FAKE_CLIENT_ID, "client_secret": FAKE_CLIENT_SECRET},
        )
        self.assertEqual(saved.status_code, 200)
        body = saved.json()
        self.assertTrue(body["oauth_client"]["configured"])
        self.assertEqual(body["oauth_client"]["hint"], "1234\u2026apps.googleusercontent.com")
        self.assertNotIn(FAKE_CLIENT_SECRET, saved.text)
        self.assertNotIn(FAKE_CLIENT_ID, saved.text)

        # Tersimpan terenkripsi di tabel secrets (bukan plaintext)
        rows = {row["name"]: row["ciphertext"] for row in db.rows("SELECT name, ciphertext FROM secrets")}
        self.assertNotIn(FAKE_CLIENT_SECRET, rows[google_oauth.CLIENT_SECRET_SECRET])
        self.assertEqual(secret_store.get(google_oauth.CLIENT_SECRET_SECRET), FAKE_CLIENT_SECRET)

        # Simpan kunci Picker & App ID
        drive = self.client.put(
            "/api/google/drive",
            json={"picker_api_key": FAKE_PICKER_KEY, "app_id": FAKE_APP_ID},
        )
        self.assertEqual(drive.status_code, 200)
        d = drive.json()["drive"]
        self.assertTrue(d["configured"])
        self.assertTrue(d["picker_key_configured"])
        self.assertEqual(d["picker_key_hint"], "AIza\u2026k3Qw")
        self.assertEqual(d["app_id"], FAKE_APP_ID)
        self.assertFalse(d["connected"])
        self.assertNotIn(FAKE_PICKER_KEY, drive.text)

        # Picker key terenkripsi di secrets, tidak ada di app_settings
        rows = {row["name"]: row["ciphertext"] for row in db.rows("SELECT name, ciphertext FROM secrets")}
        self.assertIn(google_oauth.PICKER_API_KEY_SECRET, rows)
        self.assertNotIn(FAKE_PICKER_KEY, rows[google_oauth.PICKER_API_KEY_SECRET])
        self.assertEqual(secret_store.get(google_oauth.PICKER_API_KEY_SECRET), FAKE_PICKER_KEY)
        app_rows = str(db.rows("SELECT * FROM app_settings"))
        self.assertIn(FAKE_APP_ID, app_rows)
        self.assertNotIn(FAKE_PICKER_KEY, app_rows)

        # Ganti Picker API key saja tanpa mengubah App ID
        replaced = self.client.put("/api/google/drive", json={"picker_api_key": FAKE_PICKER_KEY_2})
        self.assertEqual(replaced.status_code, 200)
        self.assertEqual(replaced.json()["drive"]["picker_key_hint"], "AIza\u2026z9Xy")
        self.assertEqual(replaced.json()["drive"]["app_id"], FAKE_APP_ID)
        self.assertEqual(secret_store.get(google_oauth.PICKER_API_KEY_SECRET), FAKE_PICKER_KEY_2)

        # Ganti App ID saja tanpa mengubah Picker API key
        updated_app = self.client.put("/api/google/drive", json={"app_id": "987654321098"})
        self.assertEqual(updated_app.status_code, 200)
        self.assertEqual(updated_app.json()["drive"]["app_id"], "987654321098")
        self.assertEqual(secret_store.get(google_oauth.PICKER_API_KEY_SECRET), FAKE_PICKER_KEY_2)

        # Ubah & reset folder tujuan simpan
        folder_res = self.client.put("/api/google/drive/folder", json={"id": "fld-1", "name": "Works \u203a Exports"})
        self.assertEqual(folder_res.status_code, 200)
        self.assertEqual(folder_res.json()["drive"]["save_folder"], {"id": "fld-1", "name": "Works \u203a Exports"})
        reset_folder = self.client.put("/api/google/drive/folder", json={"name": ""})
        self.assertEqual(reset_folder.status_code, 200)
        self.assertIsNone(reset_folder.json()["drive"]["save_folder"])

    def test_legacy_email_oauth_client_alias_shares_client_and_gmail_keeps_working(self) -> None:
        # Simpan lewat alias lama /api/email/oauth-client
        res = self.client.put(
            "/api/email/oauth-client",
            json={"client_id": FAKE_CLIENT_ID, "client_secret": FAKE_CLIENT_SECRET},
        )
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.json()["google"]["client_configured"])

        # Terlihat di /api/google sebagai klien bersama
        g = self.client.get("/api/google").json()
        self.assertTrue(g["oauth_client"]["configured"])
        self.assertFalse(g["drive"]["configured"])

        # Gmail tetap bisa mulai dan menyelesaikan login dengan klien yang sama (scope Gmail saja)
        started = google_oauth.begin_login(
            open_listener=False,
            transport=self._transport(
                {
                    "access_token": FAKE_GMAIL_ACCESS,
                    "expires_in": 3600,
                    "refresh_token": FAKE_GMAIL_REFRESH,
                    "scope": " ".join(google_oauth.SCOPES),
                }
            ),
        )
        query = urllib.parse.parse_qs(urllib.parse.urlparse(started["auth_url"]).query)
        self.assertEqual(query["client_id"], [FAKE_CLIENT_ID])
        self.assertEqual(set(query["scope"][0].split()), set(google_oauth.SCOPES))
        self.assertNotIn("drive.file", query["scope"][0])
        self.assertTrue(google_oauth.complete_login(started["state"], "gmail-code"))
        self.assertTrue(google_oauth.connected())
        self.assertFalse(google_oauth.drive_connected())
        self.assertEqual(self.client.get("/api/google").json()["oauth_client"]["used_by"], ["Gmail"])

        # Hapus via alias lama juga menghapus klien bersama
        deleted = self.client.delete("/api/email/oauth-client")
        self.assertEqual(deleted.status_code, 200)
        self.assertFalse(deleted.json()["google"]["client_configured"])
        self.assertFalse(self.client.get("/api/google").json()["oauth_client"]["configured"])

    def test_drive_grant_isolated_from_gmail_and_remove_drive_keeps_gmail(self) -> None:
        google_oauth.save_client(FAKE_CLIENT_ID, FAKE_CLIENT_SECRET)
        google_oauth.save_drive_config(picker_api_key=FAKE_PICKER_KEY, app_id=FAKE_APP_ID)

        # Hubungkan Gmail
        g_start = google_oauth.begin_login(
            open_listener=False,
            transport=self._transport(
                {
                    "access_token": FAKE_GMAIL_ACCESS,
                    "expires_in": 3600,
                    "refresh_token": FAKE_GMAIL_REFRESH,
                    "scope": " ".join(google_oauth.SCOPES),
                }
            ),
        )
        self.assertTrue(google_oauth.complete_login(g_start["state"], "code-gmail"))

        # Hubungkan Drive (scope drive.file saja, tanpa Gmail)
        d_start = google_oauth.drive_begin_login(
            open_listener=False,
            transport=self._transport(
                {
                    "access_token": FAKE_DRIVE_ACCESS,
                    "expires_in": 3600,
                    "refresh_token": FAKE_DRIVE_REFRESH,
                    "scope": " ".join(google_oauth.DRIVE_SCOPES),
                }
            ),
        )
        query = urllib.parse.parse_qs(urllib.parse.urlparse(d_start["auth_url"]).query)
        self.assertEqual(query["scope"], ["https://www.googleapis.com/auth/drive.file"])
        self.assertNotIn("gmail", query["scope"][0])
        self.assertEqual(query["code_challenge_method"], ["S256"])
        self.assertTrue(google_oauth.drive_complete_login(d_start["state"], "code-drive"))

        # Token Gmail dan Drive benar-benar terpisah
        self.assertEqual(google_oauth.access_token(), FAKE_GMAIL_ACCESS)
        self.assertEqual(google_oauth.drive_access_token(), FAKE_DRIVE_ACCESS)
        self.assertEqual(secret_store.get(google_oauth.REFRESH_SECRET), FAKE_GMAIL_REFRESH)
        self.assertEqual(secret_store.get(google_oauth.DRIVE_REFRESH_SECRET), FAKE_DRIVE_REFRESH)
        self.assertEqual(self.client.get("/api/google").json()["oauth_client"]["used_by"], ["Gmail", "Google Drive"])

        # Sign out Drive tidak memutus Gmail
        res = self.client.post("/api/google/drive/disconnect")
        self.assertEqual(res.status_code, 200)
        self.assertFalse(google_oauth.drive_connected())
        self.assertTrue(google_oauth.connected())
        self.assertEqual(res.json()["oauth_client"]["used_by"], ["Gmail"])

        # Remove Drive keys tidak menghapus OAuth client maupun Gmail
        removed = self.client.delete("/api/google/drive")
        self.assertEqual(removed.status_code, 200)
        self.assertFalse(removed.json()["drive"]["configured"])
        self.assertTrue(removed.json()["oauth_client"]["configured"])
        self.assertTrue(google_oauth.connected())

    def test_drive_connect_endpoint_and_rejected_keys_never_leak_secrets(self) -> None:
        bad_key = "AIzaSyWrongShortKeySecret123"
        with capture_everything() as logs:
            # Sebelum klien ada -> 409 client_missing
            no_client = self.client.put("/api/google/drive", json={"picker_api_key": FAKE_PICKER_KEY, "app_id": FAKE_APP_ID})
            self.assertEqual(no_client.status_code, 409)
            self.assertEqual(no_client.json()["detail"]["code"], "client_missing")

            # Simpan klien lalu kirim kunci Picker ditolak + App ID tidak valid + badan 422
            ok_client = self.client.put("/api/google/oauth-client", json={"client_id": FAKE_CLIENT_ID, "client_secret": FAKE_CLIENT_SECRET})
            self.assertEqual(ok_client.status_code, 200)

            rejected = self.client.put("/api/google/drive", json={"picker_api_key": bad_key, "app_id": FAKE_APP_ID})
            self.assertEqual(rejected.status_code, 400)
            self.assertEqual(rejected.json()["detail"]["code"], "picker_key_rejected")

            bad_app = self.client.put("/api/google/drive", json={"picker_api_key": FAKE_PICKER_KEY, "app_id": "not-numeric"})
            self.assertEqual(bad_app.status_code, 400)
            self.assertEqual(bad_app.json()["detail"]["code"], "invalid_app_id")

            malformed = self.client.put("/api/google/oauth-client", json={"client_id": "short", "client_secret": FAKE_CLIENT_SECRET})
            self.assertEqual(malformed.status_code, 422)

            ok_drive = self.client.put("/api/google/drive", json={"picker_api_key": FAKE_PICKER_KEY, "app_id": FAKE_APP_ID})
            self.assertEqual(ok_drive.status_code, 200)

            connect = self.client.post("/api/google/drive/connect")
            self.assertEqual(connect.status_code, 200)
            self.assertIn("drive.file", connect.json()["auth_url"])
            google_oauth.drive_cancel_login()

            status_res = self.client.get("/api/google")
            self.assertEqual(status_res.status_code, 200)
            captured = logs()

        all_text = "\n".join(
            [
                captured,
                no_client.text,
                ok_client.text,
                rejected.text,
                bad_app.text,
                malformed.text,
                ok_drive.text,
                connect.text,
                status_res.text,
                str(db.rows("SELECT * FROM audit_log")),
                str(db.rows("SELECT * FROM app_settings")),
            ]
        )
        for secret in (FAKE_CLIENT_SECRET, FAKE_PICKER_KEY, bad_key, FAKE_GMAIL_REFRESH, FAKE_DRIVE_REFRESH, FAKE_GMAIL_ACCESS, FAKE_DRIVE_ACCESS):
            self.assertNotIn(secret, all_text)

    def test_drive_secrets_denied_for_mcp_env_refs_and_routes_blocked_remotely(self) -> None:
        for name in ("DRIVE_REFRESH_TOKEN", "GOOGLE_PICKER_API_KEY", "GOOGLE_DRIVE_TOKEN", "DRIVE_CUSTOM_KEY"):
            self.assertIsNotNone(secret_patterns.denied_ref_reason(f"env:{name}"), name)
            self.assertIsNotNone(secret_patterns.denied_ref_reason(f"secret:{name.lower()}"), name)

        for method, path in (
            ("GET", "/api/google"),
            ("PUT", "/api/google/oauth-client"),
            ("DELETE", "/api/google/oauth-client"),
            ("PUT", "/api/google/drive"),
            ("DELETE", "/api/google/drive"),
            ("PUT", "/api/google/drive/folder"),
            ("POST", "/api/google/drive/connect"),
            ("POST", "/api/google/drive/disconnect"),
        ):
            self.assertFalse(remote_access.is_allowed(method, path), f"{method} {path}")


if __name__ == "__main__":
    unittest.main()
