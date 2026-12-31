"""Fase 1b: backup database dan penyapu blob yatim."""

import os
import sqlite3
import tempfile
import time
import unittest
import zipfile
from pathlib import Path
from unittest import mock

import storage_utils
from store import bundle, db
from store.maintenance import RestoreError, backup_database, linked, sweep_orphan_blobs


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


class LinkedFolderTests(unittest.TestCase):
    """Pembersih otomatis tidak boleh membaca, menghapus, atau merapikan apa pun di balik junction/symlink."""

    setUp = MaintenanceTests.setUp
    blob = MaintenanceTests.blob

    def link(self, relative: str) -> tuple[Path, list[Path]]:
        """Pasang tautan ``files/<relative>`` ke folder korban di luar folder data (junction di Windows: tanpa hak khusus)."""
        outside = Path(self.tmp.name) / "outside"
        victims = [outside / "photo.jpg", outside / "Holiday" / "photo.jpg", outside / "Holiday" / "empty"]
        victims[2].mkdir(parents=True)
        for path in victims[:2]:
            path.write_bytes(b"x")
            old = time.time() - 30 * 86400
            os.utime(path, (old, old))
        at = self.files / relative
        at.parent.mkdir(parents=True, exist_ok=True)
        if os.name == "nt":
            import _winapi
            _winapi.CreateJunction(str(outside), str(at))
        else:
            os.symlink(outside, at, target_is_directory=True)
        return at, victims

    def check(self, relative: str) -> None:
        at, victims = self.link(relative)
        orphans = [] if relative == "chat-uploads" else [self.blob("chat-uploads/c/orphan")]
        self.assertEqual(sweep_orphan_blobs(), len(orphans))
        self.assertEqual(storage_utils.purge_incognito_images(), 0)
        self.assertEqual([path for path in victims if not path.exists()], [])
        self.assertTrue(at.exists(), "the link itself must stay")
        self.assertFalse(any(path.exists() for path in orphans), "ordinary orphans are still cleaned")

    def test_chat_uploads_is_a_link(self) -> None:
        self.check("chat-uploads")

    def test_link_inside_chat_uploads(self) -> None:
        self.check("chat-uploads/c/linked")

    def test_ai_generated_is_a_link(self) -> None:
        self.check("ai-generated")

    def test_dead_conversation_folder_is_a_link(self) -> None:
        self.check("ai-generated/dead")

    def test_link_inside_dead_conversation_folder(self) -> None:
        self.check("ai-generated/dead/linked")

    def test_incognito_is_a_link(self) -> None:
        self.check("ai-generated/incognito")


class LinkedFolderBackupTests(unittest.TestCase):
    """Perilaku backup ZIP atas folder yang dipindahkan lewat junction; restore tidak pernah menyentuh isi tujuan tautan."""

    @unittest.skipUnless(os.name == "nt", "rglob tidak mengikuti symlink; perilaku yang diuji milik junction Windows")
    def test_backup_and_restore_through_junctions(self) -> None:
        import _winapi

        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        patcher = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": tmp.name, "WORKS_FILES_DIR": ""})
        patcher.start()
        self.addCleanup(patcher.stop)
        root = Path(tmp.name)
        db.reset(str(root / "works.db"))
        self.addCleanup(db.reset, ":memory:")
        files = db.files_dir()
        files.mkdir(parents=True, exist_ok=True)
        referenced = {"chat-uploads/c/a": b"attachment", "ai-generated/c/a.png": b"image"}
        for name in ("chat-uploads", "ai-generated"):
            (root / "moved" / name).mkdir(parents=True)
            _winapi.CreateJunction(str(root / "moved" / name), str(files / name))
        for relative, data in referenced.items():
            (files / relative).parent.mkdir(parents=True, exist_ok=True)
            (files / relative).write_bytes(data)
        (root / "moved" / "ai-generated" / "holiday.jpg").write_bytes(b"mine")

        def target() -> dict[str, bytes]:
            return {path.relative_to(root).as_posix(): path.read_bytes() for path in (root / "moved").rglob("*") if path.is_file()}

        before = target()
        archive = bundle.create_bundle(root / "backup.zip")
        with zipfile.ZipFile(archive) as made:
            self.assertEqual({name: made.read("files/" + name) for name in referenced}, referenced)

        # Selama junction masih terpasang, restore menolak sebelum menyentuh apa pun.
        with self.assertRaisesRegex(RestoreError, "unsafe path"):
            bundle.restore_bundle(archive, root / "safety.zip")
        self.assertTrue(linked(files / "chat-uploads") and linked(files / "ai-generated"))
        self.assertEqual(target(), before)

        # ZIP tanpa berkas di balik tautan lolos periksa: yang dibuang hanya tautannya.
        empty = root / "empty.zip"
        with zipfile.ZipFile(empty, "w") as made:
            made.write(backup_database(root / "empty.db"), "works.db")
        bundle.restore_bundle(empty, root / "safety.zip")
        self.assertFalse(os.path.lexists(files / "chat-uploads") or os.path.lexists(files / "ai-generated"))
        self.assertEqual(target(), before)

        # Tanpa tautan, ZIP pertama memulihkan lampiran dan gambar yang dirujuk.
        bundle.restore_bundle(archive, root / "safety-2.zip")
        self.assertEqual({name: (files / name).read_bytes() for name in referenced}, referenced)
        self.assertEqual(target(), before)


if __name__ == "__main__":
    unittest.main()
