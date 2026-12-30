"""31e.8c2: profil ``lean`` hanya mendeklarasikan tool inti dan yang disiapkan; yang BOLEH tetap bisa dicari dan dijalankan."""

from __future__ import annotations

import asyncio
import dataclasses
import json
import os
import unittest
from types import SimpleNamespace
from unittest import mock

from google.genai import types

import calc_tool
import conversations
import gemini_client
import pending_tool_calls
import run_context
import tool_registry
import tools_open
from agent_context import lookup, registry
from chat_pipeline.turn import resume_common
from providers.anthropic import AnthropicAdapter
from providers.base import TurnRequest
from providers.gemini import _to_sdk_tools, legacy_contents_to_neutral, to_sdk_contents
from providers.openai_compat import OpenAICompatAdapter
from providers.tools import declaration_names
from store import db
from test_agent_context_registry import ALL_MCP, BOT_A, BOT_B, Case, _manager, _policy, _tool
from test_agent_context_use_tool import _chunk, _Models, _calls, _use
from test_bot_kickoff import Base, stream_response
from tools_reminders import PERSONAL_REMINDERS_TOOL  # noqa: F401 - dipakai lewat ``offered``

CORE = frozenset(name for name, row in tool_registry.TOOLS.items() if row.core)
META = {"tool_search", "tool_describe", "dispatch_action"}


class NarrowCase(Case):
    def setUp(self):
        super().setUp()
        patcher = mock.patch.object(lookup, "reachable", registry.reachable)
        patcher.start()
        self.addCleanup(patcher.stop)

    def shown(self, message="halo", plan=False, interview=False):
        offered = self.offered(plan=plan) + [lookup.FIND_TOOL, lookup.USE_TOOL]
        tools_open.bind(offered)
        return offered, tools_open.narrow(offered, tools_open.turn_names(message, "c1", interview, db.rows))

    def opened(self, feature, conversation_id="c1"):
        db.execute("INSERT OR IGNORE INTO conversations (id, title) VALUES (?, 'uji')", (conversation_id,))
        conversations.insert_message(conversation_id, "assistant", "ok", tool_activity=[
            {"id": "a", "name": "open", "input_summary": json.dumps({"name": feature}), "status": "ok"}])


class NarrowTests(NarrowCase):
    def test_plain_chat_declares_core_only_and_the_rest_stays_findable(self):
        for threshold in ("40", "1"):  # MCP lengkap, lalu di balik pintu meta
            with mock.patch.dict(os.environ, {"WORKS_LAZY_TOOLS_THRESHOLD": threshold}):
                offered, declared = self.shown()
                names = declaration_names(declared)
                self.assertLessEqual(names, CORE)
                self.assertLessEqual({"open", "find", "use_tool"}, names)
                self.assertEqual(run_context.current().offered, tuple(offered))  # daftar yang boleh tidak ikut menyusut
                found = {entry.name for entry in registry.build(run_context.current().offered)}
                self.assertLessEqual(ALL_MCP | {"send_message", "create_personal_reminder"}, found)
                self.assertLessEqual(ALL_MCP, set(registry.reachable(run_context.current().offered)))

    def test_declared_never_exceeds_allowed(self):
        for policy, plan in ((BOT_A, False), (BOT_B, False), (None, True)):
            self.context(_policy(**policy) if policy else None)
            offered, declared = self.shown("remind me tomorrow and send a message", plan=plan)
            self.assertLessEqual(declaration_names(declared), declaration_names(offered), (policy, plan))
        self.context(_policy(**BOT_A))
        self.assertNotIn("create_personal_reminder", declaration_names(self.shown("remind me tomorrow")[1]))

    def test_the_keyword_selector_prepares_a_feature_only_for_the_owner(self):
        self.assertIn("create_personal_reminder", declaration_names(self.shown("remind me tomorrow at 9")[1]))
        self.context(channel="email")
        self.assertNotIn("create_personal_reminder", declaration_names(self.shown("remind me tomorrow at 9")[1]))

    def test_a_feature_opened_earlier_in_this_conversation_stays_declared(self):
        self.assertNotIn("send_message", declaration_names(self.shown()[1]))
        self.opened("send_message", "other")
        self.assertNotIn("send_message", declaration_names(self.shown()[1]))
        self.opened("send_message")
        self.assertIn("send_message", declaration_names(self.shown()[1]))
        self.context(_policy(**BOT_B))  # dibuka dulu, izin dicabut kemudian
        self.assertNotIn("send_message", declaration_names(self.shown()[1]))

    def test_the_first_chat_interview_declares_its_tool(self):
        self.assertNotIn("propose_bot_config", tools_open.turn_names("halo", "c1", False, db.rows))
        self.assertIn("propose_bot_config", tools_open.turn_names("halo", "c1", True, db.rows))

    def test_unattended_and_channel_turns_narrow_the_same_way(self):
        for channel in ("scheduler", "telegram"):
            self.context(channel=channel)
            offered, declared = self.shown("remind me tomorrow at 9")
            self.assertLessEqual(declaration_names(declared), declaration_names(offered), channel)
            self.assertEqual("create_personal_reminder" in declaration_names(declared), channel == "telegram", channel)
            self.assertLessEqual(ALL_MCP, set(registry.reachable(run_context.current().offered)), channel)

    def test_a_forbidden_tool_stays_hidden_and_a_dead_server_stays_gone(self):
        self.context(_policy(**BOT_A))
        self.opened("reminder")
        offered, declared = self.shown("remind me tomorrow at 9")
        found = {entry.name for entry in registry.build(run_context.current().offered)}
        self.assertNotIn("create_personal_reminder", declaration_names(declared) | found | set(registry.reachable(run_context.current().offered)))
        self.use(_manager({"gh": (None, [_tool("search")])}))
        self.context()
        offered, declared = self.shown()
        self.assertNotIn("gh__search", declaration_names(declared) | set(registry.reachable(run_context.current().offered)))

    def test_open_returns_the_schemas_of_allowed_tools_only(self):
        self.shown()
        result = tools_open.dispatch("open", {"name": "reminder"})[0]
        self.assertEqual(sorted(result["parameters"]), sorted(result["tools"]))
        self.assertIn("title", result["parameters"]["create_personal_reminder"]["properties"])
        self.assertIn("use_tool", result["how_to_run"])
        self.context(_policy(**BOT_A))
        self.shown()
        self.assertNotIn("create_personal_reminder", json.dumps(tools_open.dispatch("open", {"name": "reminder"})[0]))


