"""38.2o: plugin pilihan pemilik dikirim sebagai data (``plugins`` pada chat, goal, bg)."""

from __future__ import annotations

import asyncio
import json
import os
import unittest
from types import SimpleNamespace
from unittest import mock

from fastapi.testclient import TestClient

import background
import goal as goals
import main
import mcp_manager
import plugin_store as ps
import side_chat
import skills_store as ss
import tools_skills
import work_mode
from channels import layer
from conversations import set_engine
from store import bot_teams, bots, chat_data, db
from store import mcp as mcp_store
from test_plugins import make_plugin
from test_skill_choice import BODY, Base
from test_support_patching import patch_main

MARK = "CHOSEN PLUGINS"  # kepala ``rules/lean/chosen-plugins.md``
SERVER = {"files": {"command": "python", "args": ["${CLAUDE_PLUGIN_ROOT}/server.py"]}}


class PluginBase(Base):
    def setUp(self) -> None:
        super().setUp()
        manager = mcp_manager.manager
        for name in ("_connections", "_registry", "_read_only"):
            patcher = mock.patch.object(manager, name, {})
            patcher.start()
            self.addCleanup(patcher.stop)

    def plugin(self, name: str = "notes", *, skills=("note-taker",), servers=None, approve: bool = True, **kwargs) -> None:
        folder = make_plugin(self.src, name=name, skills=skills, servers=servers, **kwargs)
        ps.install("folder", str(folder))
        if approve:
            ps.approve(name)

    def connect(self, server_id: str, *names: str) -> list[str]:
        """Sambungan MCP tiruan; kembalikan nama deklarasinya."""
        manager = mcp_manager.manager
        tools = [SimpleNamespace(name=n, description=f"does {n}", input_schema={"type": "object", "properties": {}},
                                 annotations=SimpleNamespace(read_only_hint=n.startswith("read"))) for n in names]
        manager._connections[server_id] = SimpleNamespace(
            server=mcp_store.get(server_id) or {"id": server_id, "transport": "stdio", "trust": "ask"},
            client=object(), tools=tools, task=None, error=None, warnings=[])
        manager._rebuild_registry()
        return [declared for declared, (sid, _) in manager._registry.items() if sid == server_id]

    def prepare(self, plugins, *, skills=None, **kwargs) -> dict:
        return super().prepare(skills, plugins=plugins, **kwargs)

    def turn(self, plugins, **kwargs) -> str:
        self.calls.clear()
        self.prepared = self.prepare(plugins, **kwargs)
        self.run_turn(self.prepared)
        self.assertEqual(len(self.calls), 1, "model dipanggil sekali")
        return self.calls[0]["system_instruction"]

    def declared(self) -> list[str]:
        return [d.name for tool in self.calls[-1]["tools"] for d in tool.function_declarations or []]

    def recorded(self, row: dict, key: str = "plugins") -> list[str]:
        import json

        log = row.get("context_log")
        return (json.loads(log) if isinstance(log, str) else log or {}).get(key, [])

    def bot(self, **allowed) -> dict:
        team_id = bot_teams.list_teams()[0]["id"]
        values = {"allowed_tools": ["use_skill"], "allowed_skills": [], "allowed_mcp": [], **allowed}
        bot_teams.update_team(team_id, **values)
        bot_id = bots.create_bot(team_id, "pena", "Pena", **{f"{key}_override": value for key, value in values.items()})["id"]
        return {"team_id": team_id, "bot_id": bot_id}


