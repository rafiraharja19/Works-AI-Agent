"""`GET /api/chat-files/{id}/content` (unduh lampiran menurut id) dan kolom `archived` pada hasil pencarian pesan."""

import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import main
from store import db


class ChatFileContentTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = mock.patch.dict(os.environ, {"WORKS_FILES_DIR": self.tmp.name})
        patcher.start()
        self.addCleanup(patcher.stop)
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.client = TestClient(main.app)
        self.blob = Path(self.tmp.name) / "chat-uploads" / "u1" / "catatan.txt"
        self.blob.parent.mkdir(parents=True)
        self.blob.write_text("isi lampiran", encoding="utf-8")

    def file_row(self, **extra):
        values = {"name": "catatan.txt", "mime_type": "text/plain", "size": 12, "storage_path": "chat-uploads/u1/catatan.txt", "status": "stored", "expires_at": "2099-01-01T00:00:00.000000+00:00"}
        return db.insert("chat_files", {**values, **extra})["id"]

    def test_stored_file_is_served_with_its_mime_type_and_safe_headers(self):
        response = self.client.get(f"/api/chat-files/{self.file_row()}/content")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.content, "isi lampiran".encode())
        self.assertTrue(response.headers["content-type"].startswith("text/plain"))
        self.assertEqual(response.headers["x-content-type-options"], "nosniff")
        self.assertEqual(response.headers["content-security-policy"], "sandbox")

    def test_unknown_id_is_404(self):
        self.assertEqual(self.client.get("/api/chat-files/tidak-ada/content").status_code, 404)

    def test_expired_deleted_or_missing_blob_is_410(self):
        for status in ("expired", "deleted"):
            self.assertEqual(self.client.get(f"/api/chat-files/{self.file_row(status=status)}/content").status_code, 410)
        self.assertEqual(self.client.get(f"/api/chat-files/{self.file_row(storage_path=None)}/content").status_code, 410)
        self.blob.unlink()
        response = self.client.get(f"/api/chat-files/{self.file_row()}/content")
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (410, "file_expired"))

    def test_storage_path_escaping_the_files_folder_is_rejected(self):
        outside = Path(self.tmp.name).parent / "di-luar.txt"
        outside.write_text("rahasia")
        self.addCleanup(outside.unlink)
        self.assertEqual(self.client.get(f"/api/chat-files/{self.file_row(storage_path='../di-luar.txt')}/content").status_code, 404)


class SearchArchivedTests(unittest.TestCase):
    def test_results_carry_the_archived_flag(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        client = TestClient(main.app)
        live = db.insert("conversations", {"title": "aktif"})["id"]
        old = db.insert("conversations", {"title": "lama", "archived": 1})["id"]
        for cid in (live, old):
            db.insert("messages", {"conversation_id": cid, "role": "user", "content": "kata kunci unik zebra"})
        flags = {row["conversation_id"]: row["archived"] for row in client.get("/api/search", params={"q": "zebra"}).json()["results"]}
        self.assertEqual(flags, {live: False, old: True})


if __name__ == "__main__":
    unittest.main()
