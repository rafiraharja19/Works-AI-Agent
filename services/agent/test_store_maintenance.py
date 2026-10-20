"""Fase 1b: backup database dan penyapu blob yatim."""

import os
import sqlite3
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

from store import db
from store.maintenance import backup_database, sweep_orphan_blobs


class MaintenanceTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = mock.patch.dict(os.environ, {"WORKS_FILES_DIR": str(Path(self.tmp.name) / "files")})
        patcher.start()
        self.addCleanup(patcher.stop)
        db.reset(":memory:")
        self.addCleanup(db.reset, ":memory:")
        self.files = Path(self.tmp.name) / "files"

    def blob(self, relative: str, age_seconds: float = 7200) -> Path:
        path = self.files / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"x")
        old = time.time() - age_seconds
        os.utime(path, (old, old))
        return path

    def test_backup_is_openable_and_consistent(self) -> None:
        conversation = db.insert("conversations", {"title": "halo"})
        target = backup_database(Path(self.tmp.name) / "out" / "backup.db")
        copy = sqlite3.connect(target)
        self.addCleanup(copy.close)
        self.assertEqual(copy.execute("PRAGMA integrity_check").fetchone()[0], "ok")
        self.assertEqual(copy.execute("SELECT title FROM conversations WHERE id = ?", (conversation["id"],)).fetchone()[0], "halo")

    def test_backup_refuses_to_overwrite(self) -> None:
        target = backup_database(Path(self.tmp.name) / "b.db")
        with self.assertRaises(FileExistsError):
            backup_database(target)

    def test_sweeps_only_unreferenced_old_blobs(self) -> None:
        conversation = db.insert("conversations", {})
        cid = conversation["id"]
        kept_upload = self.blob(f"chat-uploads/{cid}/kept")
        db.insert("chat_files", {"id": "f1", "conversation_id": cid, "name": "a", "size": 1, "storage_path": f"chat-uploads/{cid}/kept", "expires_at": db.now_iso(3600)})
        orphan_upload = self.blob(f"chat-uploads/{cid}/orphan")
        fresh_orphan = self.blob(f"chat-uploads/{cid}/fresh", age_seconds=10)
        kept_image = self.blob(f"ai-generated/{cid}/a.png")
        dead_image = self.blob("ai-generated/percakapan-terhapus/a.png")
        incognito = self.blob("ai-generated/incognito/a.png")

        self.assertEqual(sweep_orphan_blobs(), 2)
        self.assertTrue(kept_upload.exists() and kept_image.exists() and fresh_orphan.exists() and incognito.exists())
        self.assertFalse(orphan_upload.exists() or dead_image.exists())
        self.assertFalse(dead_image.parent.exists())

    def test_deleted_status_rows_do_not_protect_blobs(self) -> None:
        cid = db.insert("conversations", {})["id"]
        path = self.blob(f"chat-uploads/{cid}/gone")
        db.insert("chat_files", {"id": "f2", "conversation_id": cid, "name": "a", "size": 1, "status": "deleted", "storage_path": f"chat-uploads/{cid}/gone", "expires_at": db.now_iso(3600)})
        self.assertEqual(sweep_orphan_blobs(), 1)
        self.assertFalse(path.exists())

    def test_missing_folders_are_fine(self) -> None:
        self.assertEqual(sweep_orphan_blobs(), 0)


if __name__ == "__main__":
    unittest.main()
