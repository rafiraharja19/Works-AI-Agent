"""Kunci utama tidak boleh berganti diam-diam: baca tidak membuat kunci, sidik jari, peringatan, dan entri dev terpisah. Tanpa Credential Manager."""

import asyncio
import re
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from cryptography.fernet import Fernet

import provider_admin
import push_web
import remote_access
import secret_store
import whatsapp_gateway
from routers import secrets as router
from store import db, recovery, remote

AGENT_DIR = Path(__file__).resolve().parent


class MasterKeyCase(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        env = mock.patch.dict("os.environ", {"WORKS_DATA_DIR": folder.name})
        env.start()
        self.addCleanup(env.stop)
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.backend = secret_store.MemoryBackend()
        secret_store.set_backend(self.backend)
        self.addCleanup(secret_store.set_backend, secret_store.MemoryBackend())

    def lose_key(self, new=None):
        self.backend.key = new
        secret_store._cache.clear()

    def ciphertext(self, name):
        return db.row("SELECT ciphertext FROM secrets WHERE name = ?", (name,))["ciphertext"]

    def add_vault(self, name, token):
        db.execute("INSERT INTO vault_entries (name, domain, ciphertext, created_at, updated_at) VALUES (?, ?, ?, ?, ?)", (name, "example.com", token, db.now_iso(), db.now_iso()))


class CreationTests(MasterKeyCase):
    def test_reading_never_creates_a_key(self):
        token = Fernet(Fernet.generate_key()).encrypt(b"x" * 40).decode()
        db.execute("INSERT INTO secrets (name, ciphertext, last4, created_at, updated_at) VALUES ('groq_api_key', ?, '', ?, ?)", (token, db.now_iso(), db.now_iso()))
        self.assertIsNone(secret_store.get("groq_api_key"))
        self.assertIsNone(secret_store.decrypt_text(token))
        secret_store.warm()
        secret_store.status()
        secret_store.key_status()
        recovery.salvage_secrets([])
        self.assertIsNone(self.backend.key)

    def test_first_save_creates_the_key(self):
        secret_store.put("groq_api_key", "gsk-abcdefghijkl")
        self.assertIsNotNone(self.backend.key)
        self.assertEqual(secret_store.key_status(), {"state": "ok", "unreadable": []})

    def test_save_is_refused_when_the_key_is_gone_but_secrets_exist(self):
        secret_store.put("groq_api_key", "gsk-abcdefghijkl")
        before = self.ciphertext("groq_api_key")
        self.lose_key()
        for save in (lambda: secret_store.put("tavily_api_key", "tvly-abcdefghijkl"), lambda: secret_store.put("groq_api_key", "gsk-new-abcdefgh"), lambda: secret_store.encrypt_text("v")):
            with self.assertRaisesRegex(secret_store.SecretError, "Start with a new key"):
                save()
        self.assertIsNone(self.backend.key)
        self.assertEqual(self.ciphertext("groq_api_key"), before)

    def test_vault_and_whatsapp_count_as_stored_secrets(self):
        self.add_vault("login", "not-a-token")
        with self.assertRaises(secret_store.SecretError):
            secret_store.put("groq_api_key", "gsk-abcdefghijkl")
        db.execute("DELETE FROM vault_entries")
        sealed = whatsapp_gateway.session_dir() / whatsapp_gateway.SEALED_NAME
        sealed.parent.mkdir(parents=True)
        sealed.write_text("not-a-token", encoding="ascii")
        with self.assertRaises(secret_store.SecretError):
            secret_store.put("groq_api_key", "gsk-abcdefghijkl")
        self.assertIsNone(self.backend.key)


class WarningTests(MasterKeyCase):
    def test_missing_then_start_with_a_new_key_keeps_old_ciphertext(self):
        secret_store.put("groq_api_key", "gsk-abcdefghijkl")
        secret_store.put("gemini_k_0a1b2c3d", "pool-abcdefgh1234")
        self.add_vault("login", secret_store.encrypt_text("pw"))
        before = self.ciphertext("groq_api_key")
        self.lose_key()
        status = secret_store.key_status()
        self.assertEqual(status["state"], "missing")
        self.assertEqual({item["name"] for item in status["unreadable"]}, {"groq_api_key", "gemini_k_0a1b2c3d", "login"})
        self.assertIn("gemini", next(item["label"] for item in status["unreadable"] if item["name"] == "gemini_k_0a1b2c3d"))
        listing = asyncio.run(router.list_secrets())
        self.assertEqual(listing["master_key"]["state"], "missing")

        asyncio.run(router.start_new_master_key())
        self.assertIsNotNone(self.backend.key)
        self.assertEqual(self.ciphertext("groq_api_key"), before)
        self.assertEqual(secret_store.key_status()["state"], "unreadable")
        secret_store.put("groq_api_key", "gsk-new-abcdefgh")
        self.assertEqual(secret_store.get("groq_api_key"), "gsk-new-abcdefgh")

    def test_start_with_a_new_key_never_replaces_an_existing_one(self):
        secret_store.put("groq_api_key", "gsk-abcdefghijkl")
        key = self.backend.key
        with self.assertRaises(Exception) as caught:
            asyncio.run(router.start_new_master_key())
        self.assertEqual(getattr(caught.exception, "status_code", None), 409)
        self.assertEqual(self.backend.key, key)

    def test_changed_key_is_recognised_until_everything_is_entered_again(self):
        secret_store.put("groq_api_key", "gsk-abcdefghijkl")
        secret_store.put("tavily_api_key", "tvly-abcdefghijkl")
        self.lose_key(Fernet.generate_key())
        self.assertEqual(secret_store.key_status()["state"], "changed")
        secret_store.put("groq_api_key", "gsk-new-abcdefgh")
        self.assertEqual(secret_store.key_status()["state"], "changed")
        secret_store.put("tavily_api_key", "tvly-new-abcdefgh")
        self.assertEqual(secret_store.key_status(), {"state": "ok", "unreadable": []})

    def test_fingerprint_is_not_the_key(self):
        secret_store.put("groq_api_key", "gsk-abcdefghijkl")
        stored = " ".join(str(row["value"]) for row in db.rows("SELECT value FROM app_settings"))
        self.assertTrue(stored)
        self.assertNotIn(self.backend.key.decode(), stored)


class SilentPathTests(MasterKeyCase):
    def test_web_push_key_is_not_regenerated_and_subscriptions_stay(self):
        push_web.public_key()
        remote.redeem_device(remote.create_pairing("device")["code"], "Pixel")
        db.execute("INSERT INTO push_subscriptions (id, device_id, endpoint, p256dh, auth, created_at) SELECT 's', id, 'https://fcm.googleapis.com/x', 'p', 'a', ? FROM remote_devices", (db.now_iso(),))
        before = self.ciphertext(push_web.SECRET_NAME)
        self.lose_key(Fernet.generate_key())
        with self.assertRaises(push_web.PushError):
            push_web.public_key()
        self.assertEqual(self.ciphertext(push_web.SECRET_NAME), before)
        self.assertEqual(len(db.rows("SELECT * FROM push_subscriptions")), 1)

    def test_sealing_whatsapp_without_the_key_keeps_the_session(self):
        secret_store.put("groq_api_key", "gsk-abcdefghijkl")
        self.lose_key()
        plain = whatsapp_gateway.session_dir() / whatsapp_gateway.PLAIN_NAME
        plain.parent.mkdir(parents=True)
        plain.write_bytes(b"session")
        self.assertFalse(whatsapp_gateway.seal_session())
        self.assertEqual(plain.read_bytes(), b"session")


class UpgradeTests(MasterKeyCase):
    """Keadaan pemilik saat memasang di atas 1.13.1: kunci ada, rahasia lama di bawah kunci lain, rahasia baru terbaca, belum ada sidik jari."""

    def seed(self):
        self.backend.key = Fernet.generate_key()
        old, new = Fernet(Fernet.generate_key()), Fernet(self.backend.key)
        self.old = [f"mcp_old_{index}" for index in range(17)] + ["gemini_api_key", "gemini_k_0a1b2c3d"]
        self.new = ["groq_api_key", "tavily_api_key"]
        for fernet, names in ((old, self.old), (new, self.new)):
            for name in names:
                db.execute("INSERT INTO secrets (name, ciphertext, last4, created_at, updated_at) VALUES (?, ?, 'abcd', ?, ?)", (name, fernet.encrypt(f"value-of-{name}".encode()).decode(), db.now_iso(), db.now_iso()))
        self.add_vault("old-login", old.encrypt(b"pw").decode())

    def snapshot(self):
        return db.rows("SELECT * FROM secrets ORDER BY name"), db.rows("SELECT * FROM vault_entries ORDER BY name"), self.backend.key

    def test_update_keeps_everything_and_marks_what_cannot_be_opened(self):
        self.seed()
        before = self.snapshot()
        secret_store.warm()
        listing = asyncio.run(router.list_secrets())
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(listing["master_key"]["state"], "unreadable")
        self.assertEqual({item["name"] for item in listing["master_key"]["unreadable"]}, {*self.old, "old-login"})
        rows = {row["name"]: row for row in listing["secrets"]}
        self.assertEqual([name for name in self.old if rows[name]["decryptable"] or not rows[name]["stored"]], [])
        for name in self.new:
            self.assertTrue(rows[name]["decryptable"])
            self.assertEqual(secret_store.get(name), f"value-of-{name}")
        secret_store.put("anthropic_api_key", "sk-ant-abcdefghijkl")
        self.assertEqual(self.backend.key, before[2])

    def test_a_later_key_change_is_recognised_although_old_secrets_stay_unreadable(self):
        self.seed()
        secret_store.warm()
        self.lose_key(Fernet.generate_key())
        self.assertEqual(secret_store.key_status()["state"], "changed")

    def test_a_credential_manager_error_is_not_reported_as_a_missing_key(self):
        self.seed()
        before = self.snapshot()
        with mock.patch.object(self.backend, "get", side_effect=OSError("locked")):
            self.assertEqual(secret_store.key_status()["state"], "unreadable")
        self.assertEqual(self.snapshot(), before)

    def test_a_remote_device_cannot_start_a_new_key(self):
        self.assertFalse(remote_access.is_allowed("POST", "/api/secrets/master-key/new"))


class IsolationTests(unittest.TestCase):
    def test_only_the_installed_app_uses_the_real_entry(self):
        with tempfile.TemporaryDirectory() as folder:
            installed = Path(folder) / "resources" / "agent" / "secret_store.py"
            self.assertEqual(secret_store.default_target(installed, testing=False), "Works/master-key")
            self.assertEqual(secret_store.default_target(installed, testing=True), "Works/master-key-dev")
        self.assertEqual(secret_store.default_target(AGENT_DIR / "secret_store.py", testing=False), "Works/master-key-dev")
        self.assertEqual(secret_store.CREDENTIAL_TARGET, "Works/master-key-dev")

    def test_test_modules_never_restore_the_windows_backend(self):
        pattern = re.compile(r"set_backend\W+secret_store\.WindowsCredentialBackend")
        offenders = [path.name for path in AGENT_DIR.glob("test_*.py") if path.name != Path(__file__).name and pattern.search(path.read_text(encoding="utf-8"))]
        self.assertEqual(offenders, [])
        self.assertIn("secret_store.set_backend(secret_store.MemoryBackend())", (AGENT_DIR / "run_offline_tests.py").read_text(encoding="utf-8"))


class CanAnswerTests(MasterKeyCase):
    """38.8b: banner rahasia hanya bila Works tidak bisa menjawab sama sekali."""

    def setUp(self):
        super().setUp()
        db.execute("UPDATE providers SET enabled = 0")  # tanpa bawaan; tiap kasus menambah sendiri
        router._probes.clear()
        token = Fernet(Fernet.generate_key()).encrypt(b"x" * 40).decode()
        db.execute("INSERT INTO secrets (name, ciphertext, last4, created_at, updated_at) VALUES ('groq_api_key', ?, '', ?, ?)", (token, db.now_iso(), db.now_iso()))

    def answer(self, *, port=False, agent=False):
        with mock.patch.object(router.local_runtime, "port_alive", return_value=port), mock.patch.object(router.external_agents, "detect", return_value={"installed": agent}):
            router._probes.clear()
            return asyncio.run(router.list_secrets())["can_answer"]

    def add(self, provider_id, base_url, ref=None):
        provider_admin.put_provider(provider_id, kind="openai_compat", name=provider_id, base_url=base_url, api_key_ref=ref, enabled=True, daily_request_limit=None)

    def test_table(self):
        cloud = "https://api.example.com/v1"
        cases = [
            ("no provider, no agent", [], {}, False),
            ("cloud key that cannot be opened", [("groq", cloud, "secret:groq_api_key")], {}, False),
            ("cloud key from the environment", [("acme", cloud, "env:ACME_API_KEY")], {}, True),
            ("local program running", [("ollama", "http://localhost:11434/v1", None)], {"port": True}, True),
            ("local program installed but off", [("ollama", "http://localhost:11434/v1", None)], {}, False),
            ("custom local URL cannot be checked", [("mine", "http://127.0.0.1:8080/v1", None)], {}, True),
            ("external agent installed", [], {"agent": True}, True),
        ]
        for label, providers, probes, expected in cases:
            with self.subTest(label), mock.patch.dict("os.environ", {"ACME_API_KEY": "sk-env-value-1234"}):
                db.execute("UPDATE providers SET enabled = 0")
                for provider in providers:
                    self.add(*provider)
                self.assertEqual(self.answer(**probes), expected)

    def test_probes_are_cached_and_skipped_while_secrets_open(self):
        with mock.patch.object(router.external_agents, "detect", return_value={"installed": False}) as detect:
            asyncio.run(router.list_secrets())
            asyncio.run(router.list_secrets())
            self.assertEqual(detect.call_count, 1)
            db.execute("DELETE FROM secrets")
            router._probes.clear()
            self.assertIsNone(asyncio.run(router.list_secrets())["can_answer"])
            self.assertEqual(detect.call_count, 1)


if __name__ == "__main__":
    unittest.main()
