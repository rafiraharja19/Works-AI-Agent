"""POST /api/audit/history-import (34.14d): whitelist ketat, hanya jumlah (tanpa URL/judul/profil)."""

import os
import unittest
from unittest import mock

from fastapi.testclient import TestClient

import main
from store import audit, db

OK = {"action": "import", "imported": 15, "skipped": 2}


class HistoryImportAuditTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        patcher = mock.patch.dict(os.environ, {"WORKS_API_TOKEN": "t0ken-uji", "WORKS_DISABLE_LOCAL_ACCESS": ""})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.client = TestClient(main.app, base_url="http://127.0.0.1", headers={"Authorization": "Bearer t0ken-uji"})

    def test_requires_token(self):
        anonymous = TestClient(main.app, base_url="http://127.0.0.1")
        self.assertEqual(anonymous.post("/api/audit/history-import", json=OK).status_code, 401)
        self.assertEqual(audit.recent(5), [])

    def test_records_counts_only(self):
        self.assertEqual(self.client.post("/api/audit/history-import", json=OK).status_code, 200)
        entry = audit.recent(1)[0]
        self.assertEqual((entry["tool"], entry["actor"], entry["decision"]), ("history_import", "user", "executed"))
        self.client.post("/api/audit/history-import", json={"action": "cancel"})
        self.assertEqual(audit.recent(1)[0]["decision"], "denied")

    def test_rejects_extra_fields_and_bad_values(self):
        for body in ({**OK, "url": "https://x.test/?t=1", "title": "t"}, {**OK, "action": "other"}, {**OK, "imported": 2001}, {**OK, "imported": -1}):
            self.assertEqual(self.client.post("/api/audit/history-import", json=body).status_code, 422)
        self.assertEqual(audit.recent(5), [])


if __name__ == "__main__":
    unittest.main()