class RejectionTests(PluginBase):
    def test_a_plugin_that_is_not_installed_or_not_approved(self) -> None:
        self.plugin("pending", skills=("p-skill",), approve=False)
        self.refused("plugin_not_found", ["tidak-ada"])
        self.refused("plugin_not_found", ["pending"])
        self.refused("plugin_not_found", ["../pdf"])

    def test_a_plugin_with_nothing_turned_on(self) -> None:
        self.plugin()
        ss.set_enabled("note-taker", False)
        self.refused("plugin_disabled", ["notes"])
        self.plugin("srv", skills=(), servers=SERVER)
        mcp_store.set_status("srv-files", "disabled")
        self.refused("plugin_disabled", ["srv"])
        self.plugin("kosong", skills=(), extra_files={"commands/x.md": "x"})
        self.refused("plugin_disabled", ["kosong"])

    def test_a_plugin_folder_changed_outside_of_an_approval(self) -> None:
        self.plugin(extra_files={"server.py": "print(1)"})
        live = ps.plugins_dir() / "notes"
        (live / "__pycache__").mkdir()
        (live / "__pycache__" / "server.cpython-313.pyc").write_bytes(b"cache")
        self.assertIn(MARK, self.turn(["notes"]))  # cache Python dari server yang jalan bukan perubahan
        (live / "server.py").write_text("print(2)", encoding="utf-8")
        self.refused("plugin_tampered", ["notes"])

    def test_a_plugin_skill_changed_outside_of_an_approval(self) -> None:
        self.plugin()
        (ss.skills_dir() / "note-taker" / "SKILL.md").write_text("disusupi", encoding="utf-8")
        self.refused("plugin_tampered", ["notes"])

    def test_more_than_three_duplicates_and_blank_names_are_refused(self) -> None:
        self.refused("plugins_invalid", ["a", "b", "c", "d"])
        self.refused("plugins_invalid", ["notes", "notes"])
        self.refused("plugins_invalid", [" "])

    def test_one_bad_plugin_refuses_the_whole_message(self) -> None:
        self.plugin()
        self.refused("plugin_not_found", ["notes", "tidak-ada"])

    def test_only_the_owner_on_desktop_or_web_remote_may_choose(self) -> None:
        self.plugin()
        for channel in ("email", "webhook", "scheduler", "telegram", "whatsapp"):
            with self.subTest(channel):
                self.refused("plugins_owner_only", ["notes"], channel=channel)
        for channel in ("desktop", "web-remote"):
            with self.subTest(channel):
                self.assertIn(MARK, self.turn(["notes"], channel=channel))

    def test_a_conversation_opened_by_an_email_or_webhook_is_refused(self) -> None:
        self.plugin()
        for origin in ("email", "webhook"):
            cid = chat_data.create_conversation()["id"]
            db.execute("UPDATE conversations SET origin_channel = ? WHERE id = ?", (origin, cid))
            with self.subTest(origin):
                self.refused("plugins_others_conversation", ["notes"], conversation_id=cid)

    def test_an_external_engine_has_no_plugin_choice(self) -> None:
        self.plugin()
        self.turn(None)
        cid = self.prepared["conversation"]["id"]
        set_engine(cid, "claude_code", None)
        self.refused("plugins_unavailable_here", ["notes"], conversation_id=cid)

    def test_a_bot_only_uses_a_plugin_it_is_allowed(self) -> None:
        self.plugin(servers=SERVER)
        self.connect("notes-files", "read_note")
        bot = self.bot(allowed_skills=["note-taker"])
        self.refused("plugin_not_allowed", ["notes"], **bot)  # server-nya tidak diizinkan
        bot_teams.update_team(bot["team_id"], allowed_mcp=["notes-files"])
        bots.update_bot(bot["bot_id"], allowed_mcp_override=["notes-files"])
        self.assertIn(MARK, self.turn(["notes"], **bot))
        bots.update_bot(bot["bot_id"], allowed_skills_override=[])
        self.refused("plugin_not_allowed", ["notes"], conversation_id=self.prepared["conversation"]["id"])

    def test_with_skills_switched_off_only_the_connector_is_left(self) -> None:
        self.plugin()
        self.plugin("srv", skills=("s-skill",), servers=SERVER)
        with mock.patch.object(tools_skills, "skill_tools_enabled", lambda: False):
            self.refused("plugin_disabled", ["notes"])
            system = self.turn(["srv"])
        self.assertIn("srv-files", system)
        self.assertNotIn("s-skill", system)

    def test_http_route_takes_repeated_fields_and_keeps_the_error_code(self) -> None:
        response = TestClient(main.app).post("/api/chat/stream", data={"message": "halo", "plugins": ["tidak-ada", "lagi"]})
        self.assertEqual(response.status_code, 404, response.text)
        self.assertEqual(response.json()["detail"]["code"], "plugin_not_found")
        self.assertEqual(db.scalar("SELECT count(*) FROM conversations"), 0)


