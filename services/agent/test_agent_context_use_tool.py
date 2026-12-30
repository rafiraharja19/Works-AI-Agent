"""31e.8c1: ``use_tool`` menjalankan tool yang tidak tampil, dengan penjaga yang sama seperti memanggilnya langsung."""

import dataclasses
import json
import unittest
from types import SimpleNamespace
from unittest import mock

from google.genai import types

import approval_policy
import gemini_client
import run_context
import subagents
import tool_hooks
import tool_registry
import tools_local
import tools_open
import test_tool_permission_matrix as matrix
from agent_context import lookup, registry
from chat_pipeline import helpers
from providers.tools import FunctionDeclaration, Tool
from tools_open import OPEN_TOOL
from store import audit
from test_agent_context_registry import BOT_A, BOT_B, Case, _manager, _policy, _tool

UNAVAILABLE = "err:tool_unavailable"
# Nama yang tidak boleh lewat ``use_tool``: dirinya, pintu MCP, kartu tanya (jeda giliran), dan nama palsu.
NOT_THROUGH = {"use_tool", "dispatch_action", "ask_user_question", "no_such_tool"}


def _stubs(names):
    return Tool(function_declarations=[FunctionDeclaration(name=name, description="d") for name in sorted(names)])


def _use(name, arguments=None):
    return {"name": name, "arguments": {} if arguments is None else arguments}


class MatrixTests(matrix.MatrixTests):
    """Matriks 31e.3 dijalankan ulang lewat ``use_tool``; harness yang sama, hanya pintu masuk dispatcher yang diganti.

    Pembandingnya rekaman emas, yang oleh ``test_tool_permission_matrix`` sudah dijaga sama dengan panggilan langsung (satu putaran, bukan dua).
    """

    def test_decisions_match_the_recording(self):
        everything = (_stubs(set(matrix.tool_names()) | set(matrix.MCP)),)
        real = helpers._make_agentic_dispatcher

        def factory():
            inner = real()

            def dispatch(name, args):
                run_context.set_current(dataclasses.replace(run_context.current(), offered=everything))
                return inner("use_tool", _use(name, args))

            return dispatch

        with mock.patch.object(helpers, "_make_agentic_dispatcher", factory), mock.patch.object(lookup, "reachable", registry.reachable):
            through = self.expand(self.record())
        direct = self.expand(json.loads(matrix.GOLDEN.read_text(encoding="utf-8")))
        self.assertEqual(set(through), set(direct))
        wrong = {}
        for key, expected in direct.items():
            got = through[key]
            if key.split(" @ ")[0].split(":")[0] in NOT_THROUGH:
                # Ditolak di pintu; kolom lain (kartu sendiri, Plan, gerbang) tetap sama.
                if got.partition("|") != (UNAVAILABLE, "|", expected.partition("|")[2]):
                    wrong[key] = (expected, got)
            elif got != expected:
                wrong[key] = (expected, got)
        self.assertEqual(dict(list(wrong.items())[:20]), {}, f"{len(wrong)} cells differ")


class UseCase(Case):
    def setUp(self):
        super().setUp()
        patcher = mock.patch.object(lookup, "reachable", registry.reachable)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.ran = []

    def turn(self, plan=False):
        offered = self.offered(plan=plan) + [lookup.USE_TOOL]
        run_context.set_current(dataclasses.replace(run_context.current(), offered=tuple(offered)))
        return offered

    def mcp(self):
        def run(name, args):
            self.ran.append((name, args))
            return {"ran": name}, None

        return mock.patch.object(helpers.mcp_manager, "dispatch_mcp_tool_call", side_effect=run)

    def call(self, name, arguments=None):
        return helpers._make_agentic_dispatcher()("use_tool", _use(name, arguments))[0]


