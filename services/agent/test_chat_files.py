"""Tes penyimpanan lampiran chat (chat_files.py): blob di disk sementara + metadata di SQLite :memory:. Tanpa jaringan."""

import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import chat_files
from chat_files import link_files_to_message, store_chat_files
from store import db


class ChatFilesTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.data_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.data_dir.cleanup)
        patcher = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": self.data_dir.name, "WORKS_FILES_DIR": ""})
        patcher.start()
        self.addCleanup(patcher.stop)
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.cid = db.insert("conversations", {})["id"]
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def candidate(self, name: str, size: int, content: bytes | None = None) -> dict:
        path = Path(self.tmp.name) / f"{name}-{size}"
        path.write_bytes(content if content is not None else b"x" * size)
        return {"name": name, "mime_type": "application/pdf", "path": str(path)}

    def blobs(self) -> list[Path]:
        root = Path(self.data_dir.name) / "files"
        return [p for p in root.rglob("*") if p.is_file()] if root.exists() else []


class StoreChatFilesTests(ChatFilesTestCase):
    def test_stores_small_file_on_disk_with_metadata(self) -> None:
        out = store_chat_files("u1", self.cid, [self.candidate("a.pdf", 1000)])
        self.assertTrue(out[0]["stored"] and out[0]["file_id"])
        self.assertEqual(out[0]["size"], 1000)
        row = db.row("SELECT * FROM chat_files WHERE id = ?", (out[0]["file_id"],))
        self.assertEqual(row["storage_path"], f"chat-uploads/{self.cid}/{out[0]['file_id']}")
        self.assertEqual((row["conversation_id"], row["status"], row["size"]), (self.cid, "stored", 1000))
        self.assertEqual(len(row["content_hash"]), 64)
        self.assertEqual(chat_files.read_blob(row["storage_path"]), b"x" * 1000)
        self.assertEqual(len(self.blobs()), 1)
        self.assertGreater(row["expires_at"], db.now_iso(6 * 86400))

    def test_skips_over_store_limit(self) -> None:
        out = store_chat_files("u1", self.cid, [self.candidate("big.pdf", chat_files.store_max_bytes() + 1)])
        self.assertFalse(out[0]["stored"])
        self.assertGreater(out[0]["size"], 0)
        self.assertEqual((self.blobs(), db.scalar("SELECT count(*) FROM chat_files")), ([], 0))

    def test_quota_blocks_when_full(self) -> None:
        db.insert("chat_files", {"name": "lama", "size": chat_files.quota_bytes() - 500, "expires_at": db.now_iso(60)})
        out = store_chat_files("u1", self.cid, [self.candidate("a.pdf", 1000)])
        self.assertFalse(out[0]["stored"])
        self.assertEqual(self.blobs(), [])

    def test_quota_ignores_expired_and_deleted_rows(self) -> None:
        for status in ("expired", "deleted"):
            db.insert("chat_files", {"name": status, "size": chat_files.quota_bytes(), "status": status, "expires_at": db.now_iso(60)})
        self.assertTrue(store_chat_files("u1", self.cid, [self.candidate("a.pdf", 1000)])[0]["stored"])

    def test_quota_counts_within_same_message(self) -> None:
        with mock.patch.dict(os.environ, {"CHAT_FILES_QUOTA_MB": "0.001"}):  # ~1048 byte
            out = store_chat_files("u1", self.cid, [self.candidate("a", 600), self.candidate("b", 600)])
        self.assertEqual([item["stored"] for item in out], [True, False])

    def test_metadata_failure_removes_orphan_blob_and_does_not_raise(self) -> None:
        with mock.patch.object(chat_files.db, "insert", side_effect=RuntimeError("insert gagal")):
            out = store_chat_files("u1", self.cid, [self.candidate("a.pdf", 1000)])
        self.assertFalse(out[0]["stored"])
        self.assertEqual(self.blobs(), [])

    def test_unknown_conversation_is_skipped_without_orphan_blob(self) -> None:
        out = store_chat_files("u1", "tidak-ada", [self.candidate("a.pdf", 1000)])
        self.assertFalse(out[0]["stored"])
        self.assertEqual((self.blobs(), db.scalar("SELECT count(*) FROM chat_files")), ([], 0))

    def test_missing_file_is_skipped(self) -> None:
        out = store_chat_files("u1", self.cid, [{"name": "x", "mime_type": None, "path": "/tidak/ada"}])
        self.assertFalse(out[0]["stored"])
        self.assertEqual(out[0]["size"], 0)

    def test_empty_file_is_not_stored_and_order_is_preserved(self) -> None:
        out = store_chat_files("u1", self.cid, [self.candidate("kosong", 0, b""), self.candidate("isi", 5)])
        self.assertEqual([(item["name"], item["stored"]) for item in out], [("kosong", False), ("isi", True)])

    def test_on_stored_hook_gets_entry_and_bytes_and_its_failure_is_soft(self) -> None:
        seen = []
        out = store_chat_files("u1", self.cid, [self.candidate("a", 3, b"abc")], on_stored=lambda entry, data: seen.append((entry["file_id"], data)))
        self.assertEqual(seen, [(out[0]["file_id"], b"abc")])
        out = store_chat_files("u1", self.cid, [self.candidate("b", 3, b"abc")], on_stored=lambda *_: 1 / 0)
        self.assertTrue(out[0]["stored"])


class LinkAndBlobTests(ChatFilesTestCase):
    def test_link_files_updates_only_stored(self) -> None:
        message = db.insert("messages", {"conversation_id": self.cid, "role": "user", "content": "x"})["id"]
        out = store_chat_files("u1", self.cid, [self.candidate("a", 10), self.candidate("b", 10)])
        link_files_to_message([{"file_id": out[0]["file_id"]}, {"name": "tanpa-id"}], message)
        linked = {r["id"]: r["message_id"] for r in db.rows("SELECT id, message_id FROM chat_files")}
        self.assertEqual(linked, {out[0]["file_id"]: message, out[1]["file_id"]: None})
        link_files_to_message([{"name": "x"}], message)  # tanpa file_id: tidak ada query

    def test_deleting_message_keeps_file_row_unlinked(self) -> None:
        message = db.insert("messages", {"conversation_id": self.cid, "role": "user", "content": "x"})["id"]
        out = store_chat_files("u1", self.cid, [self.candidate("a", 10)])
        link_files_to_message(out, message)
        db.execute("DELETE FROM messages WHERE id = ?", (message,))
        self.assertIsNone(db.row("SELECT message_id FROM chat_files")["message_id"])

    def test_blob_path_rejects_traversal(self) -> None:
        for bad in ("../luar", "chat-uploads/../../luar", "/etc/passwd", "C:/Windows/win.ini"):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                chat_files.blob_path(bad)

    def test_remove_blob_is_idempotent(self) -> None:
        out = store_chat_files("u1", self.cid, [self.candidate("a", 10)])
        path = db.row("SELECT storage_path FROM chat_files")["storage_path"]
        chat_files.remove_blob(path)
        chat_files.remove_blob(path)
        self.assertEqual(self.blobs(), [])
        self.assertTrue(out[0]["stored"])

    def test_retention_env(self) -> None:
        with mock.patch.dict(os.environ, {"CHAT_FILE_RETENTION_DAYS": "0"}):
            self.assertGreater(int(chat_files._expires_at()[:4]), 2100)  # tanpa kedaluwarsa = jauh di depan
        with mock.patch.dict(os.environ, {"CHAT_FILE_RETENTION_DAYS": "abc"}):
            self.assertEqual(chat_files.retention_days(), 7)


if __name__ == "__main__":
    unittest.main()
