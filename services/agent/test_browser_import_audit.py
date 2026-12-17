"""POST /api/audit/browser-import (34.14b): whitelist ketat, hanya browser/kategori/jumlah (tanpa path, nama profil, isi)."""

import os
import unittest
from unittest import mock

from fastapi.testclient import TestClient

import main
from store import audit, db

OK = {"action": "snapshot", "browser": "firefox", "category": "bookmarks", "files": 3}


class BrowserImportAuditTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        patcher = mock.patch.dict(os.environ, {"WORKS_API_TOKEN": "t0ken-uji", "WORKS_DISABLE_LOCAL_ACCESS": ""})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.client = TestClient(main.app, base_url="http://127.0.0.1", headers={"Authorization": "Bearer t0ken-uji"})

    def test_requires_token(self):
        anonymous = TestClient(main.app, base_url="http://127.0.0.1")
        self.assertEqual(anonymous.post("/api/audit/browser-import", json=OK).status_code, 401)
        self.assertEqual(audit.recent(5), [])

    def test_records_metadata_only(self):
        self.assertEqual(self.client.post("/api/audit/browser-import", json=OK).status_code, 200)
        entry = audit.recent(1)[0]
        self.assertEqual((entry["tool"], entry["actor"], entry["decision"]), ("browser_import", "user", "executed"))
        self.client.post("/api/audit/browser-import", json={**OK, "action": "denied", "files": 0})
        self.assertEqual(audit.recent(1)[0]["decision"], "denied")

    def test_rejects_extra_fields_and_bad_values(self):
        for body in ({**OK, "path": "C:\\Users\\x\\History"}, {**OK, "profile": "Default"}, {**OK, "browser": "brave"}, {**OK, "category": "passwords"}, {**OK, "action": "other"}, {**OK, "files": 9}, {**OK, "files": -1}):
            self.assertEqual(self.client.post("/api/audit/browser-import", json=body).status_code, 422)
        self.assertEqual(audit.recent(5), [])


if __name__ == "__main__":
    unittest.main()