class ResumeTests(NarrowCase):
    def resume(self, state, policy=None):
        self.context(policy)
        arguments = SimpleNamespace(conversation_id="c1", resumable_state=state, policy=policy, side_chat_mode=False, side_chat_id=None)
        with mock.patch.dict(os.environ, {"AI_CONTEXT_PROFILE": "lean"}):
            tools = asyncio.run(resume_common.resume_tools(arguments))
        # ``resume_tools`` mengikat lewat ``asyncio.run``, yang menyalin konteks: ikat ulang untuk dibaca uji.
        return tools

    def test_resume_declares_the_saved_list_minus_what_is_no_longer_allowed(self):
        saved = ["create_personal_reminder", "find", "read_file", "use_tool", "web_search"]
        allowed = declaration_names(self.resume({}))
        self.assertEqual(declaration_names(self.resume({"shown_tools": saved})), set(saved) & allowed)
        self.assertNotIn("create_personal_reminder", declaration_names(self.resume({"shown_tools": saved}, _policy(**BOT_A))))

    def test_a_card_saved_without_the_list_keeps_every_tool(self):
        self.assertIn("send_message", declaration_names(self.resume({})))

    def test_saving_a_card_records_what_was_declared(self):
        offered, declared = self.shown()
        saved = {}
        with mock.patch.object(pending_tool_calls.rpc, "pending_tool_call_replace", side_effect=lambda cid, name, state, *a, **k: saved.update(state) or {"outcome": "replaced", "id": "p"}):
            pending_tool_calls.save_pending_tool_call("c1", "ask_user_question", {"contents": [], "questions": []}, questions=[])
        self.assertEqual(saved["shown_tools"], sorted(declaration_names(declared)))


