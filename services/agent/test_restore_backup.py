"""Pemulihan backup (Fase 8e): menimpa database aktif dengan aman, menjaga API key, dan menolak backup yang tidak layak."""

import os
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import main
from store import db, migrate
from store.maintenance import RestoreError, backup_database, restore_database
from test_migration_upgrade import build_v1_database


class FileDbCase(unittest.TestCase):
    """Database berkas sungguhan (backup API SQLite butuh koneksi bukan :memory:)."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        patcher = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": str(self.root)})
        patcher.start()
        self.addCleanup(patcher.stop)
        db.reset(str(self.root / "works.db"))
        self.addCleanup(db.close)

    def titles(self):
        return sorted(row["title"] for row in db.rows("SELECT title FROM conversations"))

    def add_secret(self, name="gemini_api_key", cipher="cipher-lokal"):
        db.execute("INSERT OR REPLACE INTO secrets (name, ciphertext, last4, created_at, updated_at) VALUES (?, ?, 'abcd', 'n', 'n')", (name, cipher))


class RestoreDatabaseTests(FileDbCase):
    def test_restore_brings_back_old_data_and_saves_a_safety_copy_of_the_current_state(self):
        db.insert("conversations", {"title": "lama"})
        backup = backup_database(self.root / "b.db")
        db.execute("DELETE FROM conversations")
        db.insert("conversations", {"title": "baru setelah backup"})
        summary = restore_database(backup, self.root / "safety.db")
        self.assertEqual(self.titles(), ["lama"])
        self.assertEqual(summary["conversations"], 1)
        safety = sqlite3.connect(str(self.root / "safety.db"))
        try:
            self.assertEqual([r[0] for r in safety.execute("SELECT title FROM conversations")], ["baru setelah backup"])  # keadaan sebelum pemulihan
        finally:
            safety.close()

    def test_api_keys_of_this_computer_survive_a_restore(self):
        self.add_secret(cipher="sebelum")
        backup = backup_database(self.root / "b.db")  # backup tidak membawa rahasia
        self.add_secret(cipher="kunci-terbaru")
        restore_database(backup, self.root / "safety.db")
        self.assertEqual(db.scalar("SELECT ciphertext FROM secrets WHERE name = 'gemini_api_key'"), "kunci-terbaru")

    def test_failed_migration_leaves_data_and_secrets_untouched(self):
        # AB-11-04: skema backup dinaikkan pada salinan dulu; gagal = tidak ada yang berubah di database aktif.
        self.add_secret(cipher="kunci-terbaru")
        db.insert("conversations", {"title": "aktif"})
        backup = backup_database(self.root / "b.db")
        db.insert("conversations", {"title": "setelah backup"})
        with mock.patch.object(migrate, "migrate", side_effect=RuntimeError("migrasi rusak")):
            with self.assertRaises(RestoreError):
                restore_database(backup, self.root / "safety.db")
        self.assertEqual(self.titles(), ["aktif", "setelah backup"])
        self.assertEqual(db.scalar("SELECT ciphertext FROM secrets WHERE name = 'gemini_api_key'"), "kunci-terbaru")
        self.assertFalse((self.root / "safety.db").exists())  # belum menyentuh apa pun

    def test_connection_stays_healthy_and_full_text_search_works_after_restore(self):
        cid = db.insert("conversations", {"title": "c"})["id"]
        db.insert("messages", {"conversation_id": cid, "role": "user", "content": "kata unik zebra"})
        backup = backup_database(self.root / "b.db")
        db.execute("DELETE FROM conversations")
        restore_database(backup, self.root / "safety.db")
        conn = db.connection()
        self.assertEqual(conn.execute("PRAGMA integrity_check").fetchone()[0], "ok")
        self.assertEqual(conn.execute("PRAGMA journal_mode").fetchone()[0].lower(), "wal")
        self.assertEqual(conn.execute("PRAGMA foreign_key_check").fetchall(), [])
        from store import search

        self.assertEqual(len(search.search_messages("zebra")), 1)
        db.insert("conversations", {"title": "masih bisa menulis"})  # koneksi bersama tetap dapat dipakai

    def test_old_backup_is_migrated_forward_without_losing_rows(self):
        old = self.root / "old.db"
        build_v1_database(old, conversations=2, messages_per_conversation=3)
        db.insert("conversations", {"title": "akan tertimpa"})
        summary = restore_database(old, self.root / "safety.db")
        self.assertEqual((summary["conversations"], summary["messages"]), (2, 6))
        self.assertEqual(migrate.current_version(db.connection()), migrate.latest_version())
        self.assertEqual(db.scalar("SELECT count(*) FROM agent_tasks"), 0)  # tabel migrasi baru ada


class RestoreRejectionTests(FileDbCase):
    def assert_rejected_and_untouched(self, path, message):
        db.insert("conversations", {"title": "harus tetap"})
        with self.assertRaisesRegex(RestoreError, message):
            restore_database(path, self.root / "safety.db")
        self.assertEqual(self.titles(), ["harus tetap"])
        self.assertFalse((self.root / "safety.db").exists())  # ditolak sebelum menyentuh apa pun

    def test_missing_file(self):
        self.assert_rejected_and_untouched(self.root / "tidak-ada.db", "not found")

    def test_not_a_database(self):
        junk = self.root / "junk.db"
        junk.write_bytes(b"ini bukan sqlite" * 100)
        self.assert_rejected_and_untouched(junk, "not a valid database")

    def test_database_without_works_schema(self):
        other = self.root / "other.db"
        conn = sqlite3.connect(str(other))
        conn.execute("CREATE TABLE x (a)")
        conn.close()
        self.assert_rejected_and_untouched(other, "not a Works backup")

    def test_backup_from_a_newer_app_version(self):
        newer = backup_database(self.root / "newer.db")
        conn = sqlite3.connect(str(newer))
        conn.execute(f"PRAGMA user_version = {migrate.latest_version() + 5}")
        conn.close()
        self.assert_rejected_and_untouched(newer, "newer version of Works")


class RestoreEndpointTests(FileDbCase):
    def setUp(self):
        super().setUp()
        self.client = TestClient(main.app)

    def make_backup(self):
        return self.client.post("/api/backups").json()["backup"]["name"]

    def test_requires_explicit_confirmation(self):
        name = self.make_backup()
        response = self.client.post(f"/api/backups/{name}/restore", json={"confirm": "ya"})
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (400, "confirm_required"))
        self.assertEqual(self.client.post(f"/api/backups/{name}/restore", json={}).status_code, 422)

    def test_unknown_or_path_like_names_are_404(self):
        self.assertEqual(self.client.post("/api/backups/works-20260101-000000.db/restore", json={"confirm": "restore"}).status_code, 404)
        self.assertEqual(self.client.post("/api/backups/..%2Fworks.db/restore", json={"confirm": "restore"}).status_code, 404)
        self.assertEqual(self.client.post("/api/backups/works.db/restore", json={"confirm": "restore"}).status_code, 404)

    def test_restore_returns_summary_lists_the_safety_copy_and_audits(self):
        db.insert("conversations", {"title": "dari backup"})
        name = self.make_backup()
        db.execute("DELETE FROM conversations")
        body = self.client.post(f"/api/backups/{name}/restore", json={"confirm": "restore"}).json()
        self.assertEqual((body["conversations"], body["restart_recommended"]), (1, True))
        self.assertTrue(body["safety_copy"].endswith("-before-restore.zip"))
        names = [b["name"] for b in self.client.get("/api/backups").json()["backups"]]
        self.assertIn(body["safety_copy"], names)  # salinan pengaman muncul di daftar dan bisa dipulihkan balik
        self.assertEqual(self.titles(), ["dari backup"])
        self.assertIn("backup", [row["tool"] for row in db.rows("SELECT tool FROM audit_log")])

    def test_restoring_the_safety_copy_undoes_a_restore(self):
        db.insert("conversations", {"title": "versi A"})
        name = self.make_backup()
        db.execute("DELETE FROM conversations")
        db.insert("conversations", {"title": "versi B"})
        safety = self.client.post(f"/api/backups/{name}/restore", json={"confirm": "restore"}).json()["safety_copy"]
        self.assertEqual(self.titles(), ["versi A"])
        self.client.post(f"/api/backups/{safety}/restore", json={"confirm": "restore"})
        self.assertEqual(self.titles(), ["versi B"])

    def test_refused_while_a_task_is_running(self):
        name = self.make_backup()
        running = mock.Mock(finished=False)
        with mock.patch.dict(main.app.dependency_overrides, {}), mock.patch("routers.backups.run_manager") as manager:
            manager.runs = {"t1": running}
            response = self.client.post(f"/api/backups/{name}/restore", json={"confirm": "restore"})
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (409, "tasks_running"))

    def test_corrupt_backup_is_a_clear_400_and_data_is_untouched(self):
        db.insert("conversations", {"title": "aman"})
        name = self.make_backup()
        (self.root / "backups" / name).write_bytes(b"rusak" * 200)
        response = self.client.post(f"/api/backups/{name}/restore", json={"confirm": "restore"})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.titles(), ["aman"])


class StagedSkillViewTests(unittest.TestCase):
    def setUp(self):
        from test_skills import write_skill

        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = mock.patch.dict(os.environ, {"WORKS_SKILLS_DIR": str(Path(self.tmp.name) / "skills")})
        patcher.start()
        self.addCleanup(patcher.stop)
        import skills_store

        self.skills = skills_store
        src = Path(self.tmp.name) / "src"
        src.mkdir()
        self.skills.stage(write_skill(src, name="ringkas-rapat", files={"scripts/helper.py": "print('x')"}), source="folder")
        self.client = TestClient(main.app)

    def test_proposal_view_shows_what_will_be_installed(self):
        body = self.client.get("/api/skill-proposals/ringkas-rapat").json()
        self.assertEqual((body["name"], body["kind"]), ("ringkas-rapat", "new"))
        self.assertIn("Lakukan hal pertama", body["content"])
        self.assertEqual({f["path"] for f in body["files"]}, {"SKILL.md", "scripts/helper.py"})

    def test_unknown_proposal_is_404_and_approved_one_is_gone(self):
        self.assertEqual(self.client.get("/api/skill-proposals/tidak-ada").status_code, 404)
        self.skills.approve("ringkas-rapat")
        self.assertEqual(self.client.get("/api/skill-proposals/ringkas-rapat").status_code, 404)


class BundleBackupTests(FileDbCase):
    """12.0: backup lengkap = database + files/ ; lampiran ikut pulih."""

    def write_file(self, rel: str, data: bytes) -> Path:
        path = db.files_dir() / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        return path

    def test_zip_backup_restores_attachments_deleted_after_the_backup(self):
        import zipfile

        from store.bundle import create_bundle, restore_bundle

        db.insert("conversations", {"title": "ada lampiran"})
        keep = self.write_file("chat-uploads/a.bin", b"isi-a")
        bundle = create_bundle(self.root / "b.zip")
        with zipfile.ZipFile(bundle) as archive:
            self.assertEqual(sorted(archive.namelist()), ["files/chat-uploads/a.bin", "works.db"])
            self.assertTrue(all(i.compress_type == zipfile.ZIP_STORED for i in archive.infolist()))
        keep.unlink()
        self.write_file("ai-generated/x/baru.png", b"tidak ada di backup")
        db.execute("DELETE FROM conversations")
        summary = restore_bundle(bundle, self.root / "safety.zip")
        self.assertEqual(summary["files_restored"], 1)
        self.assertEqual(keep.read_bytes(), b"isi-a")
        self.assertFalse((db.files_dir() / "ai-generated" / "x" / "baru.png").exists())
        self.assertEqual(self.titles(), ["ada lampiran"])
        with zipfile.ZipFile(self.root / "safety.zip") as safety:  # keadaan SEBELUM pulih ikut diselamatkan, termasuk file-nya
            self.assertIn("files/ai-generated/x/baru.png", safety.namelist())

    def test_unsafe_or_foreign_zip_is_rejected_before_touching_anything(self):
        import zipfile

        from store.bundle import restore_bundle

        db.insert("conversations", {"title": "aman"})
        keep = self.write_file("chat-uploads/a.bin", b"x")
        # AB-11-01: huruf drive di bagian kedua, alur data NTFS, dan segmen kosong/titik juga ditolak.
        for label, name in (
            ("traversal", "files/../../evil.txt"), ("asing", "readme.txt"), ("mutlak", "/files/x"),
            ("drive", "files/C:/Windows/evil.txt"), ("ads", "files/a.txt:evil"), ("kosong", "files//x"), ("titik", "files/./x"),
        ):
            with self.subTest(label):
                bad = self.root / f"{label}.zip"
                with zipfile.ZipFile(bad, "w") as archive:
                    archive.writestr("works.db", b"x")
                    archive.writestr(name, b"jahat")
                with self.assertRaises(RestoreError):
                    restore_bundle(bad, self.root / "s.zip")
        self.assertFalse((self.root / "s.zip").exists())
        self.assertEqual(self.titles(), ["aman"])
        self.assertTrue(keep.exists())

    def test_api_creates_zip_and_restores_files_through_the_endpoint(self):
        client = TestClient(main.app)
        db.insert("conversations", {"title": "via api"})
        keep = self.write_file("chat-uploads/z.bin", b"zzz")
        name = client.post("/api/backups").json()["backup"]["name"]
        self.assertTrue(name.endswith(".zip"))
        keep.unlink()
        body = client.post(f"/api/backups/{name}/restore", json={"confirm": "restore"}).json()
        self.assertEqual(body["files_restored"], 1)
        self.assertEqual(keep.read_bytes(), b"zzz")

    def test_old_db_backups_still_restore_without_touching_files(self):
        keep = self.write_file("chat-uploads/a.bin", b"tetap")
        db.insert("conversations", {"title": "lama"})
        old = backup_database(self.root / "backups" / "works-20260101-000000.db")
        db.execute("DELETE FROM conversations")
        client = TestClient(main.app)
        body = client.post(f"/api/backups/{old.name}/restore", json={"confirm": "restore"}).json()
        self.assertTrue(body["safety_copy"].endswith("-before-restore.db"))
        self.assertEqual(self.titles(), ["lama"])
        self.assertEqual(keep.read_bytes(), b"tetap")


class BackupNamePatternTests(unittest.TestCase):
    def test_accepts_regular_numbered_and_safety_names_only(self):
        from routers.backups import NAME_PATTERN

        for ok in ("works-20261021-010203.zip", "works-20261021-010203-before-restore.zip", "works-20261021-010203-pre-migrate-v17.db", "works-20261021-010203.db", "works-20261021-010203-2.db", "works-20261021-010203-before-restore.db", "works-20261021-010203-2-before-restore.db"):
            self.assertTrue(NAME_PATTERN.match(ok), ok)
        for bad in ("works.db", "../works-20261021-010203.db", "works-20261021-010203-evil.db", "works-20261021-010203.db.bak"):
            self.assertFalse(NAME_PATTERN.match(bad), bad)


if __name__ == "__main__":
    unittest.main()
