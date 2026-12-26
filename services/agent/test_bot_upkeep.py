"""35.6c-1: perapian memori per Bot: setelan, satu panggilan model (palsu) yang divalidasi, Undo, jadwal, dan pagar."""

from __future__ import annotations

import unittest
from datetime import datetime, timedelta
from types import SimpleNamespace
from unittest import mock

import bot_upkeep
import learning
import budget_guard
import schedule
from store import app_settings, bots, db
from test_bots_teams_api import BotsTeamsApiTests

OWNER_LINE = "Owner wants captions in English"
LINES = [
    "Uploads go out on Friday",
    "Videos are uploaded every Friday",
    "Intro length is 8 seconds",
    "The old logo was blue",
    "Thumbnails use a red border",
]
MERGE_TEXT = "Videos are uploaded on Friday"
# Nomor baris dihitung dari 1; baris 1 milik pemilik.
GOOD_PLAN = {"merge": [{"lines": [2, 3], "text": MERGE_TEXT}], "archive": [5]}
TIDIED = [OWNER_LINE, MERGE_TEXT, "Intro length is 8 seconds", "Thumbnails use a red border"]


class BotUpkeepTests(BotsTeamsApiTests):
    def setUp(self) -> None:
        super().setUp()
        team = self._create_video_team()
        self.team_id = team["id"] if "id" in team else team["team"]["id"]
        self.bot = team["boss"]["id"]
        other = self.client.post("/api/bot-teams", json={"name": "Other", "slug": "other"}).json()
        self.other_bot = other["boss"]["id"]
        bots.set_bot_doc(self.other_bot, "memory", "other team secret\nsecond\nthird\nfourth\nfifth", source="bot_chat")
        self._seed()
        self.plan: object = GOOD_PLAN
        self.prompts: list[str] = []
        patcher = mock.patch.object(bot_upkeep, "_default_generate", self._generate)
        patcher.start()
        self.addCleanup(patcher.stop)

    def _seed(self) -> None:
        bots.set_bot_doc(self.bot, "memory", OWNER_LINE, source="owner")
        bots.set_bot_doc(self.bot, "memory", "\n".join([OWNER_LINE, *LINES]), source="bot_chat")

    def _generate(self, **kwargs):
        self.prompts.append(kwargs["messages"][0]["parts"][0]["text"])
        self.assertNotIn("tools", kwargs)
        if isinstance(self.plan, Exception):
            raise self.plan
        return SimpleNamespace(parsed=self.plan)

    def _memory(self, bot_id: str | None = None) -> str:
        return bots.get_bot_doc(bot_id or self.bot, "memory")["content"]

    def _cfg(self) -> dict:
        return self.client.get(f"/api/bots/{self.bot}").json()["bot"]["upkeep_cfg"]

    def _tidy(self):
        return self.client.post(f"/api/bots/{self.bot}/upkeep/run")

    def _undo(self):
        return self.client.post(f"/api/bots/{self.bot}/upkeep/undo")

    def _patch(self, cfg: dict):
        return self.client.patch(f"/api/bots/{self.bot}", json={"upkeep_cfg": cfg})

    # --- setelan ---------------------------------------------------------------------------------------------------

    def test_default_off_and_patch_keeps_state(self) -> None:
        self.assertEqual((self._cfg()["enabled"], self._cfg()["schedule"]), (False, "weekly"))
        self.assertEqual(self._tidy().status_code, 200)
        state = self._cfg()
        self.assertEqual(self._patch({"enabled": True, "schedule": "daily", "consecutive_failures": 9, "last_version": 1}).status_code, 200)
        after = self._cfg()
        self.assertEqual((after["enabled"], after["schedule"], after["consecutive_failures"]), (True, "daily", 0))
        self.assertEqual((after["last_version"], after["last_changes"]), (state["last_version"], state["last_changes"]))
        self.assertGreaterEqual(self._patch({"schedule": "hourly"}).status_code, 400)
        self.assertGreaterEqual(self._patch({"enabled": "yes"}).status_code, 400)
        copy = bots.duplicate_bot(self.bot, self.team_id, "copy", "Copy")["upkeep_cfg"]
        self.assertEqual((copy["enabled"], copy["schedule"], copy["consecutive_failures"], copy["last_version"]), (True, "daily", 0, None))

    # --- perapian --------------------------------------------------------------------------------------------------

    def test_detail_names_the_background_model(self) -> None:
        with mock.patch.object(learning, "_model", return_value="some-light-model"):
            bot = self.client.get(f"/api/bots/{self.bot}").json()["bot"]
        self.assertEqual(bot["background_model"], "some-light-model")

    def test_tidy_applies_one_change_and_reads_only_this_bot(self) -> None:
        version = bots.get_bot_doc(self.bot, "memory")["version"]
        other = bots.get_bot_doc(self.other_bot, "memory")
        response = self._tidy()
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["result"], "tidied")
        self.assertEqual(self._memory().split("\n"), TIDIED)
        newest = bots.list_bot_doc_revisions(self.bot, "memory")[0]
        self.assertEqual((newest["version"], newest["source"]), (version + 1, "upkeep"))
        self.assertEqual(newest["summary"], "Merged 2 repeated lines · Moved 1 old line to the archive")
        self.assertEqual(self._cfg()["last_changes"], {"merged": 2, "archived": 1})
        self.assertEqual(bots.get_bot_doc(self.other_bot, "memory"), other)
        self.assertNotIn("other team secret", self.prompts[0])

    def test_invalid_plan_is_rejected_whole(self) -> None:
        def merge(lines, text, archive=()):
            return {"merge": [{"lines": lines, "text": text}], "archive": list(archive)}

        plans = {
            "owner line archived": {"merge": [], "archive": [1]},
            "owner line merged": merge([1, 2], "Uploads in English on Friday"),
            "unknown line": {"merge": [], "archive": [99]},
            "line used twice": merge([2, 3], MERGE_TEXT, archive=[3]),
            "one line merge": merge([2], "Uploads Friday"),
            "longer than sources": merge([2, 3], " ".join(LINES[:2]) + " and more"),
            "empty text": merge([2, 3], "  "),
            "two lines": merge([2, 3], "Uploads Friday\nVideos uploaded"),
            "new number": merge([2, 3], "Videos uploaded Friday at 9"),
            "new link": merge([2, 3], "Videos uploaded Friday x.io/a"),
            "new address": merge([2, 3], "Uploaded Friday a@b.co"),
            "unrelated text": merge([2, 3], "Buy the cheap plan"),
            "too many archived": {"merge": [], "archive": [2, 3]},
            "not a plan": None,
        }
        before = bots.get_bot_doc(self.bot, "memory")
        for name, plan in plans.items():
            with self.subTest(name):
                self.plan = plan
                response = self._tidy()
                self.assertEqual(response.json().get("result"), "failed", response.text)
                self.assertEqual(bots.get_bot_doc(self.bot, "memory"), before)
                self.assertTrue(response.json()["upkeep"]["last_error"])

    def test_nothing_to_tidy_and_short_memory_are_successes(self) -> None:
        self.plan = RuntimeError("model quota used up")
        self._tidy()
        self.assertEqual(self._cfg()["consecutive_failures"], 1)
        self.plan = {"merge": [], "archive": []}
        self.assertEqual(self._tidy().json()["result"], "nothing")
        self.assertEqual((self._cfg()["consecutive_failures"], self._cfg()["last_error"]), (0, None))
        calls = len(self.prompts)
        bots.set_bot_doc(self.bot, "memory", "a\nb\n\nc\nd", source="bot_chat")
        self.assertEqual(self._tidy().json()["result"], "nothing")
        self.assertEqual(len(self.prompts), calls)

    def test_secret_line_is_redacted_and_locked(self) -> None:
        secret = "Key is sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
        bots.set_bot_doc(self.bot, "memory", self._memory() + "\n" + secret, source="bot_chat")
        self.plan = {"merge": [], "archive": [7]}
        self.assertEqual(self._tidy().json()["result"], "failed")
        self.assertNotIn("sk-ant-api03", self.prompts[0])
        self.assertIn(secret, self._memory())

    def test_memory_changed_meanwhile_is_not_overwritten(self) -> None:
        def generate(**kwargs):
            bots.set_bot_doc(self.bot, "memory", self._memory() + "\nnew fact", source="bot_chat")
            return SimpleNamespace(parsed=GOOD_PLAN)

        with mock.patch.object(bot_upkeep, "_default_generate", generate):
            response = self._tidy()
        self.assertEqual(response.json()["result"], "changed")
        self.assertTrue(self._memory().endswith("new fact"))
        self.assertIn(LINES[3], self._memory())
        self.assertEqual(self._cfg()["consecutive_failures"], 0)

    def test_ten_failures_turn_it_off(self) -> None:
        self._patch({"enabled": True})
        before = self._memory()
        self.plan = RuntimeError("model quota used up")
        for _ in range(10):
            self.assertEqual(self._tidy().json()["result"], "failed")
        cfg = self._cfg()
        self.assertEqual((cfg["enabled"], cfg["consecutive_failures"], cfg["last_error"]), (False, 10, "model quota used up"))
        self.assertEqual(self._memory(), before)
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM notifications WHERE event = 'bot_upkeep_off' AND bot_id = ?", (self.bot,)), 2)
        self.assertEqual(bot_upkeep.run_due(datetime(2030, 1, 7, 10, tzinfo=schedule.local_tz())), 0)
        self._patch({"enabled": True})
        self.assertEqual((self._cfg()["consecutive_failures"], self._cfg()["last_error"]), (0, None))

    def test_pause_and_budget_block_without_counting(self) -> None:
        app_settings.update_ui_settings({"automation_paused": True})
        response = self._tidy()
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (409, "paused"), response.text)
        app_settings.update_ui_settings({"automation_paused": False})
        with mock.patch.object(budget_guard, "block_reason", return_value="budget_exceeded"):
            response = self._tidy()
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (409, "budget_exceeded"))
        self.assertEqual(self.prompts, [])
        self.assertEqual((self._cfg()["consecutive_failures"], self._cfg()["last_run_at"]), (0, None))

    # --- Undo ------------------------------------------------------------------------------------------------------

    def test_undo_restores_once(self) -> None:
        before = self._memory()
        self._tidy()
        self.plan = {"merge": [], "archive": []}
        self._tidy()  # tidak mengubah apa pun: Undo perapian sebelumnya tetap ada
        response = self._undo()
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(self._memory(), before)
        newest = bots.list_bot_doc_revisions(self.bot, "memory")[0]
        self.assertEqual((newest["source"], newest["summary"]), ("undo", "Undid an upkeep run"))
        self.assertEqual(self._undo().json()["detail"]["code"], "upkeep_nothing_to_undo")

    def test_undo_refused_after_memory_changed(self) -> None:
        self._tidy()
        bots.set_bot_doc(self.bot, "memory", self._memory() + "\nnew fact", source="bot_chat")
        changed = self._memory()
        response = self._undo()
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (409, "upkeep_undo_conflict"))
        self.assertIn("History", response.json()["detail"]["message"])
        self.assertEqual(self._memory(), changed)

    # --- jadwal dan akses ------------------------------------------------------------------------------------------

    def test_schedule_runs_enabled_bots_after_nine(self) -> None:
        self.plan = {"merge": [], "archive": []}
        monday = datetime(2026, 1, 5, 8, 30, tzinfo=schedule.local_tz())
        self.assertEqual(bot_upkeep.run_due(monday.replace(hour=10)), 0)  # semua mati
        self._patch({"enabled": True})
        self.assertEqual(bot_upkeep.run_due(monday), 0)
        first = monday.replace(hour=10)
        self.assertEqual(bot_upkeep.run_due(first), 1)
        self.assertEqual(bot_upkeep.run_due(first + timedelta(days=6)), 0)
        self.assertEqual(bot_upkeep.run_due(monday + timedelta(days=7, hours=1)), 1)
        self._patch({"schedule": "daily"})
        self.assertEqual(bot_upkeep.run_due(first + timedelta(days=8)), 1)
        app_settings.update_ui_settings({"automation_paused": True})
        self.assertEqual(bot_upkeep.run_due(first + timedelta(days=9)), 0)

    def test_desktop_only_and_archived(self) -> None:
        with self._as_remote():
            self.assertEqual(self._tidy().status_code, 403)
            self.assertEqual(self._undo().status_code, 403)
        self.assertEqual(self.client.post("/api/bots/nope/upkeep/run").status_code, 404)
        self.client.patch(f"/api/bot-teams/{self.team_id}", json={"archived": True})
        self.assertEqual(self._tidy().status_code, 403)
        self.assertEqual(self.prompts, [])


for _name in [n for n in dir(BotsTeamsApiTests) if n.startswith("test_")]:
    setattr(BotUpkeepTests, _name, None)
del BotsTeamsApiTests

if __name__ == "__main__":
    unittest.main()
