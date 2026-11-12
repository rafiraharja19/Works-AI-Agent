"""T16-19: database rusak tidak mematikan backend tanpa pesan; pemulihan dari backup dengan rahasia yang diselamatkan."""

import os
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import main
import secret_store
from store import db
from store import recovery


def damage(path: Path) -> None:
    """Rusak seperti kasus nyata: isi tengah berkas diganti sampah, kepala SQLite dirusak."""
    data = bytearray(path.read_bytes())
    data[:100] = b"\x00" * 100
    path.write_bytes(bytes(data))


class Case(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)  # lifespan membuka supervisor.log di folder data
        self.addCleanup(self.tmp.cleanup)
        self.data = Path(self.tmp.name)
        env = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": str(self.data), "WORKS_DB_PATH": ""})
        env.start()
        self.addCleanup(env.stop)
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, secret_store.WindowsCredentialBackend())
        secret_store._cache.clear()
        self.addCleanup(secret_store._cache.clear)
        self.addCleanup(db.close)
        db.reset(str(self.data / "works.db"))
        db.insert("conversations", {"title": "penting"})
        (self.data / "backups").mkdir()
        self.backup = self.data / "backups" / "works-20260101-000000.db"
        db.connection().execute("VACUUM INTO ?", (str(self.backup),))
        from store.maintenance import _strip_secrets

        _strip_secrets(self.backup)
        secret_store.put("gemini_api_key", "AIza-uji-0123456789abcdef")
        db.connection().execute("PRAGMA wal_checkpoint(TRUNCATE)")
        db.close()


class DetectionTests(Case):
    def test_damage_markers_and_other_errors(self):
        self.assertTrue(recovery.is_damage(sqlite3.DatabaseError("database disk image is malformed")))
        self.assertTrue(recovery.is_damage(sqlite3.DatabaseError("file is not a database")))
        self.assertFalse(recovery.is_damage(sqlite3.OperationalError("database is locked")))
        self.assertFalse(recovery.is_damage(RuntimeError("malformed")))

    def test_opening_a_damaged_file_raises_damage_and_releases_the_handle(self):
        damage(self.data / "works.db")
        with self.assertRaises(sqlite3.DatabaseError) as ctx:
            db.reset(str(self.data / "works.db"))
        self.assertTrue(recovery.is_damage(ctx.exception))
        (self.data / "works.db").rename(self.data / "pindah.db")  # gagal di Windows bila pegangan masih terbuka


class BackupTests(Case):
    def test_only_healthy_non_empty_backups_newest_first(self):
        folder = self.data / "backups"
        (folder / "works-20260301-000000.db").write_bytes(b"")
        (folder / "works-20260201-000000.db").write_bytes(b"bukan sqlite" * 50)
        newer = folder / "works-20260102-000000.db"
        newer.write_bytes(self.backup.read_bytes())
        self.assertEqual([p.name for p in recovery.usable_backups()], [newer.name, self.backup.name])


class ZipBackupTests(Case):
    def zip_of(self, db_file: Path, name: str) -> Path:
        import zipfile

        target = self.data / "backups" / name
        with zipfile.ZipFile(target, "w") as archive:
            archive.write(db_file, "works.db")
        return target

    def test_a_zip_bundle_is_a_usable_backup_and_restores(self):
        newer = self.zip_of(self.backup, "works-20260105-000000.zip")
        self.assertEqual([p.name for p in recovery.usable_backups()], [newer.name, self.backup.name])
        self.backup.unlink()  # hanya bundel zip yang tersisa
        damage(self.data / "works.db")
        summary = recovery.restore_latest()
        self.assertEqual(summary["restored_from"], newer.name)
        db.reset(str(self.data / "works.db"))
        self.assertEqual(db.rows("SELECT title FROM conversations")[0]["title"], "penting")

    def test_a_zip_without_a_database_or_with_a_damaged_one_is_not_usable(self):
        import zipfile

        with zipfile.ZipFile(self.data / "backups" / "works-20260106-000000.zip", "w") as archive:
            archive.writestr("readme.txt", "bukan backup")
        with zipfile.ZipFile(self.data / "backups" / "works-20260107-000000.zip", "w") as archive:
            archive.writestr("works.db", b"bukan sqlite" * 50)
        self.assertEqual([p.name for p in recovery.usable_backups()], [self.backup.name])


class SalvageTests(Case):
    def test_secrets_are_recovered_from_raw_bytes_only_when_they_decrypt(self):
        raw = self.data / "works.db"
        damage(raw)
        names = recovery.salvage_secrets([raw])
        self.assertEqual(list(names), ["gemini_api_key"])
        self.assertEqual(secret_store.decrypt_text(names["gemini_api_key"]), "AIza-uji-0123456789abcdef")
        junk = self.data / "junk.bin"
        junk.write_bytes(b"gemini_api_key" + b"\x00" * 5 + b"gAAAA" + b"x" * 100)
        self.assertEqual(recovery.salvage_secrets([junk]), {})


class RestoreTests(Case):
    def test_restore_moves_the_damaged_files_aside_and_brings_back_data_and_secrets(self):
        main_file = self.data / "works.db"
        damage(main_file)
        summary = recovery.restore_latest()
        self.assertEqual(summary["restored_from"], self.backup.name)
        self.assertEqual(summary["secrets_restored"], ["gemini_api_key"])
        self.assertTrue(any(name.startswith("works.db.korup-") for name in summary["quarantined"]))
        self.assertTrue(any(p.name.startswith("works.db.korup-") for p in self.data.iterdir()))
        db.reset(str(main_file))
        self.assertEqual(db.rows("SELECT title FROM conversations")[0]["title"], "penting")
        secret_store._cache.clear()
        self.assertEqual(secret_store.get("gemini_api_key"), "AIza-uji-0123456789abcdef")

    def test_restore_without_a_healthy_backup_changes_nothing(self):
        for path in (self.data / "backups").iterdir():
            path.unlink()
        damage(self.data / "works.db")
        before = (self.data / "works.db").read_bytes()
        with self.assertRaises(recovery.RecoveryError):
            recovery.restore_latest()
        self.assertEqual((self.data / "works.db").read_bytes(), before)


class BackendModeTests(Case):
    def test_backend_stays_alive_in_locked_mode_and_can_restore(self):
        damage(self.data / "works.db")
        with TestClient(main.app) as client:
            health = client.get("/health").json()
            self.assertEqual((health["status"], health["code"]), ("blocked", "db_corrupt"))
            self.assertEqual(health["backups"], [self.backup.name])
            blocked = client.get("/api/conversations")
            self.assertEqual((blocked.status_code, blocked.json()["detail"]["code"]), (503, "db_corrupt"))
            status = client.get("/api/recovery").json()
            self.assertEqual((status["damaged"], status["newest"]), (True, self.backup.name))
            restored = client.post("/api/recovery/restore")
            self.assertEqual(restored.status_code, 200, restored.text)
            self.assertTrue(restored.json()["restart_required"])
        db.reset(str(self.data / "works.db"))
        self.assertEqual(db.rows("SELECT title FROM conversations")[0]["title"], "penting")

    def test_recovery_routes_refuse_when_the_database_is_fine(self):
        with TestClient(main.app) as client:
            self.assertEqual(client.get("/api/recovery").json()["damaged"], False)
            self.assertEqual(client.post("/api/recovery/restore").status_code, 409)


if __name__ == "__main__":
    unittest.main()
