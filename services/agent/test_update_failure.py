"""Pembaruan data yang gagal: satu cadangan saja, tidak menumpuk, dan sebabnya sampai ke layar pembuka."""

from __future__ import annotations

import json
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from store import db, migrate

AGENT_DIR = Path(__file__).resolve().parent
FULL = "database or disk is full"

LAUNCH = """
import json
from fastapi.testclient import TestClient
import main
with TestClient(main.app, base_url="http://127.0.0.1:8000") as client:
    health = client.get("/health").json()
    client.get("/api/conversations")
print("HASIL " + json.dumps(health))
"""


def build_database(path: Path, upto: int) -> None:
    subset = path.parent / f"migrations-{upto}"
    subset.mkdir(exist_ok=True)
    for number, source in migrate.migration_files():
        if number <= upto:
            shutil.copy(source, subset / source.name)
    conn = sqlite3.connect(str(path), isolation_level=None)
    conn.execute("PRAGMA foreign_keys = ON")
    migrate.migrate(conn, subset)
    conn.execute("INSERT INTO conversations (id, title) VALUES ('c1', 'lama')")
    conn.execute("INSERT INTO messages (id, conversation_id, role, content) VALUES ('m1', 'c1', 'user', ?)", ("x" * 20000,))
    conn.close()


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.path = self.root / "works.db"
        build_database(self.path, 84)
        self.addCleanup(db.close)
        db.close()

    def backups(self) -> list[str]:
        return sorted(p.name for p in (self.root / "backups").glob("works-*-pre-migrate-v*.db"))

    def fail_once(self, message: str = FULL) -> BaseException:
        with mock.patch.object(db, "migrate", side_effect=sqlite3.OperationalError(message)):
            with self.assertRaises(sqlite3.OperationalError) as caught:
                db.reset(str(self.path))
        return caught.exception

    def write(self, sql: str, path: Path | None = None) -> None:
        conn = sqlite3.connect(str(path or self.path), isolation_level=None)
        try:
            conn.execute(sql)
        finally:
            conn.close()


class BackupReuseTests(Base):
    def test_successful_update_makes_exactly_one_backup(self):
        db.reset(str(self.path))
        self.assertEqual(len(self.backups()), 1)

    def test_three_failures_then_success_keep_one_backup(self):
        for _ in range(3):
            self.fail_once()
        self.assertEqual(len(self.backups()), 1)
        first = self.backups()
        db.reset(str(self.path))
        self.assertEqual(migrate.current_version(db.connection()), migrate.latest_version())
        self.assertEqual(self.backups(), first)

    def test_changed_data_gets_a_new_backup_and_keeps_the_old_one(self):
        self.fail_once()
        first = self.backups()
        self.write("UPDATE conversations SET title = 'LAMA' WHERE id = 'c1'")
        self.fail_once()
        self.assertEqual(len(self.backups()), 2)
        self.assertIn(first[0], self.backups())

    def test_damaged_backup_is_not_reused(self):
        self.fail_once()
        target = self.root / "backups" / self.backups()[0]
        target.write_bytes(target.read_bytes()[: target.stat().st_size // 2])
        self.fail_once()
        self.assertEqual(len(self.backups()), 2)

    def test_backup_still_carrying_secrets_is_not_reused(self):
        self.fail_once()
        target = self.root / "backups" / self.backups()[0]
        self.write("INSERT INTO secrets (name, ciphertext, last4, created_at, updated_at) VALUES ('a', 'b', '', 'c', 'd')", target)
        self.fail_once()
        self.assertEqual(len(self.backups()), 2)

    def test_backup_with_a_leftover_journal_is_not_reused(self):
        self.fail_once()
        (self.root / "backups" / f"{self.backups()[0]}-journal").write_bytes(b"sisa")
        self.fail_once()
        self.assertEqual(len(self.backups()), 2)


class FailureReportTests(Base):
    def limit_pages(self, conn: sqlite3.Connection) -> None:
        pages = conn.execute("PRAGMA page_count").fetchone()[0]
        conn.execute(f"PRAGMA max_page_count = {pages}")

    def test_disk_full_names_computed_space_and_says_data_is_unchanged(self):
        def full(conn):
            self.limit_pages(conn)
            return migrate.migrate(conn)

        size = self.path.stat().st_size
        with mock.patch.object(db, "migrate", full):
            with self.assertRaises(sqlite3.OperationalError) as caught:
                db.reset(str(self.path))
        report = caught.exception.update_blocked
        self.assertEqual(report["code"], "db_disk_full")
        self.assertIn(f"at least {-(-3 * size // (1024 * 1024))} MB", report["message"])
        self.assertIn("Your data is unchanged.", report["message"])

    def test_update_stopped_halfway_does_not_claim_unchanged(self):
        subset = self.root / "migrations-85"
        subset.mkdir()
        for number, source in migrate.migration_files():
            if number <= 85:
                shutil.copy(source, subset / source.name)

        def halfway(conn):
            migrate.migrate(conn, subset)
            raise sqlite3.OperationalError(FULL)

        with mock.patch.object(db, "migrate", halfway):
            with self.assertRaises(sqlite3.OperationalError) as caught:
                db.reset(str(self.path))
        report = caught.exception.update_blocked
        self.assertEqual(report["code"], "db_disk_full")
        self.assertNotIn("unchanged", report["message"])
        self.assertIn("only partly done", report["message"])

    def test_other_failure_has_its_own_code_and_no_raw_error(self):
        report = self.fail_once("CHECK constraint failed: rahasia-mentah").update_blocked
        self.assertEqual(report["code"], "db_update_failed")
        self.assertNotIn("rahasia-mentah", report["message"])
        self.assertIn("Your data is unchanged.", report["message"])

    def test_failure_on_a_current_database_is_not_reported_as_an_update(self):
        db.reset(str(self.path))
        db.close()
        self.assertFalse(hasattr(self.fail_once(), "update_blocked"))


class LaunchTests(Base):
    """Proses backend sungguhan (impor + lifespan): jumlah cadangan per peluncuran."""

    def launch(self) -> dict:
        env = {**os.environ, "WORKS_DATA_DIR": str(self.root), "WORKS_DB_PATH": str(self.path), "NO_PROXY": "127.0.0.1,localhost", "AGENT_SCHEDULER": "off"}
        run = subprocess.run([sys.executable, "-c", LAUNCH], cwd=AGENT_DIR, env=env, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=300)
        lines = [line for line in run.stdout.splitlines() if line.startswith("HASIL ")]
        self.assertTrue(lines, run.stdout[-2000:] + run.stderr[-4000:])
        return json.loads(lines[-1][len("HASIL "):])

    def test_importing_the_backend_neither_updates_nor_backs_up(self):
        env = {**os.environ, "WORKS_DATA_DIR": str(self.root), "WORKS_DB_PATH": str(self.path)}
        run = subprocess.run([sys.executable, "-c", "import main"], cwd=AGENT_DIR, env=env, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=300)
        self.assertEqual(run.returncode, 0, run.stderr[-4000:])
        self.assertEqual(self.backups(), [])

    def test_failed_launches_stay_up_locked_with_one_backup(self):
        # T1: ref di luar env:/secret: melanggar CHECK yang ditambahkan migrasi 0085.
        self.write("INSERT INTO provider_key_state (provider_id, ref, disabled_reason, disabled_at) VALUES ('p', 'salah', 'r', 't')")
        health = self.launch()
        self.assertEqual((health["status"], health["code"]), ("blocked", "db_update_failed"))
        self.assertEqual(len(self.backups()), 1)


if __name__ == "__main__":
    unittest.main()
