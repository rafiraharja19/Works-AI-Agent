"""POST /api/audit/cookie-import (34.14): whitelist ketat, hanya jumlah (tanpa nilai/nama/domain)."""

import os
import unittest
from unittest import mock

from fastapi.testclient import TestClient

import main
from store import audit, db

OK = {"action": "import", "imported": 15, "skipped": 2, "failed": 1, "domains": 2}


class CookieImportAuditTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        patcher = mock.patch.dict(os.environ, {"WORKS_API_TOKEN": "t0ken-uji", "WORKS_DISABLE_LOCAL_ACCESS": ""})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.client = TestClient(main.app, base_url="http://127.0.0.1", headers={"Authorization": "Bearer t0ken-uji"})

    def test_requires_token(self):
        anonymous = TestClient(main.app, base_url="http://127.0.0.1")
        self.assertEqual(anonymous.post("/api/audit/cookie-import", json=OK).status_code, 401)
        self.assertEqual(audit.recent(5), [])

    def test_records_counts_only(self):
        self.assertEqual(self.client.post("/api/audit/cookie-import", json=OK).status_code, 200)
        entry = audit.recent(1)[0]
        self.assertEqual((entry["tool"], entry["actor"], entry["decision"]), ("cookie_import", "user", "executed"))
        self.client.post("/api/audit/cookie-import", json={"action": "cancel"})
        self.assertEqual(audit.recent(1)[0]["decision"], "denied")

    def test_rejects_extra_fields_and_bad_values(self):
        for body in ({**OK, "value": "s3cr3t", "name": "sid"}, {**OK, "action": "other"}, {**OK, "imported": 5001}, {**OK, "domains": 201}, {**OK, "imported": -1}):
            self.assertEqual(self.client.post("/api/audit/cookie-import", json=body).status_code, 422)
        self.assertEqual(audit.recent(5), [])


if __name__ == "__main__":
    unittest.main()
