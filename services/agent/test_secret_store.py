"""Fase 8c-0: API key dari GUI (terenkripsi, master key di Credential Manager, GUI menang atas .env, tidak ikut backup)."""

import asyncio
import os
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from cryptography.fernet import Fernet
from fastapi import HTTPException

import gemini_client
import provider_router
import secret_store
import web_search
from routers import secrets as router
from store import audit, db, maintenance
from store import mcp as mcp_store

SECRET = "sk-test-0123456789abcdef"


class SecretCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.backend = secret_store.MemoryBackend()
        secret_store.set_backend(self.backend)
        self.addCleanup(secret_store.set_backend, secret_store.WindowsCredentialBackend())
        secret_store._on_change.clear()
        patcher = mock.patch.dict(os.environ, {"GEMINI_API_KEY": "dari-env", "TAVILY_API_KEY": "", "GROQ_API_KEY": ""})
        patcher.start()
        self.addCleanup(patcher.stop)


class StoreTests(SecretCase):
    def test_value_is_encrypted_at_rest_and_roundtrips(self):
        status = secret_store.put("groq_api_key", SECRET)
        stored = db.rows("SELECT * FROM secrets WHERE name = 'groq_api_key'")[0]
        self.assertNotIn(SECRET, str(stored))
        self.assertEqual(secret_store.get("groq_api_key"), SECRET)
        self.assertEqual((status["stored"], status["source"], status["last4"]), (True, "gui", SECRET[-4:]))
        self.assertNotIn(SECRET, str(secret_store.status()))  # status tidak pernah memuat nilai

    def test_master_key_is_created_once_and_lives_only_in_the_backend(self):
        self.assertIsNone(self.backend.key)
        secret_store.put("groq_api_key", SECRET)
        key = self.backend.key
        self.assertIsNotNone(key)
        secret_store.put("tavily_api_key", "tvly-abcdefghijkl")
        self.assertEqual(self.backend.key, key)
        self.assertNotIn(key.decode(), str(db.rows("SELECT * FROM secrets")))
        secret_store._cache.clear()
        self.assertEqual(secret_store.get("groq_api_key"), SECRET)  # didekripsi lagi dari database

    def test_warm_makes_known_secrets_cache_hits_without_touching_the_database(self):
        secret_store.put("groq_api_key", SECRET)
        secret_store._cache.clear()
        secret_store.warm()
        with mock.patch.object(secret_store.db, "rows", side_effect=AssertionError("tidak boleh membaca DB")):
            self.assertEqual(secret_store.resolve_env("GROQ_API_KEY"), SECRET)
            self.assertEqual(secret_store.resolve_env("TAVILY_API_KEY"), None)

    def test_short_values_do_not_leak_a_suffix(self):
        self.assertIsNone(secret_store.put("groq_api_key", "pendek123")["last4"])

    def test_gui_wins_over_env_and_env_is_the_fallback(self):
        self.assertEqual(secret_store.resolve_env("GEMINI_API_KEY"), "dari-env")
        self.assertEqual(secret_store.source_of("gemini_api_key"), "env")
        secret_store.put("gemini_api_key", "dari-gui-1234567890")
        self.assertEqual(secret_store.resolve_env("GEMINI_API_KEY"), "dari-gui-1234567890")
        self.assertEqual(secret_store.source_of("gemini_api_key"), "gui")
        self.assertTrue(secret_store.delete("gemini_api_key"))
        self.assertEqual(secret_store.resolve_env("GEMINI_API_KEY"), "dari-env")
        self.assertFalse(secret_store.delete("gemini_api_key"))
        self.assertIsNone(secret_store.resolve_env("GROQ_API_KEY"))

    def test_validation(self):
        for bad in ("", "Besar", "1angka", "ada spasi", "x" * 65):
            with self.subTest(name=bad), self.assertRaises(secret_store.SecretError):
                secret_store.put(bad, SECRET)
        for bad in ("", "   ", "x" * 5000):
            with self.subTest(value=len(bad)), self.assertRaises(secret_store.SecretError):
                secret_store.put("groq_api_key", bad)
        self.assertIsNone(secret_store.get("Bukan Nama"))

    def test_lost_master_key_falls_back_to_env_instead_of_crashing(self):
        secret_store.put("gemini_api_key", "dari-gui-1234567890")
        self.backend.key = Fernet.generate_key()  # master key berbeda (mis. database disalin ke komputer lain)
        secret_store._cache.clear()
        self.assertIsNone(secret_store.get("gemini_api_key"))
        self.assertEqual(secret_store.resolve_env("GEMINI_API_KEY"), "dari-env")
        row = next(s for s in secret_store.status() if s["name"] == "gemini_api_key")
        self.assertEqual((row["stored"], row["decryptable"]), (True, False))

    def test_unavailable_credential_manager_reports_a_safe_error(self):
        class Broken:
            def get(self):
                raise OSError("detail internal jangan bocor")

            def set(self, key):
                raise OSError("x")

        secret_store.set_backend(Broken())
        with self.assertRaises(secret_store.SecretError) as caught:
            secret_store.put("groq_api_key", SECRET)
        self.assertNotIn("detail internal", str(caught.exception))
        self.assertEqual(secret_store.resolve_env("GEMINI_API_KEY"), "dari-env")  # pembacaan tetap jatuh ke .env

    def test_known_secrets_listed_even_when_empty_and_custom_ones_appear(self):
        names = [s["name"] for s in secret_store.status()]
        self.assertEqual(names, list(secret_store.KNOWN_SECRETS))
        secret_store.put("token_server_mcp", "abcdefghijklmnop")
        self.assertIn("token_server_mcp", [s["name"] for s in secret_store.status()])

    def test_change_listeners_fire_on_put_and_delete_and_failures_are_isolated(self):
        seen = []
        secret_store.on_change(lambda name: (_ for _ in ()).throw(RuntimeError("rusak")))
        secret_store.on_change(seen.append)
        secret_store.put("groq_api_key", SECRET)
        secret_store.delete("groq_api_key")
        self.assertEqual(seen, ["groq_api_key", "groq_api_key"])

    def test_off_change_detaches_listener(self):
        seen = []
        secret_store.on_change(seen.append)
        secret_store.off_change(seen.append)
        secret_store.off_change(seen.append)  # tidak terdaftar lagi: tidak error
        secret_store.put("groq_api_key", SECRET)
        self.assertEqual(seen, [])