class ResolveTests(UseCase):
    def test_hidden_mcp_tool_runs_under_its_own_name(self):
        self.turn()
        with self.mcp():
            self.assertEqual(self.call("gl__search", {"q": "x"}), {"ran": "gl__search"})
        self.assertEqual(self.ran, [("gl__search", {"q": "x"})])

    def test_unknown_forbidden_nested_and_dead_answer_the_same(self):
        self.context(_policy(**BOT_A))
        self.turn()
        answers = [self.call(name) for name in
                   ("no_such_tool", "create_personal_reminder", "gl__search", "use_tool", "dispatch_action", "ask_user_question", "")]
        answers.append(helpers._make_agentic_dispatcher()("use_tool", {"arguments": {}})[0])
        answers.append(helpers._make_agentic_dispatcher()("use_tool", {"name": ["gh__search"]})[0])
        self.use(_manager({"gh": (None, [_tool("search")])}))  # sambungan mati
        self.context()
        self.turn()
        with self.mcp():
            answers.append(self.call("gh__search"))
        self.assertEqual(answers[0]["error"], "tool_unavailable")
        self.assertEqual(answers, [answers[0]] * len(answers))
        self.assertEqual(self.ran, [])

    def test_dispatch_action_cannot_carry_use_tool(self):
        self.turn()
        lazy = mock.patch.dict("os.environ", {"WORKS_LAZY_TOOLS_THRESHOLD": "1"})
        with lazy:  # pintu MCP asli: nama dalam yang bukan tool MCP ditolak sebelum ada yang dijalankan
            result = helpers._make_agentic_dispatcher()("dispatch_action", {"name": "use_tool", "arguments": _use("gh__search")})[0]
        self.assertEqual(result["error"], "unknown_tool")

    def test_missing_or_wrong_arguments_return_the_schema_without_running(self):
        self.turn()
        with mock.patch.object(helpers, "dispatch_tool_call") as reminders:
            for arguments in ({}, {"title": 5}, "title=x", [1]):
                result = self.call("create_personal_reminder", arguments)
                self.assertEqual(result["error"], "invalid_arguments", arguments)
                self.assertIn("title", result["parameters"]["properties"])
        reminders.assert_not_called()

    def test_malformed_third_party_schema_does_not_crash(self):
        for schema in ({"type": "object", "required": True}, {"type": "object", "properties": ["q"]},
                       {"type": "object", "properties": {"q": {"type": "object", "required": True}}}):
            self.assertTrue(lookup.matches({"q": {}}, schema), schema)

    def test_forbidden_tool_with_wrong_arguments_shows_no_schema(self):
        self.context(_policy(**BOT_A))
        self.turn()
        result = self.call("create_personal_reminder", "wrong")
        self.assertEqual(result["error"], "tool_unavailable")
        self.assertNotIn("parameters", result)

    def test_types_follow_the_declared_schema(self):
        schema = {"type": "object", "required": ["a"], "properties": {
            "a": {"type": "string"}, "n": {"type": "integer"}, "f": {"type": "number"}, "b": {"type": "boolean"},
            "l": {"type": "array", "items": {"type": "string"}}, "o": {"type": "object", "required": ["k"]},
            "u": {"type": ["string", "null"]}}}
        for good in ({"a": "x"}, {"a": "x", "n": 2.0, "f": 1, "b": False, "l": ["y"], "o": {"k": 1}, "u": None, "extra": 1}, {"a": "x", "n": None}):
            self.assertTrue(lookup.matches(good, schema), good)
        for bad in ({}, {"a": None}, {"a": 1}, {"a": "x", "n": 1.5}, {"a": "x", "n": True}, {"a": "x", "f": "1"}, {"a": "x", "b": 0},
                    {"a": "x", "l": "y"}, {"a": "x", "l": [1]}, {"a": "x", "o": {}}):
            self.assertFalse(lookup.matches(bad, schema), bad)

    def test_hooks_see_the_real_name(self):
        self.turn()
        seen = []
        with self.mcp(), mock.patch.object(tool_hooks, "before", lambda name, args: seen.append((name, args)) or ("allow", "")), \
                mock.patch.object(tool_hooks, "after", lambda name, args, result: seen.append((name, args))):
            self.call("gh__search", {"q": "x"})
        self.assertEqual(seen, [("gh__search", {"q": "x"})] * 2)

    def test_audit_records_the_real_name(self):
        self.context(_policy(**BOT_A))
        self.offered()
        # Ditawarkan tetapi ditolak penjaga saat dijalankan: jalur audit yang sama dengan panggilan langsung.
        run_context.set_current(dataclasses.replace(run_context.current(), offered=(_stubs({"create_personal_reminder"}),)))
        self.assertEqual(self.call("create_personal_reminder")["error"], "bot_policy_denied")
        self.assertEqual(audit.recent(limit=1)[0]["tool"], "create_personal_reminder")

    def test_subagents_never_get_use_tool(self):
        self.assertNotIn("use_tool", subagents.STATIC_TOOLS)
        self.assertEqual(tool_registry.TOOLS["use_tool"].role, tool_registry.LOCKED)
        guarded = subagents._profile_guard(helpers._make_agentic_dispatcher(), {"read_file"})
        self.assertNotIn("ran", guarded("use_tool", _use("gh__search"))[0])

    def test_always_allow_is_never_stored_for_use_tool(self):
        self.assertNotIn("use_tool", approval_policy.APPROVAL_TOOLS)
        self.assertNotIn("use_tool", tools_local.TIERS)


