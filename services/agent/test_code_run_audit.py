"""POST /api/audit/code-run (34.11): whitelist ketat, hanya metadata (tanpa isi kode)."""

import os
import unittest
from unittest import mock

from fastapi.testclient import TestClient

import main
from store import audit, db

OK = {"language": "python", "interpreter": "python", "sha256": "a" * 64, "result": "allowed"}


class CodeRunAuditTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        patcher = mock.patch.dict(os.environ, {"WORKS_API_TOKEN": "t0ken-uji", "WORKS_DISABLE_LOCAL_ACCESS": ""})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.client = TestClient(main.app, base_url="http://127.0.0.1", headers={"Authorization": "Bearer t0ken-uji"})

    def test_requires_token(self):
        anonymous = TestClient(main.app, base_url="http://127.0.0.1")
        self.assertEqual(anonymous.post("/api/audit/code-run", json=OK).status_code, 401)
        self.assertEqual(audit.recent(5), [])

    def test_records_allow_and_deny(self):
        self.assertEqual(self.client.post("/api/audit/code-run", json=OK).status_code, 200)
        entry = audit.recent(1)[0]
        self.assertEqual((entry["tool"], entry["actor"], entry["decision"]), ("code_run", "user", "executed"))
        self.client.post("/api/audit/code-run", json={**OK, "result": "denied"})
        self.assertEqual(audit.recent(1)[0]["decision"], "denied")

    def test_records_preapproved_as_executed(self):
        self.assertEqual(self.client.post("/api/audit/code-run", json={**OK, "result": "preapproved"}).status_code, 200)
        entry = audit.recent(1)[0]
        self.assertEqual(entry["decision"], "executed")
        self.assertIn("preapproved", entry["detail"])

    def test_rejects_code_body_extra_fields_and_bad_values(self):
        for body in (
            {**OK, "code": "print(1)"},
            {**OK, "language": "ruby"},
            {**OK, "interpreter": "a\nb"},
            {**OK, "sha256": "xyz"},
            {**OK, "result": "ok"},
        ):
            self.assertEqual(self.client.post("/api/audit/code-run", json=body).status_code, 422, body)
        self.assertEqual(audit.recent(5), [])


if __name__ == "__main__":
    unittest.main()
