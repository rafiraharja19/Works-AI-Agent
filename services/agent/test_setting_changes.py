"""38.2c: perubahan mode dan model percakapan dibaca dari audit, hanya jenis, nilai, dan waktu."""

from __future__ import annotations

import os
import tempfile
import unittest
from unittest import mock

from fastapi.testclient import TestClient

import main
import remote_access
from store import audit, db


class SettingChanges(unittest.TestCase):
    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(tmp.cleanup)
        env = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": tmp.name, "WORKS_API_TOKEN": "", "WORKS_DISABLE_LOCAL_ACCESS": "1"})
        env.start()
        self.addCleanup(env.stop)
        db.reset(os.path.join(tmp.name, "works.db"))
        self.addCleanup(db.close)
        self.client = TestClient(main.app)
        self.cid = db.insert("conversations", {"title": "a"})["id"]
        self.other = db.insert("conversations", {"title": "b"})["id"]

    def record(self, tool: str, cid: str, before, after) -> None:
        audit.record(tool, "admin", "approved", summary="rahasia", detail={"conversation_id": cid, "from": before, "to": after}, actor="user")

    def test_only_kind_value_time_of_this_conversation(self) -> None:
        self.record("conversation:mode", self.cid, "manual", "plan")
        self.record("conversation:model", self.cid, None, "m-1")
        self.record("conversation:mode", self.other, "manual", "auto")
        self.record("conversation:model", self.cid, "m-1", None)
        response = self.client.get(f"/api/conversations/{self.cid}/setting-changes")
        self.assertEqual(response.status_code, 200)
        changes = response.json()["changes"]
        self.assertTrue(all(set(item) == {"kind", "value", "at"} for item in changes))
        # Dua entri pertama = nilai awal (dari ``from`` perubahan pertama), bertanggal percakapan dibuat.
        self.assertEqual(
            [(item["kind"], item["value"]) for item in changes],
            [("mode", "manual"), ("model", None), ("mode", "plan"), ("model", "m-1"), ("model", None)],
        )
        self.assertEqual(changes[0]["at"], changes[1]["at"])
        self.assertLessEqual(changes[0]["at"], changes[2]["at"])

    def test_baseline_never_after_first_change(self) -> None:
        # Audit menyimpan milidetik, percakapan mikrodetik: perubahan di milidetik yang sama tampak lebih dulu.
        db.execute("UPDATE conversations SET created_at = '2999-01-01T00:00:00.000001+00:00' WHERE id = ?", (self.cid,))
        self.record("conversation:mode", self.cid, "manual", "plan")
        changes = self.client.get(f"/api/conversations/{self.cid}/setting-changes").json()["changes"]
        self.assertLessEqual(changes[0]["at"], changes[1]["at"])

    def test_none_and_missing_conversation(self) -> None:
        self.assertEqual(self.client.get(f"/api/conversations/{self.cid}/setting-changes").json(), {"changes": []})
        self.assertEqual(self.client.get("/api/conversations/00000000-0000-0000-0000-000000000000/setting-changes").status_code, 404)

    def test_not_in_remote_allowlist(self) -> None:
        path = f"/api/conversations/{self.cid}/setting-changes"
        self.assertFalse(any(method == "GET" and pattern.fullmatch(path) for method, pattern in remote_access.ALLOWED))


if __name__ == "__main__":
    unittest.main()
