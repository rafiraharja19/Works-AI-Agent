"""Fase 35.8c: ``propose_bot`` hanya membuat usulan; Bot baru lahir hanya lewat klik Create pemilik di desktop."""

from __future__ import annotations

import dataclasses
import unittest
from unittest import mock

import test_bot_kickoff as kickoff_tests  # memuat ``main`` dengan kunci offline
import bot_kickoff
import run_context
from store import bot_teams, bots, db

CARD = {"name": "Thumbnail Designer", "description": "Makes 3 thumbnail options per episode.", "role_tag": "desain", "soul": "Offer 3 options."}


class Base(kickoff_tests.Base):
    def setUp(self) -> None:
        super().setUp()
        self.conversation = self.start()

    def offer(self, args=None, conversation_id=None, taint=None, **overrides):
        values = {"channel": "desktop", "conversation_id": conversation_id or self.conversation, "bot_id": self.bot_id, "task_id": "t1", "outcome": {}, **overrides}
        token = run_context.set_current(dataclasses.replace(run_context.current(), **values))
        try:
            if taint:
                run_context.mark_tainted(taint)
            return bot_kickoff.dispatch_propose_bot_config_call("propose_bot", dict(CARD) if args is None else args)[0]
        finally:
            run_context._current.reset(token)

    def propose(self, **args) -> str:
        result = self.offer({**CARD, **args})
        self.assertEqual(result.get("status"), "pending_owner_decision", result)
        return result["proposal_id"]

    def bot_count(self) -> int:
        return db.scalar("SELECT COUNT(*) FROM bots")

    def cards(self, conversation_id=None):
        return self.client.get("/api/bot-proposals", params={"conversation_id": conversation_id or self.conversation}).json()["proposals"]


class CreateTests(Base):
    def test_only_the_owner_click_creates_exactly_the_card(self) -> None:
        before = self.bot_count()
        pid = self.propose()
        self.assertEqual(self.bot_count(), before)
        card = self.cards()[0]
        self.assertEqual(
            (card["kind"], card["status"], card["name"], card["description"], card["role_tag"], card["soul"], card["team_name"], card["ordinal"], card["daily_limit"], card["work_mode"]),
            ("new_bot", "pending", CARD["name"], CARD["description"], CARD["role_tag"], CARD["soul"], "Video", 1, 3, None),
        )
        self.assertEqual(self.approve(pid).json()["proposal"]["status"], "approved")
        self.assertEqual(self.bot_count(), before + 1)
        bot = bots.get_bot(db.scalar("SELECT id FROM bots WHERE name = ?", (CARD["name"],)))
        self.assertEqual((bot["team_id"], bot["description"], bot["role_tag"], bot["is_boss"]), (self.team_id, CARD["description"], CARD["role_tag"], False))
        self.assertEqual(bots.get_bot_doc(bot["id"], "soul")["content"], CARD["soul"])
        # tidak ada override: semua izin diwarisi dari Team
        for column in ("work_mode_override", "allowed_folders_override", "allowed_tools_override", "allowed_skills_override", "allowed_mcp_override", "max_usd_per_month_override", "engine_override", "model_override"):
            self.assertIsNone(bot[column], column)
        self.assertEqual(self.approve(pid).status_code, 409)
        self.assertEqual(self.bot_count(), before + 1)

    def test_remote_devices_cannot_create(self) -> None:
        pid = self.propose()
        before = self.bot_count()
        with mock.patch("routers.bots.request_channel", return_value="web-remote"):
            self.assertEqual(self.approve(pid).status_code, 403)
        self.assertEqual(self.bot_count(), before)

    def test_declined_cannot_be_used_again(self) -> None:
        pid = self.propose()
        before = self.bot_count()
        self.assertEqual(self.client.post(f"/api/bot-proposals/{pid}/decline").json()["proposal"]["status"], "declined")
        self.assertEqual(self.approve(pid).status_code, 409)
        self.assertEqual(self.bot_count(), before)

    def test_expires_when_the_name_is_taken(self) -> None:
        pid = self.propose()
        bots.create_bot(team_id=self.team_id, slug="x", name=CARD["name"].upper())
        before = self.bot_count()
        self.assertEqual(self.cards()[0]["status"], "expired")
        self.assertEqual(self.approve(pid).status_code, 409)
        self.assertEqual(self.approve(pid).status_code, 409)
        self.assertEqual((self.bot_count(), bots.get_bot_proposal(pid)["status"]), (before, "expired"))

    def test_expires_when_the_proposer_is_archived(self) -> None:
        pid = self.propose()
        bots.update_bot(self.bot_id, {"archived": True})
        before = self.bot_count()
        self.assertEqual(self.approve(pid).status_code, 409)
        self.assertEqual(self.bot_count(), before)

    def test_full_access_team_still_gives_an_auto_bot(self) -> None:
        pid = self.propose()
        db.execute("UPDATE bot_teams SET default_work_mode = 'full_access' WHERE id = ?", (self.team_id,))
        self.assertEqual(self.cards()[0]["work_mode"], "auto")
        self.assertEqual(self.approve(pid).status_code, 200)
        self.assertEqual(db.scalar("SELECT work_mode_override FROM bots WHERE name = ?", (CARD["name"],)), "auto")