class TurnTests(PluginBase):
    def setUp(self) -> None:
        super().setUp()
        self.plugin(servers=SERVER)
        self.tools = self.connect("notes-files", "read_note", "write_note")
        self.other = self.connect("lain", "read_other", "write_other")

    def test_skills_and_connector_are_ready_in_classic_and_lean(self) -> None:
        for profile in ("classic", "lean"):
            with self.subTest(profile), mock.patch.dict(os.environ, {"AI_CONTEXT_PROFILE": profile}):
                system = self.turn(["notes"])
                self.assertIn(MARK, system)
                self.assertIn("note-taker", system)
                for name in self.tools:
                    self.assertIn(name, system)
                    self.assertIn(name, self.declared())
                self.assertIn("use_skill", self.declared())
                self.assertEqual(self.recorded(self.user_rows()[-1]), ["notes"])

    def test_the_lazy_catalog_still_declares_the_chosen_connector_only(self) -> None:
        with mock.patch.dict(os.environ, {"WORKS_LAZY_TOOLS_THRESHOLD": "1"}):
            self.turn(["notes"])
            declared = self.declared()
            self.assertEqual(len(declared), len(set(declared)), "tidak ada deklarasi ganda")
            self.assertTrue(set(self.tools) <= set(declared), declared)
            self.assertFalse(set(self.other) & set(declared), declared)

    def test_a_connector_that_is_not_connected_is_said_so(self) -> None:
        del mcp_manager.manager._connections["notes-files"]
        mcp_manager.manager._rebuild_registry()
        self.assertIn('"connected": false', self.turn(["notes"]))

    def test_without_plugins_nothing_is_added_and_the_choice_lasts_one_message(self) -> None:
        with mock.patch.dict(os.environ, {"WORKS_LAZY_TOOLS_THRESHOLD": "1"}):
            self.assertNotIn(MARK, self.turn(None))
            self.assertEqual(self.recorded(self.user_rows()[-1]), [])
            self.turn(["notes"])
            self.assertNotIn(MARK, self.turn(None, conversation_id=self.prepared["conversation"]["id"]))
            self.assertFalse(set(self.tools) & set(self.declared()))

    def test_skills_that_are_off_or_not_for_the_model_are_not_listed(self) -> None:
        self.plugin("dua", skills=("hidup", "mati", "manual"))
        ss.set_enabled("mati", False)
        db.execute("UPDATE agent_skills SET disable_model_invocation = 1 WHERE name = 'manual'")
        system = self.turn(["dua"])
        self.assertIn('"hidup"', system)
        self.assertNotIn('"mati"', system)
        self.assertNotIn('"manual"', system)
        result, _ = tools_skills.dispatch_skill_tool_call("use_skill", {"name": "manual"})
        self.assertEqual(result["error"], "model_invocation_disabled")

    def test_nothing_is_loosened_by_the_choice(self) -> None:
        cid = chat_data.create_conversation()["id"]
        work_mode.set_mode(cid, "plan")
        write = next(name for name in self.tools if name.endswith("write_note"))
        with mock.patch.dict(os.environ, {"WORKS_LAZY_TOOLS_THRESHOLD": "1"}):
            self.turn(["notes"], conversation_id=cid)
        self.assertNotIn(write, self.declared())  # Plan tetap menyaring tool berefek samping
        self.assertFalse(mcp_manager.manager.classify(write)["auto"])

    def test_skills_and_plugins_are_recorded_together_and_replayed(self) -> None:
        self.install("pdf-tools")
        system = self.turn(["notes"], skills=["pdf-tools"])
        self.assertIn(BODY, system)
        row = self.user_rows()[-1]
        self.assertEqual((self.recorded(row, "skills"), self.recorded(row)), (["pdf-tools"], ["notes"]))
        cid = self.prepared["conversation"]["id"]
        answer = db.row("SELECT id FROM messages WHERE role = 'assistant'")["id"]
        self.assertIn(MARK, self.turn(None, conversation_id=cid, regenerate_of=answer))
        self.assertIn(MARK, self.turn(None, conversation_id=cid, channel="scheduler", recorded_message={"context_log": {"plugins": ["notes"]}}))
        ss.set_enabled("note-taker", False)
        mcp_store.set_status("notes-files", "disabled")
        self.refused("plugin_disabled", None, conversation_id=cid, regenerate_of=answer)

    def test_a_card_continuation_keeps_the_connector_tools(self) -> None:
        for profile in ("classic", "lean"):
            with self.subTest(profile):
                self.continued(profile)

    def continued(self, profile: str, **where) -> None:
        resumed: list[dict] = []

        def paused(**kwargs):
            self.calls.append(kwargs)
            state = {"tool_name": "ask_user_question", "model": "gemini-3.1-flash-lite", "system_instruction": kwargs["system_instruction"],
                     "contents": [{"role": "user", "parts": [{"text": "q"}]}], "max_output_tokens": 1024}
            yield ("__paused__", "ask_user_question",
                   {"questions": [{"question": "Q?", "header": "H", "options": [{"label": "a"}, {"label": "b"}]}]}, state)

        def resume(**kwargs):
            resumed.append(kwargs)
            yield "lanjut"

        with mock.patch.dict(os.environ, {"AI_CONTEXT_PROFILE": profile, "WORKS_LAZY_TOOLS_THRESHOLD": "1"}):
            with patch_main("generate_agentic_stream", paused):
                self.turn(["notes"], **where)
            pending_id = db.scalar("SELECT id FROM pending_tool_calls ORDER BY rowid DESC LIMIT 1")
            with patch_main("resume_agentic_stream", resume):
                response = TestClient(main.app).post("/api/chat/ask-user-response",
                                                     json={"pending_id": pending_id, "answers": [{"question": "Q?", "selected": ["a"]}]})
        self.assertEqual(response.status_code, 200, response.text)
        declared = [d.name for tool in resumed[0]["tools"] for d in tool.function_declarations or []]
        self.assertTrue(set(self.tools) <= set(declared), declared)
        self.assertFalse(set(self.other) & set(declared), declared)