@unittest.skipUnless(os.name == "nt", "Credential Manager hanya ada di Windows")
class RealCredentialManagerTests(unittest.TestCase):
    def test_roundtrip_with_a_temporary_target(self):
        import win32cred

        target = "Works/test-unit-delete-me"
        with mock.patch.object(secret_store, "CREDENTIAL_TARGET", target):
            backend = secret_store.WindowsCredentialBackend()
            self.addCleanup(lambda: _delete_credential(win32cred, target))
            self.assertIsNone(backend.get())
            key = Fernet.generate_key()
            backend.set(key)
            self.assertEqual(backend.get(), key)
            Fernet(backend.get())  # kunci utuh dan valid


def _delete_credential(win32cred, target):
    try:
        win32cred.CredDelete(target, win32cred.CRED_TYPE_GENERIC)
    except Exception:  # noqa: BLE001
        pass


class WiringTests(SecretCase):
    def test_provider_refs(self):
        self.assertEqual(provider_router.resolve_secret("env:GEMINI_API_KEY"), "dari-env")
        secret_store.put("gemini_api_key", "dari-gui-1234567890")
        self.assertEqual(provider_router.resolve_secret("env:GEMINI_API_KEY"), "dari-gui-1234567890")
        secret_store.put("groq_api_key", SECRET)
        self.assertEqual(provider_router.resolve_secret("secret:groq_api_key"), SECRET)
        self.assertIsNone(provider_router.resolve_secret("secret:tidak_ada"))
        self.assertIsNone(provider_router.resolve_secret("lain:x"))
        self.assertIsNone(provider_router.resolve_secret(None))

    def test_tavily_key_is_read_live(self):
        self.assertFalse(web_search.tavily_configured())
        secret_store.put("tavily_api_key", "tvly-abcdefghijkl")
        self.assertTrue(web_search.tavily_configured())
        with mock.patch.object(web_search.requests, "post") as post:
            post.return_value.json.return_value = {"results": []}
            web_search._tavily_request("q", 3, {})
        self.assertEqual(post.call_args.kwargs["json"]["api_key"], "tvly-abcdefghijkl")
        secret_store.delete("tavily_api_key")
        self.assertFalse(web_search.tavily_configured())

    def test_gemini_client_is_rebuilt_when_its_key_changes_everywhere_it_was_imported(self):
        live = gemini_client.LiveClient()
        with mock.patch.object(gemini_client, "client", live), mock.patch.object(gemini_client, "build_client") as build:
            build.side_effect = ["klien-baru-1", "klien-baru-2"]
            secret_store.on_change(gemini_client.refresh_client)
            secret_store.put("groq_api_key", SECRET)  # kunci lain: tidak membangun ulang
            build.assert_not_called()
            secret_store.put("gemini_api_key", "dari-gui-1234567890")
            self.assertEqual(live._real, "klien-baru-1")
            secret_store.delete("gemini_api_key")
            self.assertEqual(live._real, "klien-baru-2")

    def test_build_client_uses_the_gui_key(self):
        secret_store.put("gemini_api_key", "dari-gui-1234567890")
        with mock.patch.object(gemini_client.genai, "Client") as factory:
            gemini_client.build_client()
        self.assertEqual(factory.call_args.kwargs["api_key"], "dari-gui-1234567890")

    def test_mcp_env_refs_accept_secret_refs_and_still_reject_raw_values(self):
        mcp_store.add_server("srv", "stdio", command="x", env_refs={"TOKEN": "secret:token_server_mcp"})
        with self.assertRaises(ValueError):
            mcp_store.add_server("srv2", "stdio", command="x", env_refs={"TOKEN": "nilai-mentah"})


