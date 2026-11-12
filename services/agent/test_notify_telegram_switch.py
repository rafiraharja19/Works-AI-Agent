"""14b.21k: saklar global notifikasi Telegram. Mati = tidak ada baris kanal ``telegram`` (jadi tidak ada kiriman); kanal lain dan pilihan per tugas tetap."""

from __future__ import annotations

import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import notifier
from store import app_settings, db, jobs

JOB = {"id": "j1", "notify": {"on": ["completed"], "channels": ["history", "desktop", "telegram"]}}


class TelegramSwitchTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": self.tmp.name})
        patcher.start()
        self.addCleanup(patcher.stop)
        db.reset(str(Path(self.tmp.name) / "works.db"))
        self.addCleanup(db.close)

    def channels(self) -> list[str]:
        return sorted(row["channel"] for row in db.rows("SELECT channel FROM notifications"))

    def test_on_by_default_so_telegram_still_gets_the_notification(self):
        self.assertTrue(app_settings.telegram_notifications_enabled())
        notifier.notify(JOB, {"id": "r1"}, "completed", "Done")
        self.assertEqual(self.channels(), ["desktop", "history", "telegram"])
        self.assertEqual(len(jobs.list_undelivered("telegram")), 1)

    def test_off_skips_only_the_telegram_channel(self):
        app_settings.update_ui_settings({"notify_telegram": False})
        notifier.notify(JOB, {"id": "r1"}, "completed", "Done")
        self.assertEqual(self.channels(), ["desktop", "history"])
        self.assertEqual(jobs.list_undelivered("telegram"), [])
        self.assertEqual(jobs.add_notification("telegram", "completed", "Direct", ""), 0)

    def test_turning_it_back_on_resumes_delivery(self):
        app_settings.update_ui_settings({"notify_telegram": False})
        app_settings.update_ui_settings({"notify_telegram": True})
        notifier.notify(JOB, {"id": "r2"}, "completed", "Done")
        self.assertIn("telegram", self.channels())

    def test_a_job_that_did_not_pick_telegram_is_unchanged(self):
        job = {"id": "j2", "notify": {"on": ["completed"], "channels": ["history"]}}
        notifier.notify(job, {"id": "r3"}, "completed", "Done")
        self.assertEqual(self.channels(), ["history"])


if __name__ == "__main__":
    unittest.main()