def _chunk(*parts, finish=False):
    content = types.Content(role="model", parts=list(parts))
    text = "".join(p.text for p in parts if getattr(p, "text", None)) or None
    return SimpleNamespace(text=text, candidates=[SimpleNamespace(content=content, finish_reason="STOP" if finish else None)])


def _calls(*calls):
    parts = [types.Part(function_call=types.FunctionCall(name=name, args=args), thought_signature=b"s") for name, args in calls]
    return [_chunk(*parts), _chunk(types.Part(text=""), finish=True)]


class _Models:
    def __init__(self, streams):
        self.streams, self.received = list(streams), []

    def generate_content_stream(self, *, model, contents, config):
        self.received.append(list(contents))
        return iter(self.streams.pop(0))


class LoopTests(UseCase):
    def fake(self, *calls):
        models = _Models([_calls(*calls), [_chunk(types.Part(text="done"), finish=True)]])
        patcher = mock.patch.object(gemini_client, "client", SimpleNamespace(models=models))
        patcher.start()
        self.addCleanup(patcher.stop)
        return models

    def run_loop(self, offered, dispatcher):
        return list(gemini_client._run_agentic_loop(
            messages=[{"role": "user", "parts": [{"type": "text", "text": "go"}]}], model="m", tools=offered,
            tool_dispatcher=dispatcher, system_instruction=None, temperature=0.7, staged_operations=[]))

    def results(self, models):
        return [(p.function_response.name, p.function_response.response) for p in models.received[1][-1].parts]

    def events(self, items, kind):
        return [item for item in items if isinstance(item, tuple) and item[0] == kind]

    def test_events_and_dispatch_use_the_real_name_but_the_result_pairs_with_use_tool(self):
        offered = self.turn()
        models = self.fake(("use_tool", _use("gl__search", {"q": "x"})), ("use_tool", _use("no_such_tool")),
                           ("use_tool", _use("create_personal_reminder")), ("use_tool", _use("ask_user_question", {"questions": []})))
        seen = []
        items = self.run_loop(offered, lambda name, args: seen.append((name, args)) or ({"ran": name}, None))
        self.assertEqual(seen, [("gl__search", {"q": "x"})])
        self.assertEqual([item[1] for item in self.events(items, "__tool_call__")], ["gl__search"])
        self.assertEqual([item[1] for item in self.events(items, "__tool_result__")], ["gl__search"])
        self.assertEqual(self.events(items, "__paused__"), [])
        results = self.results(models)
        self.assertEqual([name for name, _ in results], ["use_tool"] * 4)
        self.assertEqual([response.get("error") for _, response in results], [None, "tool_unavailable", "invalid_arguments", "tool_unavailable"])
        # Riwayat model tetap apa adanya: provider memasangkan hasil dengan panggilan lewat nama.
        self.assertEqual({p.function_call.name for p in models.received[1][-2].parts}, {"use_tool"})

    def lean_turn(self, plan=False, **changes):
        """Seperti ``compose``: fitur diikat dari tool yang ditawarkan, lalu ``open`` dan ``use_tool`` dideklarasikan."""
        self.context(channel=changes.pop("channel", "desktop"))
        offered = self.turn(plan=plan)
        tools_open.bind(offered)
        return offered

    def test_a_call_named_after_a_feature_opens_that_feature(self):
        offered = self.lean_turn()
        models = self.fake(("progress", {"title": "x"}), ("use_tool", _use("skill")), ("reminder", None))
        items = self.run_loop(offered, helpers._make_agentic_dispatcher())
        calls = [(item[1], item[2]) for item in self.events(items, "__tool_call__")]
        self.assertEqual(calls, [("open", {"name": "progress"}), ("open", {"name": "skill"}), ("open", {"name": "reminder"})])
        results = self.results(models)
        # Hasil dipasangkan dengan nama yang dipanggil model, dan isinya balasan `open`.
        self.assertEqual([name for name, _ in results], ["progress", "use_tool", "reminder"])
        self.assertEqual([response["feature"] for _, response in results], ["progress", "skill", "reminder"])

    def test_a_feature_that_may_not_be_used_answers_like_an_unknown_name(self):
        # Kanal pesan tidak punya panduan artifact; tanpa ``open`` (classic) tidak ada yang diterjemahkan sama sekali.
        for channel, with_open in (("telegram", True), ("desktop", False)):
            with self.subTest(channel=channel, open=with_open):
                offered = self.lean_turn(channel=channel)
                offered = offered if with_open else [t for t in offered if t is not OPEN_TOOL]
                models = self.fake(("progress", {}), ("no_such_tool", {}), ("use_tool", _use("progress")), ("use_tool", _use("no_such_tool")))
                items = self.run_loop(offered, helpers._make_agentic_dispatcher())
                self.assertEqual(self.events(items, "__tool_call__"), [])
                answers = [response for _, response in self.results(models)]
                self.assertEqual(answers[0], answers[1])
                self.assertEqual(answers[2], answers[3])

    def test_a_tool_that_shares_its_feature_name_is_not_turned_into_open(self):
        offered = self.lean_turn()
        hidden = tools_open.narrow(offered, {"open", "use_tool"})
        tools_open.bind(offered)
        models = self.fake(("send_message", {}))
        items = self.run_loop(hidden, helpers._make_agentic_dispatcher())
        self.assertEqual(self.events(items, "__tool_call__"), [])
        self.assertEqual(self.results(models)[0][1]["error"], "tool_unavailable")

    def test_card_and_its_resume_show_the_real_tool_and_pair_with_use_tool(self):
        offered = self.turn()
        models = self.fake(("use_tool", _use("gh__delete", {"id": "1"})), ("use_tool", _use("gl__search")))
        models.streams.insert(1, [_chunk(types.Part(text="after"), finish=True)])
        card = {"tool": "mcp_call", "args": {"server": "gh", "tool": "delete"}, "question": {"questions": []}}
        items = self.run_loop(offered, lambda name, args: ({"__approval__": dict(card)}, None))
        self.assertEqual([item[1] for item in self.events(items, "__tool_waiting__")], ["gh__delete"])
        state = self.events(items, "__paused__")[0][3]
        self.assertEqual(state["approval"]["tool"], "mcp_call")
        with mock.patch.object(tools_local, "run_approval", return_value={"ok": True}), \
                mock.patch.object(tools_local, "approval_choice", return_value="once"), \
                mock.patch.object(tools_local, "_approval_expired", return_value=False), \
                mock.patch("pending_tool_calls.load_action_result", return_value=None), \
                mock.patch("pending_tool_calls.mark_action_started", return_value=True), \
                mock.patch("pending_tool_calls.save_action_result"):
            list(gemini_client.resume_agentic_stream(state, {"answers": []}, lambda name, args: ({}, None), tools=offered))
        self.assertEqual([p.function_response.name for p in models.received[1][-1].parts], ["use_tool", "use_tool"])

    def test_a_resumed_card_pairs_its_result_with_the_call_the_model_made(self):
        """Nama kartu (``mcp_call``, ``tool_gate``, ``outside_access``) bukan nama panggilan; Anthropic/OpenAI menolak hasil tanpa panggilan."""
        from providers.anthropic import to_anthropic_messages
        from providers.messages import tool_call_part, tool_result_part
        from providers.openai_compat import to_openai_messages

        offered = self.turn()
        for called, carded in (("gh__delete", "mcp_call"), ("dispatch_action", "mcp_call"), ("send_message", "tool_gate"), ("read_file", "outside_access")):
            with self.subTest(called):
                models = self.fake((called, {}))
                card = {"tool": carded, "args": {}, "question": {"questions": []}}
                offer = (*offered, _stubs({called}))
                items = self.run_loop(offer, lambda name, args: ({"__approval__": dict(card)}, None))
                state = self.events(items, "__paused__")[0][3]
                with mock.patch.object(tools_local, "run_approval", return_value={"ok": True}), \
                        mock.patch.object(tools_local, "approval_choice", return_value="once"), \
                        mock.patch.object(tools_local, "_approval_expired", return_value=False), \
                        mock.patch("pending_tool_calls.load_action_result", return_value=None), \
                        mock.patch("pending_tool_calls.mark_action_started", return_value=True), \
                        mock.patch("pending_tool_calls.save_action_result"):
                    list(gemini_client.resume_agentic_stream(state, {"answers": []}, lambda name, args: ({}, None), tools=offer))
                history = [
                    {"role": "assistant" if content.role == "model" else "user", "parts": [
                        tool_call_part(p.function_call.name) if p.function_call else tool_result_part(p.function_response.name, p.function_response.response)
                        for p in content.parts if p.function_call or p.function_response]}
                    for content in models.received[1]
                ]
                claude = [b for m in to_anthropic_messages(history) for b in m["content"]]
                self.assertEqual([b["tool_use_id"] for b in claude if b["type"] == "tool_result"], [b["id"] for b in claude if b["type"] == "tool_use"])
                chat = to_openai_messages(history, None)
                self.assertEqual([m["tool_call_id"] for m in chat if m["role"] == "tool"], [c["id"] for m in chat for c in m.get("tool_calls", [])])
                self.assertEqual(json.loads(next(m["content"] for m in chat if m["role"] == "tool")), {"ok": True})


if __name__ == "__main__":
    unittest.main()