class LoopTests(NarrowCase):
    def run_loop(self, declared, calls, dispatcher):
        models = _Models([_calls(*calls), [_chunk(types.Part(text="done"), finish=True)]])
        with mock.patch.object(gemini_client, "client", SimpleNamespace(models=models)):
            items = list(gemini_client._run_agentic_loop(
                messages=[{"role": "user", "parts": [{"type": "text", "text": "go"}]}], model="m", tools=declared,
                tool_dispatcher=dispatcher, system_instruction=None, temperature=0.7, staged_operations=[]))
        return items, [(p.function_response.name, p.function_response.response) for p in models.received[1][-1].parts]

    def test_use_tool_reaches_allowed_tools_that_are_not_declared(self):
        offered, declared = self.shown()
        seen = []
        _, results = self.run_loop(declared, [("use_tool", _use("gl__search", {"q": "x"}))],
                                   lambda name, args: seen.append(name) or ({"ran": name}, None))
        self.assertEqual(seen, ["gl__search"])
        self.assertEqual(results, [("use_tool", {"ran": "gl__search"})])

    def test_use_tool_also_reaches_a_tool_the_turn_added_after_binding(self):
        offered, declared = self.shown()  # ``run.py`` menambah rumus dan render_* sesudah ``bind``
        _, results = self.run_loop(declared + [calc_tool.CALC_TOOL], [("use_tool", _use(calc_tool.CALC_TOOL_NAME))], lambda name, args: ({}, None))
        self.assertEqual(results[0][1]["error"], "invalid_arguments", results[0][1].get("message"))  # terjangkau: hanya argumennya ditolak

    def test_a_direct_call_of_an_unlisted_tool_points_to_use_tool_only_when_allowed(self):
        self.context(_policy(**BOT_B))
        offered, declared = self.shown()
        seen = []
        _, results = self.run_loop(declared, [("gl__search", {}), ("gh__delete", {})], lambda name, args: seen.append(name) or ({}, None))
        self.assertEqual(seen, [])
        self.assertIn("use_tool", results[0][1]["message"])
        self.assertNotIn("use_tool", results[1][1]["message"])

    def test_history_after_a_card_never_names_an_undeclared_tool(self):
        """Gemini, Anthropic, dan yang kompatibel OpenAI: setiap panggilan di riwayat punya deklarasi di permintaan lanjutan."""
        offered, declared = self.shown("remind me tomorrow")
        models = _Models([_calls(("use_tool", _use("gl__search")), ("create_personal_reminder", {"title": "t", "datetime_iso": "2030-01-01T09:00:00"})),
                          _calls(("ask_user_question", {"questions": [{"question": "Which one do you want?", "header": "Pick", "multiSelect": False,
                                                               "options": [{"label": "a", "description": "a"}, {"label": "b", "description": "b"}]}]}))])
        declared_with_ask = declared + [resume_common.ASK_USER_QUESTION_TOOL]
        with mock.patch.object(gemini_client, "client", SimpleNamespace(models=models)):
            items = list(gemini_client._run_agentic_loop(
                messages=[{"role": "user", "parts": [{"type": "text", "text": "go"}]}], model="m", tools=declared_with_ask,
                tool_dispatcher=lambda name, args: ({"ran": name}, None), system_instruction=None, temperature=0.7, staged_operations=[]))
        state = next(item for item in items if isinstance(item, tuple) and item[0] == "__paused__")[3]
        messages = legacy_contents_to_neutral(state["contents"])
        names = declaration_names(declared_with_ask)
        request = TurnRequest(model="m", messages=messages, tools=declared_with_ask)
        openai = OpenAICompatAdapter.__new__(OpenAICompatAdapter)._body(request, stream=False)
        anthropic = AnthropicAdapter.__new__(AnthropicAdapter)._body(request, stream=False)
        encodings = {
            "gemini": ({p.function_call.name for c in to_sdk_contents(messages) for p in c.parts if p.function_call},
                       {d.name for t in _to_sdk_tools(declared_with_ask) for d in t.function_declarations}),
            "openai": ({call["function"]["name"] for m in openai["messages"] for call in m.get("tool_calls") or []},
                       {t["function"]["name"] for t in openai["tools"]}),
            "anthropic": ({b["name"] for m in anthropic["messages"] if isinstance(m["content"], list) for b in m["content"] if b.get("type") == "tool_use"},
                          {t["name"] for t in anthropic["tools"]}),
        }
        for provider, (called, listed) in encodings.items():
            self.assertEqual(listed, names, provider)
            self.assertIn("use_tool", called, provider)
            self.assertLessEqual(called, listed, provider)


class TurnTests(Base):
    """Daftar yang benar-benar dikirim lewat ``/api/chat/stream``."""

    def send(self, message: str, **form) -> dict:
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
            mock.patch.object(stream_response, "_maybe_generate_title", return_value=None),
        ):
            res = self.client.post("/api/chat/stream", data={"message": message, **form})
        self.assertEqual(res.status_code, 200, res.text)
        return captured[0]

    def test_lean_declares_less_than_it_allows_and_classic_is_unchanged(self):
        with mock.patch.dict(os.environ, {"AI_CONTEXT_PROFILE": "classic"}):
            classic = self.send("hello")
        with mock.patch.dict(os.environ, {"AI_CONTEXT_PROFILE": "lean"}):
            lean = self.send("hello")
        declared = declaration_names(lean["tools"])
        allowed = declaration_names(list(lean["run"].offered))
        self.assertLessEqual(declared, CORE)
        self.assertLess(declared, allowed)
        self.assertEqual(allowed, declaration_names(classic["tools"]) | {"open", "find", "use_tool"})

    def test_incognito_narrows_too_and_reads_no_history(self):
        with mock.patch.dict(os.environ, {"AI_CONTEXT_PROFILE": "lean"}):
            turn = self.send("hello", incognito="true")
        self.assertLessEqual(declaration_names(turn["tools"]), CORE)
        self.assertLess(declaration_names(turn["tools"]), declaration_names(list(turn["run"].offered)))


if __name__ == "__main__":
    unittest.main()