class RefusalTests(Base):
    def assert_no_card(self) -> None:
        self.assertEqual(db.rows("SELECT id FROM bot_proposals"), [])

    def test_only_the_owner_desktop_turn_may_suggest(self) -> None:
        cases = [{"channel": channel} for channel in ("webhook", "email", "scheduler", "telegram", "whatsapp", "web-remote")]
        cases += [{"subagent": True}, {"envelope": object()}, {"work_mode": "auto"}, {"bot_id": None}]
        cases += [{"taint": "webhook"}, {"taint": "web:example.com"}, {"taint": "channel_screen:telegram:injection"}]
        for overrides in cases:
            self.assertEqual(self.offer(**overrides).get("error"), "not_available", overrides)
        self.assert_no_card()

    def test_conversations_opened_from_outside_are_refused(self) -> None:
        for origin in ("telegram", "email", "webhook", "scheduler", "web-remote"):
            db.execute("UPDATE conversations SET origin_channel = ? WHERE id = ?", (origin, self.conversation))
            self.assertEqual(self.offer().get("error"), "not_available", origin)
        self.assert_no_card()

    def test_cannot_ask_for_permissions_or_another_team(self) -> None:
        for extra in ({"work_mode": "full_access"}, {"tools": ["read_file"]}, {"folders": [str(self.outside)]}, {"mcp": []}, {"skills": []},
                      {"team_id": "umum"}, {"is_boss": True}, {"engine": "codex"}, {"inherit_global": True}):
            self.assertEqual(self.offer({**CARD, **extra}).get("error"), "invalid_arguments", extra)
        self.assert_no_card()

    def test_text_that_would_mislead_the_card_is_refused(self) -> None:
        for extra in ({"name": ""}, {"name": "x" * 81}, {"name": "a\nb"}, {"description": ""}, {"soul": "safe‮hidden"}, {"soul": "a\U000e0041"},
                      {"soul": "key sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"}, {"soul": "x" * 8001}, {"name": "Auditor"}):
            self.assertIn("error", self.offer({**CARD, **extra}), extra)
        self.assert_no_card()


class DailyLimitTests(Base):
    def test_three_a_day_whatever_the_conversation_or_answer(self) -> None:
        first = self.propose(name="One")
        self.client.post(f"/api/bot-proposals/{first}/decline")
        self.approve(self.propose(name="Two"))
        self.propose(name="Three")
        other = db.new_id()
        db.execute("INSERT INTO conversations (id, title, team_id, bot_id) VALUES (?, 'x', ?, ?)", (other, self.team_id, self.bot_id))
        self.assertEqual(self.offer({**CARD, "name": "Four"}, conversation_id=other).get("error"), "daily_limit")
        db.execute("UPDATE bot_proposals SET created_at = ?", (db.now_iso(-2 * 86400),))
        self.assertEqual(self.offer({**CARD, "name": "Four"}, conversation_id=other).get("status"), "pending_owner_decision")


class OfferTests(Base):
    def test_offered_to_bots_including_the_boss_only_in_their_desktop_chat(self) -> None:
        boss = bots.get_team_boss(self.team_id) or bots.create_bot(team_id=self.team_id, slug="boss", name="Boss", is_boss=True)
        for bot_id, expected in ((self.bot_id, True), (boss["id"], True), (None, False)):
            token = run_context.set_current(dataclasses.replace(run_context.current(), channel="desktop", bot_id=bot_id))
            try:
                self.assertEqual(bot_kickoff.new_bot_available(), expected, bot_id)
            finally:
                run_context._current.reset(token)
        import bot_policy

        self.assertTrue(bot_policy.resolve(self.team_id, self.bot_id, channel="desktop").allows_tool("propose_bot"))


if __name__ == "__main__":
    unittest.main()
