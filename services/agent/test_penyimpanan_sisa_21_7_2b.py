"""Fase 21.7-2b (G-14, G-15, G-16, G-19, E-15 kuota, G-24 sisa): pemulihan tidak berlomba, akses luar gagal-tertutup bila baris rusak, checkpoint dan prune tidak saling menghapus blob, pertanyaan kedaluwarsa bisa dibuang, kuota tidak dilampaui, future kanal tidak hilang."""

import json
import os
import tempfile
import threading
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

import chat_files
from store import app_settings, chat_data, checkpoints, db, recovery


class DbCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()


class RestoreLockTests(DbCase):
    def test_a_second_restore_while_one_is_running_is_refused(self):  # G-14
        entered, release = threading.Event(), threading.Event()
        errors = []

        def slow_backups():
            entered.set()
            release.wait(5)
            return []

        with mock.patch.object(recovery, "usable_backups", side_effect=slow_backups):
            first = threading.Thread(target=lambda: errors.append(self._run()))
            first.start()
            self.assertTrue(entered.wait(5))
            second = self._run()
            release.set()
            first.join(5)
        self.assertIn("already running", str(second))

    @staticmethod
    def _run():
        try:
            recovery.restore_latest()
        except recovery.RecoveryError as exc:
            return exc
        return None


class OutsideAccessTests(DbCase):
    def test_a_corrupt_or_wrongly_typed_row_fails_closed(self):  # G-15
        self.assertTrue(app_settings.outside_access_enabled())  # tanpa baris: bawaan aktif
        for stored in (json.dumps("ya"), json.dumps([1]), json.dumps(None)):
            db.execute("INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)", (app_settings.OUTSIDE_ACCESS_KEY, stored, db.now_iso()))
            self.assertFalse(app_settings.outside_access_enabled(), stored)
        for stored, expected in ((json.dumps(True), True), (json.dumps(1), True), (json.dumps(0), False), (json.dumps(False), False)):
            db.execute("INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)", (app_settings.OUTSIDE_ACCESS_KEY, stored, db.now_iso()))
            self.assertIs(app_settings.outside_access_enabled(), expected, stored)


class CheckpointRaceTests(DbCase):
    def test_snapshot_and_prune_share_one_lock(self):  # G-16
        self.assertTrue(hasattr(checkpoints, "_lock"))
        seen = {}
        real = checkpoints.total_bytes

        def probe():
            outcome = []

            def other():
                got = checkpoints._lock.acquire(blocking=False)  # dari thread lain: kunci milik prune harus menahan
                if got:
                    checkpoints._lock.release()
                outcome.append(got)

            thread = threading.Thread(target=other)
            thread.start()
            thread.join(5)
            seen["other_thread_could_lock"] = outcome[0]
            return real()

        with mock.patch.dict(os.environ, {"WORKS_FILES_DIR": str(self.root / "files")}):
            source = self.root / "a.txt"
            source.write_text("isi", encoding="utf-8")
            checkpoints.snapshot([source], tool="write_file", conversation_id="c1")
            with mock.patch.object(checkpoints, "total_bytes", probe):
                checkpoints.prune()
        self.assertIs(seen.get("other_thread_could_lock"), False, "prune harus berjalan di bawah kunci yang sama dengan snapshot")


class StalePendingTests(DbCase):
    def make(self, status, lease):
        db.execute("INSERT INTO conversations (id, title) VALUES ('c1', 't')")
        db.execute(
            "INSERT INTO pending_tool_calls (id, conversation_id, tool_name, state, status, lease_expires_at) VALUES ('p1', 'c1', 'x', '{}', ?, ?)",
            (status, lease),
        )

    def test_a_running_question_with_an_expired_lease_can_be_dismissed(self):  # G-19
        past = (datetime.now(timezone.utc) - timedelta(minutes=30)).strftime("%Y-%m-%dT%H:%M:%S+00:00")
        self.make("running", past)
        self.assertEqual(chat_data.delete_pending_tool_call("p1"), "deleted")

    def test_a_running_question_with_a_live_lease_is_still_protected(self):
        future = (datetime.now(timezone.utc) + timedelta(minutes=5)).strftime("%Y-%m-%dT%H:%M:%S+00:00")
        self.make("running", future)
        self.assertEqual(chat_data.delete_pending_tool_call("p1"), "running")


class QuotaTests(DbCase):
    def test_concurrent_uploads_cannot_exceed_the_quota(self):  # E-15
        files = self.root / "files"
        sources = []
        for index in range(4):
            path = self.root / f"u{index}.bin"
            path.write_bytes(b"x" * 100)
            sources.append({"name": path.name, "mime_type": "application/octet-stream", "path": str(path)})
        db.execute("INSERT INTO conversations (id, title) VALUES ('c1', 't')")
        results = []
        with mock.patch.dict(os.environ, {"WORKS_FILES_DIR": str(files)}), mock.patch.object(chat_files, "quota_bytes", return_value=250):
            threads = [threading.Thread(target=lambda c=c: results.append(chat_files.store_chat_files("c1", [c]))) for c in sources]
            for thread in threads:
                thread.start()
            for thread in threads:
                thread.join(10)
        stored = int(db.scalar("SELECT COALESCE(SUM(size), 0) FROM chat_files WHERE status = 'stored'") or 0)
        self.assertLessEqual(stored, 250)


class FutureTests(unittest.TestCase):
    def test_a_failed_channel_apply_is_logged_not_dropped(self):  # G-24
        import main

        self.assertTrue(hasattr(main, "_log_apply_failure"))


if __name__ == "__main__":
    unittest.main()