class IncognitoTests(PluginBase):
    """Incognito tidak punya ``use_skill``: isi skill plugin ikut prompt seperti skill pilihan; connector masih ditolak."""

    def block(self, name: str) -> str:
        return tools_skills.chosen_block([tools_skills.load_result(name, count=False)])

    def test_a_plugin_with_skills_only_is_injected_and_saves_nothing(self) -> None:
        self.plugin()
        system = self.turn(["notes"], incognito="true")
        self.assertIn(self.block("note-taker"), system)
        self.assertNotIn(MARK, system)  # blok itu menyuruh use_skill, yang tidak ada di sini
        self.assertNotIn("use_skill", self.declared())
        self.assertEqual(db.scalar("SELECT count(*) FROM messages"), 0)
        self.assertEqual(db.scalar("SELECT use_count FROM agent_skills WHERE name = 'note-taker'"), 0)

    def test_the_same_skill_chosen_twice_is_injected_once(self) -> None:
        self.plugin()
        system = self.turn(["notes"], skills=["note-taker"], incognito="true")
        self.assertEqual(system.count(self.block("note-taker")), 1)
        self.assertEqual([s["name"] for s in self.prepared["chosen_skills"]], ["note-taker"])

    def test_a_plugin_with_a_connector_is_refused_whole(self) -> None:
        self.plugin()
        self.plugin("srv", skills=("s-skill",), servers=SERVER)
        self.refused("plugins_unavailable_here", ["notes", "srv"], incognito="true")


class SideChatTests(PluginBase):
    def setUp(self) -> None:
        super().setUp()
        self.plugin(servers=SERVER)
        self.tools = self.connect("notes-files", "read_note", "write_note")
        self.other = self.connect("lain", "read_other")

    def parent(self, **scope) -> tuple[str, str]:
        """Percakapan induk dengan satu tab side chat: (id percakapan, id tab)."""
        self.turn(None, **scope)
        cid = self.prepared["conversation"]["id"]
        answer = db.scalar("SELECT id FROM messages WHERE conversation_id = ? AND role = 'assistant'", (cid,))
        return cid, side_chat.create_tab(cid, answer, [])["id"]

    def side_messages(self, tab: str) -> list[dict]:
        return json.loads(db.scalar("SELECT messages FROM side_chats WHERE id = ?", (tab,)))

    def test_a_side_chat_uses_the_plugin_and_records_it_on_its_own_message(self) -> None:
        cid, tab = self.parent()
        rows = len(self.user_rows())
        system = self.turn(["notes"], side_chat_id=tab)
        self.assertIn(MARK, system)
        self.assertTrue(set(self.tools) <= set(self.declared()), self.declared())
        self.assertFalse(set(self.other) & set(system.split()), "connector lain tidak disebut")
        self.assertIn("use_skill", self.declared())
        self.assertEqual(len(self.user_rows()), rows, "tidak ada pesan baru di chat utama")
        user = self.side_messages(tab)[0]
        self.assertEqual(user["context_log"], {"plugins": ["notes"]})
        self.assertEqual(tools_skills.recorded_chosen(user, "plugins", tools_skills.MAX_PLUGINS), ["notes"])
        self.turn(None, side_chat_id=tab)
        self.assertNotIn(MARK, self.calls[0]["system_instruction"], "pilihan berlaku satu giliran")

    def test_a_refused_choice_leaves_the_side_chat_untouched(self) -> None:
        cid, tab = self.parent()
        self.refused("plugin_not_found", ["tidak-ada"], side_chat_id=tab)
        self.assertEqual(self.side_messages(tab), [])

    def test_the_parent_bot_policy_applies_without_a_conversation_id(self) -> None:
        bot = self.bot(allowed_skills=["note-taker"])
        cid, tab = self.parent(**bot)  # server plugin tidak diizinkan untuk Bot ini
        self.refused("plugin_not_allowed", ["notes"], side_chat_id=tab)
        self.refused("plugin_not_allowed", ["notes"], side_chat_of=cid)

    def test_a_parent_opened_by_an_email_or_webhook_is_refused(self) -> None:
        cid, tab = self.parent()
        db.execute("UPDATE conversations SET origin_channel = 'email' WHERE id = ?", (cid,))
        self.refused("plugins_others_conversation", ["notes"], side_chat_id=tab)
        self.refused("plugins_others_conversation", ["notes"], side_chat_of=cid)

    def test_a_parent_on_an_external_agent_still_has_it_in_the_side_chat(self) -> None:
        cid, tab = self.parent()
        set_engine(cid, "claude_code", None)
        self.assertIn(MARK, self.turn(["notes"], side_chat_id=tab))  # side chat selalu memakai loop Works
        self.refused("plugins_unavailable_here", ["notes"], conversation_id=cid)

    def test_a_side_chat_of_an_incognito_chat_follows_incognito(self) -> None:
        cid, tab = self.parent()
        self.refused("plugins_unavailable_here", ["notes"], side_chat_of=cid, incognito="true")

    def test_a_card_continuation_in_a_side_chat_keeps_the_connector_tools(self) -> None:
        for profile in ("classic", "lean"):
            with self.subTest(profile):
                cid, tab = self.parent()
                TurnTests.continued(self, profile, side_chat_id=tab)


