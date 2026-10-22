"""Fase 12.3: rute pengaturan Telegram (`/api/telegram*`) yang sebelumnya hanya muncul di daftar inventaris."""

import unittest
from unittest import mock

from fastapi.testclient import TestClient

import main
from store import db
from store import remote


class TelegramRouteTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        remote.reset_limiters()
        self.client = TestClient(main.app)

    def test_status_never_contains_the_token_and_reports_whether_it_is_set(self):
        with mock.patch("routers.telegram.secret_store.get", return_value="123456:SECRET-TOKEN-VALUE"):
            body = self.client.get("/api/telegram").json()
        self.assertTrue(body["token_set"])
        self.assertNotIn("SECRET-TOKEN-VALUE", str(body))
        self.assertEqual((body["enabled"], body["allowed_ids"], body["running"]), (False, [], False))

    def test_enabling_without_a_token_reports_a_clear_error_and_does_not_start(self):
        with mock.patch("routers.telegram.secret_store.get", return_value=None), mock.patch("telegram_gateway.secret_store.get", return_value=None):
            body = self.client.put("/api/telegram", json={"telegram_enabled": True}).json()
        self.assertEqual((body["enabled"], body["running"]), (True, False))
        self.assertIn("token", (body["error"] or "").lower())
        self.assertTrue(remote.get_settings()["telegram_enabled"])

    def test_unknown_fields_are_rejected(self):
        self.assertEqual(self.client.put("/api/telegram", json={"allowed_ids": [1]}).status_code, 422)

    def test_pairing_code_is_eight_chars_single_use_and_audited(self):
        body = self.client.post("/api/telegram/pairing").json()
        self.assertEqual(len(body["code"]), 8)
        self.assertTrue(remote.consume_code(body["code"], "telegram"))
        self.assertFalse(remote.consume_code(body["code"], "telegram"))
        self.assertIn("telegram_admin", [row["tool"] for row in db.rows("SELECT tool FROM audit_log")])

    def test_pairing_code_cannot_pair_a_device(self):
        body = self.client.post("/api/telegram/pairing").json()
        self.assertIsNone(remote.redeem_device(body["code"], "HP"))  # jenis kode berbeda

    def test_removing_an_id(self):
        remote.allow_telegram_id(111)
        remote.allow_telegram_id(222)
        self.assertEqual(self.client.delete("/api/telegram/ids/999").status_code, 404)
        body = self.client.delete("/api/telegram/ids/111").json()
        self.assertEqual(body["allowed_ids"], [222])
        self.assertFalse(remote.telegram_allowed(111))


if __name__ == "__main__":
    unittest.main()
