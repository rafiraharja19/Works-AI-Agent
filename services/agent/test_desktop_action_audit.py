"""POST /api/audit/desktop-action (34.7b): whitelist ketat, tanpa command line/judul."""

import os
import unittest
from unittest import mock

from fastapi.testclient import TestClient

import main
from store import audit, db

OK = {"tool": "local_app:stop", "process": "node.exe", "port": 5173, "result": "stopped"}


class DesktopActionAuditTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        patcher = mock.patch.dict(os.environ, {"WORKS_API_TOKEN": "t0ken-uji", "WORKS_DISABLE_LOCAL_ACCESS": ""})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.client = TestClient(main.app, base_url="http://127.0.0.1", headers={"Authorization": "Bearer t0ken-uji"})

    def test_requires_token(self):
        anonymous = TestClient(main.app, base_url="http://127.0.0.1")
        self.assertEqual(anonymous.post("/api/audit/desktop-action", json=OK).status_code, 401)
        self.assertEqual(audit.recent(5), [])

    def test_records_whitelisted_entry(self):
        response = self.client.post("/api/audit/desktop-action", json=OK)
        self.assertEqual(response.status_code, 200, response.text)
        entry = audit.recent(1)[0]
        self.assertEqual((entry["tool"], entry["actor"], entry["decision"]), ("local_app:stop", "user", "executed"))
        self.assertIn("node.exe", entry["summary"])

    def test_refused_is_recorded_as_denied(self):
        self.client.post("/api/audit/desktop-action", json={**OK, "result": "refused"})
        self.assertEqual(audit.recent(1)[0]["decision"], "denied")

    def test_rejects_other_tool_extra_fields_and_bad_values(self):
        for body in (
            {**OK, "tool": "shell"},
            {**OK, "commandLine": "node server.js --token=x"},
            {**OK, "title": "halaman"},
            {**OK, "process": "x" * 65},
            {**OK, "process": "a\nb"},
            {**OK, "port": 0},
            {**OK, "port": 70000},
            {**OK, "result": "ok"},
        ):
            self.assertEqual(self.client.post("/api/audit/desktop-action", json=body).status_code, 422, body)
        self.assertEqual(audit.recent(5), [])


if __name__ == "__main__":
    unittest.main()
