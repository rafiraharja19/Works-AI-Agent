"""38.1b: skill pilihan pemilik dikirim sebagai data (``skills`` pada chat, goal, bg)."""

from __future__ import annotations

import asyncio
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi import HTTPException
from fastapi.testclient import TestClient

import background
import goal as goals
import main
import offline_stubs
import run_context
import side_chat
import skills_store as ss
import tools_skills
from chat_pipeline import engine_turn, stream_response
from channels import layer
from cli_engine.registry import registry
from cli_engine.session_manager import sessions
from cli_engine.testing.contract import set_enabled
from cli_engine.testing.fake_engine import FakeEngine
from conversations import get_or_create_conversation, set_engine
from store import bot_teams, bots, chat_data, db
from test_skills import write_skill
from test_support_patching import patch_main

BODY = "Lakukan hal pertama"  # baris badan SKILL.md dari ``write_skill``


class Base(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.src = self.root / "sumber"
        (self.root / "data").mkdir()
        self.src.mkdir()
        env = {"WORKS_DATA_DIR": str(self.root / "data"), "WORKS_SKILLS_DIR": str(self.root / "skills"), "WORKS_API_TOKEN": "",
               "WORKS_DISABLE_LOCAL_ACCESS": "1", "AI_CONTEXT_PROFILE": "classic", "AI_CANARY_MODE": "all",
               "AI_CONVERSATION_TREE": "on"}
        patcher = mock.patch.dict(os.environ, env)
        patcher.start()
        self.addCleanup(patcher.stop)
        db.reset(str(self.root / "data" / "works.db"))
        self.addCleanup(db.close)
        offline_stubs.block(self, "generate", "embed")
        self.calls: list[dict] = []
        self.script: list = ["ok"]

        def model(**kwargs):
            self.calls.append(kwargs)
            yield from self.script

        for patcher in (
            patch_main("generate_agentic_stream", model),
            patch_main("schedule_summary_refresh", lambda *a, **k: None),
            patch_main("_maybe_generate_title", lambda **k: None),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)
        # ``prepare`` memakai run_in_channel di thread utama; kembalikan kanal agar tidak bocor ke modul lain.
        self.addCleanup(run_context._current.reset, run_context.set_current(run_context.RunContext()))

    def install(self, name: str = "pdf-tools", *, extra: str = "", body: str | None = None, files=None) -> None:
        folder = write_skill(self.src, name=name, extra=extra, files=files)
        if body is not None:
            path = folder / "SKILL.md"
            path.write_text(path.read_text(encoding="utf-8") + body, encoding="utf-8")
        if ss.stage(folder, source="folder").get("proposal"):
            ss.approve(name)

    def prepare(self, skills, *, channel: str = "desktop", message: str = "halo", **overrides) -> dict:
        args = dict(
            message=message, conversation_id=None, incognito="false", history="[]", files=[], file_url=None,
            file_references=None, user_name="Pengguna", repair_hint=None, x_response_protocol="2", skills=skills,
        )
        return run_context.run_in_channel(channel, stream_response._prepare_chat_stream, **{**args, **overrides})

    def run_turn(self, prepared: dict) -> list[dict]:
        async def run() -> list[dict]:
            frames = []
            try:
                async for raw in stream_response._stream_chat_response(**prepared):
                    if raw.strip().startswith("data:"):
                        frames.append(json.loads(raw.strip()[5:]))
            finally:
                await sessions.stop_all()
            return frames

        return asyncio.run(run())

    def turn(self, skills, **kwargs) -> str:
        """Jalankan satu giliran penuh; kembalikan system instruction yang sampai ke model."""
        self.calls.clear()
        self.prepared = self.prepare(skills, **kwargs)
        self.run_turn(self.prepared)
        self.assertEqual(len(self.calls), 1, "model dipanggil sekali")
        return self.calls[0]["system_instruction"]

    def refused(self, code: str, skills, **kwargs) -> HTTPException:
        before = db.scalar("SELECT count(*) FROM conversations")
        with self.assertRaises(HTTPException) as caught:
            self.prepare(skills, **kwargs)
        self.assertEqual(caught.exception.detail["code"], code)
        self.assertEqual(db.scalar("SELECT count(*) FROM conversations"), before, "tidak ada percakapan baru")
        return caught.exception

    def user_rows(self) -> list[dict]:
        return db.rows("SELECT * FROM messages WHERE role = 'user' ORDER BY rowid")

    def recorded(self, row: dict) -> list[str]:
        log = row.get("context_log")
        return (json.loads(log) if isinstance(log, str) else log or {}).get("skills", [])


class RejectionTests(Base):
    def test_each_unusable_skill_is_refused_before_a_conversation_exists(self) -> None:
        self.install("mati")
        ss.set_enabled("mati", False)
        self.install("rusak")
        (ss.skills_dir() / "rusak" / "SKILL.md").write_text("disusupi", encoding="utf-8")
        self.install("butuh", extra="required_environment_variables: [WORKS_TIDAK_ADA_38_1B]\n")
        self.install("dihapus")
        ss.soft_delete("dihapus")
        self.refused("skill_not_found", ["tidak-ada"])
        self.refused("skill_not_found", ["dihapus"])
        self.refused("skill_disabled", ["mati"])
        self.refused("skill_tampered", ["rusak"])
        self.refused("skill_requirements_unmet", ["butuh"])

    def test_more_than_five_duplicates_and_blank_names_are_refused(self) -> None:
        self.refused("skills_invalid", [f"s{i}" for i in range(6)])
        self.refused("skills_invalid", ["pdf-tools", "pdf-tools"])
        self.refused("skills_invalid", [" "])

    def test_one_bad_skill_refuses_the_whole_message(self) -> None:
        self.install()
        self.refused("skill_not_found", ["pdf-tools", "tidak-ada"])
        self.assertEqual(ss.get("pdf-tools")["use_count"], 0)

    def test_skills_switched_off_are_refused(self) -> None:
        self.install()
        with mock.patch.object(tools_skills, "skill_tools_enabled", lambda: False):
            self.refused("skills_off", ["pdf-tools"])

    def test_only_the_owner_on_desktop_or_web_remote_may_choose(self) -> None:
        self.install()
        for channel in ("email", "webhook", "scheduler", "telegram", "whatsapp"):
            with self.subTest(channel):
                self.refused("skills_owner_only", ["pdf-tools"], channel=channel)
        for channel in ("desktop", "web-remote"):
            with self.subTest(channel):
                self.assertIn(BODY, self.turn(["pdf-tools"], channel=channel))

    def test_a_conversation_opened_by_an_email_or_webhook_is_refused(self) -> None:
        self.install()
        for origin in ("email", "webhook"):
            cid = chat_data.create_conversation()["id"]
            db.execute("UPDATE conversations SET origin_channel = ? WHERE id = ?", (origin, cid))
            with self.subTest(origin):
                self.refused("skills_others_conversation", ["pdf-tools"], conversation_id=cid)

    def side_tab(self, **scope) -> tuple[str, str]:
        self.turn(None, **scope)
        cid = self.prepared["conversation"]["id"]
        answer = db.scalar("SELECT id FROM messages WHERE conversation_id = ? AND role = 'assistant'", (cid,))
        return cid, side_chat.create_tab(cid, answer, [])["id"]

    def test_a_side_chat_takes_a_skill_and_records_it_on_its_own_message(self) -> None:
        self.install()
        cid, tab = self.side_tab()
        self.assertIn(BODY, self.turn(["pdf-tools"], side_chat_id=tab))
        messages = json.loads(db.scalar("SELECT messages FROM side_chats WHERE id = ?", (tab,)))
        self.assertEqual(self.recorded(messages[0]), ["pdf-tools"])
        self.assertEqual(ss.get("pdf-tools")["use_count"], 1)

    def test_a_side_chat_of_an_incognito_chat_takes_a_skill_and_writes_no_message(self) -> None:
        self.install()
        cid, tab = self.side_tab()
        self.assertIn(BODY, self.turn(["pdf-tools"], side_chat_of=cid, incognito="true"))
        self.assertEqual(db.scalar("SELECT messages FROM side_chats WHERE id = ?", (tab,)), "[]")

    def test_a_side_chat_keeps_the_parent_checks(self) -> None:
        self.install("boleh")
        self.install("terlarang")
        team_id = bot_teams.list_teams()[0]["id"]
        bot_teams.update_team(team_id, allowed_tools=["use_skill"], allowed_skills=["boleh", "terlarang"])
        bot_id = bots.create_bot(team_id, "pena", "Pena", allowed_tools_override=["use_skill"], allowed_skills_override=["boleh"])["id"]
        cid, tab = self.side_tab(team_id=team_id, bot_id=bot_id)
        for where in ({"side_chat_id": tab}, {"side_chat_of": cid}, {"side_chat_of": cid, "incognito": "true"}):
            with self.subTest(**where):
                self.refused("skill_not_allowed", ["terlarang"], **where)
        db.execute("UPDATE conversations SET origin_channel = 'webhook' WHERE id = ?", (cid,))
        for where in ({"side_chat_id": tab}, {"side_chat_of": cid, "incognito": "true"}):
            with self.subTest("webhook", **where):
                self.refused("skills_others_conversation", ["boleh"], **where)

    def test_a_bot_only_uses_its_allowed_skills(self) -> None:
        self.install("boleh")
        self.install("terlarang")
        team_id = bot_teams.list_teams()[0]["id"]
        bot_teams.update_team(team_id, allowed_tools=["use_skill"], allowed_skills=["boleh", "terlarang"])
        bot_id = bots.create_bot(team_id, "pena", "Pena", allowed_tools_override=["use_skill"], allowed_skills_override=["boleh"])["id"]
        self.refused("skill_not_allowed", ["terlarang"], team_id=team_id, bot_id=bot_id)
        self.assertIn(BODY, self.turn(["boleh"], team_id=team_id, bot_id=bot_id))
        cid = self.prepared["conversation"]["id"]
        self.refused("skill_not_allowed", ["terlarang"], conversation_id=cid)

    def test_a_bot_that_cannot_use_skills_itself_gets_none(self) -> None:
        self.install("boleh")
        team_id = bot_teams.list_teams()[0]["id"]
        bot_teams.update_team(team_id, allowed_tools=["find_skill"], allowed_skills=["boleh"])
        bot_id = bots.create_bot(team_id, "pena", "Pena", allowed_tools_override=["find_skill"], allowed_skills_override=["boleh"])["id"]
        self.refused("skill_not_allowed", ["boleh"], team_id=team_id, bot_id=bot_id)

    def test_http_route_takes_repeated_fields_and_keeps_the_error_code(self) -> None:
        response = TestClient(main.app).post("/api/chat/stream", data={"message": "halo", "skills": ["tidak-ada", "lagi"]})
        self.assertEqual(response.status_code, 404, response.text)
        self.assertEqual(response.json()["detail"]["code"], "skill_not_found")
        self.assertEqual(db.scalar("SELECT count(*) FROM conversations"), 0)


class TurnTests(Base):
    def test_content_reaches_the_model_in_classic_and_lean_and_is_recorded(self) -> None:
        self.install(files={"references/REF.md": "isi rujukan"})
        for profile in ("classic", "lean"):
            with self.subTest(profile), mock.patch.dict(os.environ, {"AI_CONTEXT_PROFILE": profile}):
                system = self.turn(["pdf-tools"])
                self.assertIn(BODY, system)
                self.assertIn('"approved_by_user": true', system)
                self.assertIn("references/REF.md", system)
                self.assertEqual(self.recorded(self.user_rows()[-1]), ["pdf-tools"])
        self.assertEqual(ss.get("pdf-tools")["use_count"], 2)

    def test_without_skills_nothing_is_added_and_nothing_is_recorded(self) -> None:
        self.install()
        system = self.turn(None)
        self.assertNotIn(BODY, system)
        self.assertNotIn("CHOSEN BY THE USER", system)
        self.assertEqual(self.recorded(self.user_rows()[-1]), [])

    def test_a_choice_lasts_one_message(self) -> None:
        self.install()
        self.turn(["pdf-tools"])
        self.assertNotIn(BODY, self.turn(None, conversation_id=self.prepared["conversation"]["id"]))

    def test_the_owner_may_choose_a_skill_the_model_cannot_load(self) -> None:
        self.install(extra="disable-model-invocation: true\n")
        self.assertIn(BODY, self.turn(["pdf-tools"]))
        result, _ = tools_skills.dispatch_skill_tool_call("use_skill", {"name": "pdf-tools"})
        self.assertEqual(result["error"], "model_invocation_disabled")

    def test_incognito_gets_the_content_and_stores_nothing(self) -> None:
        self.install()
        self.assertIn(BODY, self.turn(["pdf-tools"], incognito="true"))
        self.assertEqual(self.user_rows(), [])

    def test_the_active_path_returns_the_recorded_names(self) -> None:
        self.install()
        self.turn(["pdf-tools"])
        rows = chat_data.active_path(self.prepared["conversation"]["id"])
        self.assertEqual(self.recorded(next(r for r in rows if r["role"] == "user")), ["pdf-tools"])

    def test_regenerate_and_automatic_retry_reload_the_recorded_skills(self) -> None:
        self.install()
        self.turn(["pdf-tools"])
        cid = self.prepared["conversation"]["id"]
        answer = db.row("SELECT id FROM messages WHERE role = 'assistant'")["id"]
        self.assertIn(BODY, self.turn(None, conversation_id=cid, regenerate_of=answer))
        self.assertIn(BODY, self.turn(None, conversation_id=cid, channel="scheduler", recorded_message={"context_log": {"skills": ["pdf-tools"]}}))
        ss.set_enabled("pdf-tools", False)
        self.refused("skill_disabled", None, conversation_id=cid, regenerate_of=answer)

    def test_a_skill_changed_between_choosing_and_sending(self) -> None:
        self.install()
        self.install(body="\nVERSI DUA\n")  # disetujui ulang: isi terbaru yang dipakai
        self.assertIn("VERSI DUA", self.turn(["pdf-tools"]))
        (ss.skills_dir() / "pdf-tools" / "SKILL.md").write_text("diubah di luar persetujuan", encoding="utf-8")
        self.refused("skill_tampered", ["pdf-tools"])

    def test_five_full_size_skills_fit_a_card_continuation(self) -> None:
        names = [f"besar-{i}" for i in range(5)]
        for name in names:
            self.install(name, body="\n" + "kata " * 5000)
        resumed: list[dict] = []

        def paused(**kwargs):
            self.calls.append(kwargs)
            # Seperti loop asli: state kartu menyimpan system instruction yang dipakai giliran itu.
            state = {"tool_name": "ask_user_question", "model": "gemini-3.1-flash-lite", "system_instruction": kwargs["system_instruction"],
                     "contents": [{"role": "user", "parts": [{"text": "q"}]}], "max_output_tokens": 1024}
            yield ("__paused__", "ask_user_question",
                   {"questions": [{"question": "Q?", "header": "H", "options": [{"label": "a"}, {"label": "b"}]}]}, state)

        def resume(**kwargs):
            resumed.append(kwargs["resumable_state"])
            yield "lanjut"

        with patch_main("generate_agentic_stream", paused):
            system = self.turn(names)
        for name in names:
            self.assertIn(f'"name": "{name}"', system)
        self.assertLess(len(system), 140_000)
        pending_id = db.scalar("SELECT id FROM pending_tool_calls")
        with patch_main("resume_agentic_stream", resume):
            response = TestClient(main.app).post("/api/chat/ask-user-response",
                                                 json={"pending_id": pending_id, "answers": [{"question": "Q?", "selected": ["a"]}]})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(resumed[0]["system_instruction"], system)


class GoalTests(Base):
    def setUp(self) -> None:
        super().setUp()
        self.install()
        self.cid = chat_data.create_conversation()["id"]
        self.client = TestClient(main.app)

    def put(self, **body):
        return self.client.put(f"/api/conversations/{self.cid}/goal", json={"text": "selesaikan", **body})

    def test_a_bad_skill_sets_no_goal(self) -> None:
        response = self.put(skills=["tidak-ada"])
        self.assertEqual(response.status_code, 404, response.text)
        self.assertIsNone(goals.get(self.cid))

    def test_the_first_goal_turn_gets_the_skills_and_the_next_does_not(self) -> None:
        self.assertEqual(self.put(skills=["pdf-tools"]).status_code, 200)
        with patch_main("learning_turn", mock.MagicMock()), mock.patch.object(goals, "judge_after_turn", mock.Mock(return_value=None)):
            self.assertIn(BODY, self.turn(None, conversation_id=self.cid, message="Begin working on the goal."))
            self.assertEqual(self.recorded(self.user_rows()[-1]), ["pdf-tools"])
            self.assertNotIn(BODY, self.turn(None, conversation_id=self.cid, message="Continue working toward the goal."))

    def test_an_outside_channel_does_not_take_the_goal_skills(self) -> None:
        self.put(skills=["pdf-tools"])
        self.assertEqual(self.prepare(None, conversation_id=self.cid, channel="telegram")["chosen_skills"], [])

    def test_a_goal_skill_that_became_unusable_refuses_once(self) -> None:
        self.put(skills=["pdf-tools"])
        ss.set_enabled("pdf-tools", False)
        self.refused("skill_disabled", None, conversation_id=self.cid)
        self.assertEqual(self.prepare(None, conversation_id=self.cid)["chosen_skills"], [])

    def test_a_new_or_cleared_goal_forgets_the_old_choice(self) -> None:
        self.put(skills=["pdf-tools"])
        self.put()
        self.assertEqual(self.prepare(None, conversation_id=self.cid)["chosen_skills"], [])
        self.put(skills=["pdf-tools"])
        self.client.delete(f"/api/conversations/{self.cid}/goal")
        self.assertIsNone(db.row("SELECT 1 FROM app_settings WHERE key = ?", (f"goal_skills:{self.cid}",)))


class BackgroundTests(Base):
    def test_a_bad_skill_starts_no_run(self) -> None:
        response = TestClient(main.app).post("/api/background", json={"instruction": "kerjakan", "skills": ["tidak-ada"]})
        self.assertEqual(response.status_code, 404, response.text)
        self.assertEqual(db.scalar("SELECT count(*) FROM background_runs"), 0)

    def test_the_skills_travel_to_the_background_turn(self) -> None:
        self.install()
        seen: dict = {}

        async def start_chat(principal, prepared, **kwargs):
            seen.update(prepared)
            raise RuntimeError("cukup sampai di sini")

        with mock.patch.object(layer, "start_chat", start_chat), self.assertRaises(background.BackgroundError):
            asyncio.run(background.start_bg("kerjakan", skills=["pdf-tools"]))
        self.assertEqual([s["name"] for s in seen["chosen_skills"]], ["pdf-tools"])


class EngineTests(Base):
    def test_the_engine_turn_receives_the_content_and_history_keeps_the_typed_message(self) -> None:
        self.install()
        sent: list[str] = []
        real = sessions.run_turn

        def run_turn(conversation_id, engine_id, spec, message, handler):
            sent.append(message)
            return real(conversation_id, engine_id, spec, message, handler)

        with mock.patch.dict(registry._engines, clear=True), mock.patch.dict(engine_turn.USAGE_ENGINES, {"fake": "claude_code"}), \
                mock.patch.object(sessions, "run_turn", run_turn):
            registry.register(FakeEngine())
            set_enabled("fake", True)
            cid = chat_data.create_conversation()["id"]
            set_engine(cid, "fake", None)
            self.run_turn(self.prepare(["pdf-tools"], conversation_id=cid))
        self.assertEqual(len(sent), 1)
        self.assertIn(BODY, sent[0])
        self.assertTrue(sent[0].endswith("\n\nhalo"), sent[0][-80:])
        self.assertEqual(self.user_rows()[-1]["content"], "halo")


if __name__ == "__main__":
    unittest.main()
