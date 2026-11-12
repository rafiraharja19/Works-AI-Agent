"""Fase 21.7-2 (G-10, G-11, G-17, G-20, G-21, G-24 docstring, E-15, E-22): penyimpanan dan pembersihan tidak menyentuh di luar wadahnya, URI SQLite aman, audit pasca-aksi tidak mengubah sukses jadi galat, blob ditulis atomik, mode kompresi di-cache."""

import asyncio
import inspect
import json
import os
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import chat_files
import tool_compression
from routers import approvals, backups
from routers import retention as retention_router
from store import audit, db, retention, skill_requests


class DbCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()


class ContainerTests(DbCase):
    def test_pruning_never_removes_a_folder_outside_the_skill_requests_dir(self):  # G-10
        data = self.root / "data"
        victim = self.root / "milik-pengguna" / "calon"
        victim.mkdir(parents=True)
        (victim / "penting.txt").write_text("jangan hapus", encoding="utf-8")
        inside = data / "skill-requests" / "r1" / "calon"
        inside.mkdir(parents=True)
        for ident, folder in (("a", victim), ("b", inside)):
            db.execute("INSERT INTO skill_requests (name, kind, status, folder, updated_at) VALUES (?, 'create', 'selesai', ?, '2000-01-01T00:00:00')", (f"n-{ident}", str(folder)))
        with mock.patch.object(db, "data_dir", return_value=data):
            retention._prune_skill_requests("2001-01-01T00:00:00")
        self.assertTrue((victim / "penting.txt").is_file())
        self.assertFalse((data / "skill-requests" / "r1").exists())


class UriTests(DbCase):
    def test_a_database_path_with_special_characters_opens_read_only(self):  # G-11
        folder = self.root / "Ali#1 x%41"
        folder.mkdir()
        path = folder / "a.db"
        conn = sqlite3.connect(path)
        conn.execute("CREATE TABLE t (x)")
        conn.commit()
        conn.close()
        probe = sqlite3.connect(db.readonly_uri(path), uri=True)
        self.addCleanup(probe.close)
        self.assertEqual(probe.execute("SELECT count(*) FROM t").fetchone()[0], 0)
        with self.assertRaises(sqlite3.OperationalError):
            probe.execute("INSERT INTO t VALUES (1)")


class AuditTests(DbCase):
    def test_oversized_detail_is_still_valid_json(self):  # G-20
        audit.record("x", "admin", "approved", detail={"isi": "a" * 20000})
        stored = db.row("SELECT detail FROM audit_log ORDER BY id DESC LIMIT 1")["detail"]
        self.assertIsInstance(json.loads(stored), (dict, list))

    def test_unserializable_detail_does_not_raise(self):
        loop: dict = {}
        loop["diri"] = loop
        audit.record("x", "admin", "approved", detail=loop)
        self.assertEqual(db.scalar("SELECT count(*) FROM audit_log WHERE tool = 'x'"), 1)

    def test_record_quietly_swallows_failures(self):  # G-17
        with mock.patch.object(audit, "record", side_effect=RuntimeError("audit rusak")):
            audit.record_quietly("x", "admin", "approved")

    def test_a_backup_deleted_for_real_is_not_reported_as_an_error_when_audit_fails(self):
        folder = self.root / "backups"
        folder.mkdir()
        (folder / "works-20260101-000000.zip").write_bytes(b"x")
        with mock.patch.object(backups, "backups_dir", return_value=folder), mock.patch.object(audit, "record", side_effect=RuntimeError("audit rusak")):
            self.assertTrue(backups.delete_backup("works-20260101-000000.zip"))
        self.assertFalse((folder / "works-20260101-000000.zip").exists())

    def test_settings_routes_use_the_quiet_audit(self):
        for module in (approvals, retention_router):
            source = inspect.getsource(module)
            self.assertNotIn("asyncio.to_thread(audit.record,", source, module.__name__)


class InsertTests(unittest.TestCase):
    def test_insert_has_no_dead_or_replace_flag(self):  # G-21
        self.assertNotIn("or_replace", inspect.signature(db.insert).parameters)


class BlobTests(DbCase):
    def test_a_failed_write_leaves_no_partial_blob_behind(self):  # E-15
        files = self.root / "files"
        with mock.patch.dict(os.environ, {"WORKS_FILES_DIR": str(files)}):
            real = os.replace
            with mock.patch.object(os, "replace", side_effect=OSError("disk penuh")):
                with self.assertRaises(OSError):
                    chat_files._write_blob("chat/c1/f1", b"isi")
            self.assertFalse(chat_files.blob_path("chat/c1/f1").exists())
            leftovers = [p for p in (files).rglob("*") if p.is_file()]
            self.assertEqual(leftovers, [])
            chat_files._write_blob("chat/c1/f1", b"isi")
            self.assertEqual(chat_files.blob_path("chat/c1/f1").read_bytes(), b"isi")


class ModeCacheTests(DbCase):
    def test_the_mode_is_cached_between_tool_calls_and_set_mode_invalidates(self):  # E-22
        tool_compression._mode_cache.clear()
        real = db.row
        with mock.patch.object(db, "row", side_effect=real) as spy:
            for _ in range(5):
                tool_compression.get_mode()
            self.assertEqual(spy.call_count, 1)
            tool_compression.set_mode("shadow")
            self.assertEqual(tool_compression.get_mode(), "shadow")


if __name__ == "__main__":
    unittest.main()
