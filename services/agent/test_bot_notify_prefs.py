"""Fase 35.7b: notifikasi per Bot (bisukan, perlu izin/jawaban, selesai, gagal)."""

from __future__ import annotations

import os
import tempfile
import unittest
from unittest import mock

from store import bot_teams, bots, db, jobs


class BotNotifyPrefsTests(unittest.TestCase):
    def setUp(self) -> None:
        temp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(temp.cleanup)
        patcher = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": temp.name})
        patcher.start()
        self.addCleanup(patcher.stop)
        db.close()
        self.addCleanup(db.close)
        self.team = bot_teams.create_team("field", "Field Notes")
        self.bot = bots.create_bot(self.team["id"], "scout", "Scout")

    def _add(self, channel: str, event: str, **kwargs: object) -> int:
        return jobs.add_notification(channel, event, "t", "b", team_id=self.team["id"], **kwargs)

    def test_all_on_by_default(self) -> None:
        for event in ("needs_approval", "approval_expired", "completed", "failed", "missed"):
            self.assertTrue(self._add("desktop", event, bot_id=self.bot["id"]), event)

    def test_each_switch_stops_only_its_events_and_keeps_history(self) -> None:
        cases = {"needs_attention": ("needs_approval", "approval_expired"), "done": ("completed",), "failed": ("failed", "missed")}
        for key, off in cases.items():
            bots.update_bot(self.bot["id"], {"notify_prefs": {key: False}})
            for event in ("needs_approval", "approval_expired", "completed", "failed", "missed"):
                self.assertEqual(self._add("desktop", event, bot_id=self.bot["id"]) == 0, event in off, f"{key}:{event}")
                self.assertTrue(self._add("history", event, bot_id=self.bot["id"]))

    def test_mute_beats_all_kinds_but_not_budget(self) -> None:
        bots.update_bot(self.bot["id"], {"notify_prefs": {"muted": True}})
        for event in ("needs_approval", "completed", "failed"):
            self.assertEqual(self._add("desktop", event, bot_id=self.bot["id"]), 0)
        self.assertTrue(self._add("desktop", "budget", bot_id=self.bot["id"]))

    def test_other_bot_and_team_mute_unchanged(self) -> None:
        other = bots.create_bot(self.team["id"], "other", "Other")
        bots.update_bot(self.bot["id"], {"notify_prefs": {"muted": True}})
        self.assertTrue(self._add("desktop", "completed", bot_id=other["id"]))
        bot_teams.update_team(self.team["id"], {"muted": True})
        self.assertEqual(self._add("desktop", "completed", bot_id=other["id"]), 0)

    def test_bot_resolved_from_conversation(self) -> None:
        bots.update_bot(self.bot["id"], {"notify_prefs": {"done": False}})
        conversation = db.insert("conversations", {"team_id": self.team["id"], "bot_id": self.bot["id"]})
        self.assertEqual(jobs.add_notification("desktop", "completed", "t", "b", conversation_id=conversation["id"]), 0)

    def test_rejects_unknown_keys_and_non_bool(self) -> None:
        for bad in ({"mute": True}, {"muted": "yes"}, {"done": 0}):
            with self.assertRaisesRegex(ValueError, "invalid_notify_prefs"):
                bots.update_bot(self.bot["id"], {"notify_prefs": bad})


if __name__ == "__main__":
    unittest.main()
