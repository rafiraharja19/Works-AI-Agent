"""Fase 35.6e: wawancara chat pertama dan ``propose_bot_config`` (tanpa persetujuan pemilik tidak ada perubahan)."""

from __future__ import annotations

import asyncio
import dataclasses
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

with (
    mock.patch.dict(os.environ, {"GEMINI_API_KEY": "offline-dummy-key", "TAVILY_API_KEY": "", "WORKS_DISABLE_LOCAL_ACCESS": "1"}),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("google.genai.Client", return_value=mock.Mock(name="gemini_offline")),
):
    import main
    import bot_kickoff
    import bot_policy
    import run_context
    from chat_pipeline import stream_response
    from channels import CHANNEL_WEB_REMOTE, Principal
    from routers import bot_teams as bot_teams_router
    from store import audit, bots, db


class Base(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        patcher = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": str(self.root / "data"), "WORKS_API_TOKEN": "", "WORKS_DISABLE_LOCAL_ACCESS": "1"})
        patcher.start()
        self.addCleanup(patcher.stop)
        (self.root / "data").mkdir()
        db.reset(str(self.root / "data" / "works.db"))
        self.addCleanup(db.close)
        self.team_dir = self.root / "allowed" / "team"
        self.sub = self.team_dir / "scripts"
        self.outside = self.root / "outside"
        for folder in (self.sub, self.outside):
            folder.mkdir(parents=True)
        audit.add_folder(str(self.root / "allowed"), "readwrite")
        self.client = TestClient(main.app)
        res = self.client.post("/api/bot-teams", json={"slug": "video", "name": "Video", "default_work_mode": "auto", "allowed_folders": [str(self.team_dir)], "allowed_tools": ["web_search", "calculate"]})
        self.assertEqual(res.status_code, 201, res.text)
        self.team_id = res.json().get("id") or res.json()["team"]["id"]
        res = self.client.post("/api/bots", json={"team_id": self.team_id, "slug": "auditor", "name": "Auditor"})
        self.assertIn(res.status_code, (200, 201), res.text)
        self.bot_id = res.json()["bot"]["id"]

    def start(self) -> str:
        res = self.client.post(f"/api/bots/{self.bot_id}/kickoff/start")
        self.assertEqual(res.status_code, 200, res.text)
        return res.json()["conversation_id"]

    def tool(self, conversation_id, args, **overrides):
        values = {"channel": "desktop", "conversation_id": conversation_id, "bot_id": self.bot_id, **overrides}
        token = run_context.set_current(dataclasses.replace(run_context.current(), **values))
        try:
            return bot_kickoff.dispatch_propose_bot_config_call("propose_bot_config", args)[0]
        finally:
            run_context._current.reset(token)

    def state(self):
        soul = bots.get_bot_doc(self.bot_id, "soul") or {}
        return bots.get_bot(self.bot_id), soul.get("content"), soul.get("version")

    def approve(self, proposal_id):
        return self.client.post(f"/api/bot-proposals/{proposal_id}/approve")


class KickoffTests(Base):
    def test_greets_once_and_survives_reopen(self) -> None:
        conversation_id = self.start()
        self.assertTrue(conversation_id)
        self.assertIsNone(self.start())
        db.close()  # restart aplikasi: keadaan "sudah diwawancarai" ada di disk
        db.reset(str(self.root / "data" / "works.db"))
        self.assertIsNone(self.start())
        messages = db.rows("SELECT role, content FROM messages WHERE conversation_id = ?", (conversation_id,))
        self.assertEqual([m["role"] for m in messages], ["assistant"])
        self.assertIn("Auditor", messages[0]["content"])
        self.assertIn("first_chat_interview", bot_kickoff.prompt_block(self.bot_id, conversation_id))
        self.assertEqual(bot_kickoff.prompt_block(self.bot_id, "other"), "")

    def test_bot_chat_turn_carries_the_interview(self) -> None:
        conversation = db.row("SELECT * FROM conversations WHERE id = ?", (self.start(),))
        captured: list[str] = []

        def fake_gated(*, start, **_kwargs):
            with mock.patch.object(stream_response, "generate_agentic_stream", side_effect=lambda **kw: captured.append(kw["system_instruction"]) or iter(())):
                list(start())
            yield "done"

        async def turn() -> None:
            async for _ in stream_response._stream_chat_response(
                conversation=conversation, message="hello", user_name="Owner", file_refs=[], file_context=None,
                temporary_file_paths=[], upload_candidates=[], incognito=False, client_history=None,
            ):
                pass

        with (
            mock.patch.object(stream_response, "gated_agentic_stream", side_effect=fake_gated),
            mock.patch.object(stream_response, "set_ai_status"),
            mock.patch.object(stream_response, "schedule_summary_refresh"),
            mock.patch.object(stream_response, "web_search_configured", return_value=False),
        ):
            asyncio.run(turn())
        self.assertIn("first_chat_interview", "".join(captured))

    def test_skip_ends_the_interview(self) -> None:
        conversation_id = self.start()
        self.assertEqual(self.client.post(f"/api/bots/{self.bot_id}/kickoff/skip").status_code, 200)
        self.assertEqual(bot_kickoff.prompt_block(self.bot_id, conversation_id), "")
        self.assertIsNone(self.start())

    def test_old_bots_and_boss_are_not_interviewed(self) -> None:
        old = bots.create_bot(team_id=self.team_id, slug="old", name="Old")
        boss = bots.get_team_boss(self.team_id)
        for bot_id in filter(None, (old["id"], boss and boss["id"])):
            self.assertIsNone(bot_kickoff.start(bot_id))


class ProposalTests(Base):
    def setUp(self) -> None:
        super().setUp()
        self.conversation = self.start()

    def propose(self, **args) -> str:
        result = self.tool(self.conversation, args)
        self.assertEqual(result.get("status"), "pending_owner_decision", result)
        return result["proposal_id"]

    def test_hidden_characters_are_refused_but_emoji_and_arabic_are_kept(self) -> None:  # 35.9 B3
        for args in ({"description": "a\u202eb"}, {"soul": "a\U000e0041b"}, {"style": "detailed", "reason": "x\u200by"}):
            result = self.tool(self.conversation, args)
            self.assertEqual((result.get("error"), "hidden or control characters" in result.get("message", "")), ("invalid_arguments", True), args)
        self.assertEqual(db.rows("SELECT id FROM bot_proposals"), [])
        text = "Team \U0001f468\u200d\U0001f4bb \u0645\u200c\u06cc\nsecond line"
        self.propose(soul=text, description=text, reason=text)
        fields = bot_kickoff._new_bot_fields({"name": "Editor", "description": text, "soul": text})
        self.assertEqual((fields["description"], fields["soul"]), (text, text))
        with self.assertRaises(bot_kickoff.ProposalError):
            bot_kickoff._new_bot_fields({"name": "Ed\u200ditor"})

    def test_export_masks_bot_tokens_and_password_urls_in_soul(self) -> None:  # 35.9 B5
        token = "123456789" + ":" + "AAF" + "k3Jd9_-x" * 4
        bots.set_bot_doc(self.bot_id, "soul", f"token {token} db postgres://admin:{'s3cretPw9'}@db.local/app ok")
        res = self.client.get(f"/api/bot-teams/{self.team_id}/export")
        self.assertEqual(res.status_code, 200, res.text)
        self.assertNotIn(token, res.text)
        self.assertNotIn("s3cretPw9", res.text)
        self.assertIn("db.local/app ok", res.text)

    def test_nothing_changes_without_approval_then_approve_applies_once(self) -> None:
        before = self.state()
        pid = self.propose(soul="Check every fact twice.", style="detailed", folders=[str(self.sub)])
        self.assertEqual(self.state(), before)
        card = self.client.get("/api/bot-proposals", params={"conversation_id": self.conversation}).json()["proposals"][0]
        self.assertEqual((card["status"], card["changes"]["style"], card["before"]["style"]), ("pending", "detailed", "balanced"))
        self.assertEqual(self.approve(pid).json()["proposal"]["status"], "approved")
        bot, soul, _ = self.state()
        self.assertEqual((soul, bot["style_override"], bot["allowed_folders_override"]), ("Check every fact twice.", "detailed", [str(self.sub)]))
        applied = self.state()
        self.assertEqual(self.approve(pid).status_code, 409)
        self.assertEqual(self.state(), applied)

    def test_target_comes_from_run_context_only(self) -> None:
        other = bots.create_bot(team_id=self.team_id, slug="other", name="Other")
        for extra in ({"bot_id": other["id"]}, {"target_bot_id": other["id"]}, {"name": "x"}):
            self.assertEqual(self.tool(self.conversation, {"style": "detailed", **extra})["error"], "invalid_arguments")
        # percakapan milik bot lain tidak bisa dipakai
        self.assertEqual(self.tool(self.conversation, {"style": "detailed"}, bot_id=other["id"])["error"], "not_available")

    def test_only_main_desktop_chat_of_a_non_boss_bot(self) -> None:
        for overrides in ({"subagent": True}, {"channel": "telegram"}, {"bot_id": None}, {"work_mode": "auto"}):
            self.assertEqual(self.tool(self.conversation, {"style": "detailed"}, **overrides)["error"], "not_available")
        self.assertEqual(db.rows("SELECT id FROM bot_proposals"), [])

    def test_invalid_suggestions_are_rejected(self) -> None:
        cases = [
            {"work_mode": "full_access"},
            {"work_mode": "root"},
            {"tools": ["no_such_tool"]},
            {"tools": ["read_file"]},  # di luar allowlist Team
            {"skills": ["nope"]},
            {"mcp": ["nope"]},
            {"folders": [str(self.outside)]},
            {"folders": [str(self.team_dir / "missing")]},
            {"folders": [str(self.sub) + "/../.."]},
            {"folders": ["\\\\server\\share"]},
            {"folders": ["relative"]},
            {"folders": str(self.sub)},
            {"soul": "x" * 8001},
            {"description": "x" * 501},
            {"soul": "key sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"},
            {"reason": "only a reason"},
        ]
        for args in cases:
            self.assertIn("error", self.tool(self.conversation, args), args)
        self.assertEqual(db.rows("SELECT id FROM bot_proposals"), [])

    @unittest.skipUnless(sys.platform == "win32", "junction Windows")
    def test_junction_folder_is_rejected(self) -> None:
        import _winapi

        link = self.team_dir / "link"
        _winapi.CreateJunction(str(self.outside), str(link))
        self.addCleanup(os.rmdir, link)
        self.assertEqual(self.tool(self.conversation, {"folders": [str(link)]})["error"], "folder_not_allowed")

    def test_pending_limit(self) -> None:
        for text in ("a", "b", "c"):
            self.propose(description=text)
        self.assertEqual(self.tool(self.conversation, {"description": "d"})["error"], "too_many_pending")

    def test_only_owner_desktop_can_decide(self) -> None:
        pid = self.propose(style="detailed")
        before = self.state()
        with mock.patch.object(bot_teams_router, "principal_for", return_value=Principal(CHANNEL_WEB_REMOTE, "dev-1")):
            self.assertEqual(self.approve(pid).status_code, 403)
            self.assertEqual(self.client.post(f"/api/bot-proposals/{pid}/decline").status_code, 403)
        self.assertEqual(self.state(), before)

    def test_declined_cannot_be_approved(self) -> None:
        pid = self.propose(style="detailed")
        before = self.state()
        self.assertEqual(self.client.post(f"/api/bot-proposals/{pid}/decline").json()["proposal"]["status"], "declined")
        self.assertEqual(self.approve(pid).status_code, 409)
        self.assertEqual(self.state(), before)

    def test_stale_suggestion_expires(self) -> None:
        pid = self.propose(style="detailed")
        bots.set_bot_doc(self.bot_id, "soul", "Edited by the owner.")
        before = self.state()
        res = self.approve(pid)
        self.assertEqual((res.status_code, res.json()["detail"]["code"]), (409, "proposal_stale"))
        self.assertEqual(self.state(), before)
        self.assertEqual(bots.get_bot_proposal(pid)["status"], "expired")

    def test_archived_bot_cannot_be_approved(self) -> None:
        pid = self.propose(style="detailed")
        bots.archive_bot(self.bot_id)
        self.assertEqual(self.approve(pid).status_code, 409)
        self.assertIsNone(bots.get_bot(self.bot_id)["style_override"])

    def test_team_narrowed_after_suggestion_blocks_approve(self) -> None:
        pid = self.propose(folders=[str(self.sub)])
        db.execute("UPDATE bot_teams SET allowed_folders = '[]' WHERE id = ?", (self.team_id,))
        self.assertEqual(self.approve(pid).status_code, 409)
        self.assertIsNone(bots.get_bot(self.bot_id)["allowed_folders_override"])

    def test_apply_is_atomic(self) -> None:
        pid = self.propose(style="detailed", soul="New soul")
        before = self.state()
        with mock.patch.object(bots, "set_bot_doc", side_effect=ValueError("boom")):
            self.assertGreaterEqual(self.approve(pid).status_code, 400)
        self.assertEqual(self.state(), before)
        self.assertEqual(bots.get_bot_proposal(pid)["status"], "pending")

    def test_tool_is_offered_despite_team_allowlist_and_audit_has_no_content(self) -> None:
        policy = bot_policy.resolve(self.team_id, self.bot_id, channel="desktop")
        self.assertTrue(policy.allows_tool("propose_bot_config"))
        self.assertIsNone(bot_policy.check_tool_dispatch("propose_bot_config", {}, policy))
        self.propose(soul="SECRET-MARKER soul text")
        self.assertNotIn("SECRET-MARKER", str(db.rows("SELECT * FROM audit_log")))


if __name__ == "__main__":
    unittest.main()


class FirstMessageConversationTests(Base):
    """35.5b: pesan pertama ke Bot tanpa wawancara harus lewat percakapan ber-``bot_id`` (bukan chat biasa)."""

    def open(self, bot_id: str):
        return self.client.post(f"/api/bots/{bot_id}/conversation")

    def send(self, conversation_id: str) -> list[dict]:
        captured: list[dict] = []

        def fake_gated(*, start, **_kwargs):
            with mock.patch.object(stream_response, "generate_agentic_stream", side_effect=lambda **kw: captured.append({**kw, "run": run_context.current()}) or iter(())):
                list(start())
            yield "done"

        with (
            mock.patch.object(stream_response, "gated_agentic_stream", side_effect=fake_gated),
            mock.patch.object(stream_response, "set_ai_status"),
            mock.patch.object(stream_response, "schedule_summary_refresh"),
            mock.patch.object(stream_response, "web_search_configured", return_value=False),
            mock.patch.object(stream_response, "_maybe_generate_title", return_value=None),  # judul memanggil model
        ):
            res = self.client.post("/api/chat/stream", data={"message": "hello", "conversation_id": conversation_id})
        self.assertEqual(res.status_code, 200, res.text)
        return captured

    def test_first_boss_message_uses_soul_notes_and_policy(self) -> None:
        boss_id = bots.get_team_boss(self.team_id)["id"]
        soul = bots.get_bot_doc(boss_id, "soul") or {}
        res = self.client.put(f"/api/bots/{boss_id}/docs/soul", json={"content": "SOUL-MARKER-BOSS", "expected_version": soul.get("version") or 0})
        self.assertEqual(res.status_code, 200, res.text)
        res = self.client.put(f"/api/bot-teams/{self.team_id}/docs/notes", json={"content": "NOTES-MARKER-TEAM"})
        self.assertEqual(res.status_code, 200, res.text)
        conversation_id = self.open(boss_id).json()["conversation_id"]
        row = db.row("SELECT team_id, bot_id FROM conversations WHERE id = ?", (conversation_id,))
        self.assertEqual((row["team_id"], row["bot_id"]), (self.team_id, boss_id))
        turn = self.send(conversation_id)[0]
        self.assertIn("SOUL-MARKER-BOSS", turn["system_instruction"])
        self.assertIn("NOTES-MARKER-TEAM", turn["system_instruction"])
        policy = bot_policy.resolve_for_conversation(row, "desktop")
        self.assertEqual((turn["run"].team_id, turn["run"].bot_id), (self.team_id, boss_id))
        self.assertEqual(bot_policy.check_tool_dispatch("run_command", {}, policy)["error"], "bot_policy_denied")
        names = {d.name for tool in turn["tools"] for d in (getattr(tool, "function_declarations", None) or [])}
        self.assertIn("calculate", names)
        self.assertNotIn("run_command", names)
        # New chat (tanpa conversation_id) tetap chat biasa.
        self.send("")
        self.assertEqual(db.row("SELECT COUNT(*) AS n FROM conversations WHERE bot_id IS NULL")["n"], 1)

    def test_resend_reuses_the_empty_conversation_and_interview_stays_first(self) -> None:
        interview = self.open(self.bot_id).json()["conversation_id"]
        self.assertIn("first_chat_interview", bot_kickoff.prompt_block(self.bot_id, interview))
        other = bots.create_bot(team_id=self.team_id, slug="old", name="Old")["id"]
        first = self.open(other).json()["conversation_id"]
        self.assertEqual(self.open(other).json()["conversation_id"], first)
        self.send(first)
        self.assertNotEqual(self.open(other).json()["conversation_id"], first)

    def test_rejects_archived_missing_and_remote(self) -> None:
        self.assertEqual(self.open("nope").status_code, 404)
        with mock.patch.object(bot_teams_router, "principal_for", return_value=Principal(CHANNEL_WEB_REMOTE, "device")):
            res = self.open(self.bot_id)
        self.assertIn(res.status_code, (401, 403), res.text)
        other = bots.create_bot(team_id=self.team_id, slug="gone", name="Gone")["id"]
        self.assertEqual(self.client.delete(f"/api/bots/{other}").status_code, 200)
        self.assertEqual(self.open(other).status_code, 403)
        self.assertEqual(db.row("SELECT COUNT(*) AS n FROM conversations")["n"], 0)