class GoalTests(PluginBase):
    def setUp(self) -> None:
        super().setUp()
        self.plugin()
        self.cid = chat_data.create_conversation()["id"]
        self.client = TestClient(main.app)

    def put(self, **body):
        return self.client.put(f"/api/conversations/{self.cid}/goal", json={"text": "selesaikan", **body})

    def test_a_bad_plugin_sets_no_goal(self) -> None:
        response = self.put(plugins=["tidak-ada"])
        self.assertEqual(response.status_code, 404, response.text)
        self.assertIsNone(goals.get(self.cid))

    def test_the_first_goal_turn_gets_the_plugin_and_the_next_does_not(self) -> None:
        self.assertEqual(self.put(plugins=["notes"]).status_code, 200)
        learning = mock.MagicMock(update_frame=mock.AsyncMock(return_value=None))
        with patch_main("learning_turn", learning), mock.patch.object(goals, "judge_after_turn", mock.Mock(return_value=None)):
            self.assertIn(MARK, self.turn(None, conversation_id=self.cid, message="Begin working on the goal."))
            self.assertEqual(self.recorded(self.user_rows()[-1]), ["notes"])
            self.assertNotIn(MARK, self.turn(None, conversation_id=self.cid, message="Continue working toward the goal."))

    def test_an_outside_channel_does_not_take_the_goal_plugins(self) -> None:
        self.put(plugins=["notes"])
        self.assertEqual(self.prepare(None, conversation_id=self.cid, channel="telegram")["chosen_plugins"], [])

    def test_a_goal_plugin_that_became_unusable_refuses_once(self) -> None:
        self.put(plugins=["notes"])
        ss.set_enabled("note-taker", False)
        self.refused("plugin_disabled", None, conversation_id=self.cid)
        self.assertEqual(self.prepare(None, conversation_id=self.cid)["chosen_plugins"], [])

    def test_a_new_or_cleared_goal_forgets_the_old_choice(self) -> None:
        self.put(plugins=["notes"])
        self.put()
        self.assertEqual(self.prepare(None, conversation_id=self.cid)["chosen_plugins"], [])
        self.put(plugins=["notes"])
        self.client.delete(f"/api/conversations/{self.cid}/goal")
        self.assertIsNone(db.row("SELECT 1 FROM app_settings WHERE key = ?", (f"goal_plugins:{self.cid}",)))


class BackgroundTests(PluginBase):
    def test_a_bad_plugin_starts_no_run(self) -> None:
        response = TestClient(main.app).post("/api/background", json={"instruction": "kerjakan", "plugins": ["tidak-ada"]})
        self.assertEqual(response.status_code, 404, response.text)
        self.assertEqual(db.scalar("SELECT count(*) FROM background_runs"), 0)

    def test_the_plugins_travel_to_the_background_turn(self) -> None:
        self.plugin()
        seen: dict = {}

        async def start_chat(principal, prepared, **kwargs):
            seen.update(prepared)
            raise RuntimeError("cukup sampai di sini")

        with mock.patch.object(layer, "start_chat", start_chat), self.assertRaises(background.BackgroundError):
            asyncio.run(background.start_bg("kerjakan", plugins=["notes"]))
        self.assertEqual([p["name"] for p in seen["chosen_plugins"]], ["notes"])


if __name__ == "__main__":
    unittest.main()