class BackupTests(SecretCase):
    def test_backup_carries_no_secret_values_and_is_still_a_valid_database(self):
        secret_store.put("groq_api_key", SECRET)
        provider_router.upsert_provider("groq", "openai_compat", "Groq", base_url="https://g", api_key_ref="secret:groq_api_key")
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / "backup.db"
            maintenance.backup_database(target)
            raw = target.read_bytes()
            self.assertNotIn(SECRET.encode(), raw)
            self.assertNotIn(self.backend.key, raw)
            conn = sqlite3.connect(str(target))
            try:
                self.assertEqual(conn.execute("PRAGMA integrity_check").fetchone()[0], "ok")
                self.assertEqual(conn.execute("SELECT count(*) FROM secrets").fetchone()[0], 0)
                self.assertEqual(conn.execute("SELECT api_key_ref FROM providers WHERE id = 'groq'").fetchone()[0], "secret:groq_api_key")  # hanya referensi
            finally:
                conn.close()
        self.assertEqual(secret_store.get("groq_api_key"), SECRET)  # database asli tidak tersentuh


class RouterTests(SecretCase):
    def run_async(self, coro):
        return asyncio.run(coro)

    def test_put_list_delete_and_audit_never_expose_the_value(self):
        status = self.run_async(router.put_secret("groq_api_key", router.SecretValue(value=SECRET)))
        self.assertEqual((status["source"], status["last4"]), ("gui", SECRET[-4:]))
        listing = self.run_async(router.list_secrets())
        self.assertNotIn(SECRET, str(listing))
        self.assertNotIn(SECRET, str(audit.recent(5)))
        self.assertEqual(audit.recent(1)[0]["tool"], "secret_set")
        self.assertEqual(self.run_async(router.delete_secret("groq_api_key")), {"removed": True})
        self.assertEqual(audit.recent(1)[0]["tool"], "secret_delete")
        with self.assertRaises(HTTPException) as missing:
            self.run_async(router.delete_secret("groq_api_key"))
        self.assertEqual(missing.exception.status_code, 404)

    def test_invalid_names_and_storage_errors_are_400(self):
        for call in (lambda: router.put_secret("Besar", router.SecretValue(value=SECRET)), lambda: router.delete_secret("Besar"), lambda: router.test_secret("Besar")):
            with self.assertRaises(HTTPException) as caught:
                self.run_async(call())
            self.assertEqual(caught.exception.status_code, 400)

    def test_key_check_reports_without_leaking_the_key(self):
        self.assertEqual(router.check_key("groq_api_key"), {"ok": False, "detail": "No value has been set."})
        secret_store.put("groq_api_key", SECRET)
        import web_extract

        calls = []

        def fake(code):
            def request(ip, port, scheme, host, target, headers, timeout):
                calls.append(headers)
                if code is None:
                    raise web_extract.WebExtractError("fetch_failed", "x")
                response = mock.Mock(status_code=code)
                response.iter_content.return_value = [b'{"data": [{"id": "m"}]}']
                return response
            return request

        for code, ok, text in ((200, True, "accepted"), (401, False, "rejected"), (429, True, "rate limiting"), (500, False, "500")):
            with self.subTest(code=code), mock.patch.object(web_extract, "_request", fake(code)), mock.patch.object(web_extract, "_getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))]):
                result = router.check_key("groq_api_key")
            self.assertEqual(result["ok"], ok)
            self.assertIn(text, result["detail"])
            self.assertNotIn(SECRET, str(result))
        self.assertEqual(calls[-1]["authorization"], f"Bearer {SECRET}")
        with mock.patch.object(web_extract, "_request", fake(None)), mock.patch.object(web_extract, "_getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))]):
            self.assertFalse(router.check_key("groq_api_key")["ok"])
        self.assertIn("no automatic test", router.check_key("token_lain")["detail"] if secret_store.put("token_lain", "abcdefghijklmnop") else "")


if __name__ == "__main__":
    unittest.main()
