"""31e.8b: tool ``find``, satu pintu pencarian atas katalog yang sudah disaring (Bot, subagen, mode, kanal). Hanya mencari."""

import asyncio
import json
import os
import unittest
from types import SimpleNamespace
from unittest import mock

import mcp_manager
import plan_mode
import run_context
import tool_registry
import tools_open
from agent_context import lookup, registry
from chat_pipeline import helpers
from chat_pipeline.turn import resume_common
from store import db
from test_agent_context_registry import BOT_A, BOT_B, POISON, Case, _manager, _policy, _tool

EMPTY = {"results": [], "hint": lookup.HINT}


class FindCase(Case):
    def turn(self, *, plan=False):
        """Ikat tool giliran ini seperti ``compose``."""
        tools_open.bind(self.offered(plan=plan))

    def setUp(self):
        super().setUp()
        patcher = mock.patch.object(lookup, "catalog", registry.build)  # di aplikasi disuntikkan main
        patcher.start()
        self.addCleanup(patcher.stop)

    def find(self, query, **args):
        result, preview = helpers._dispatch_any_tool_call("find", {"query": query, **args})
        self.assertIsNone(preview)
        return result

    def names(self, query, **args):
        return [row["name"] for row in self.find(query, **args)["results"]]


class MatrixTests(FindCase):
    def test_plain_chat_finds_every_source(self):
        self.turn()
        self.assertEqual(self.names("github")[:2], ["gh__delete", "gh__search"])
        self.assertIn("alpha", self.names("procedure alpha"))
        self.assertIn("send_message", self.names("send message"))
        self.assertIn("chart", self.names("chart"))

    def test_results_are_short_and_bounded(self):
        self.use(_manager({"gh": (object(), [_tool(f"item{i:02}", f"Widget number {i}. Second sentence. " + "x" * 500) for i in range(30)])}))
        self.turn()
        self.assertEqual((len(self.names("widget")), len(self.names("widget", limit=99)), len(self.names("widget", limit="?"))), (8, 10, 8))
        row = self.find("widget", limit=1)["results"][0]
        self.assertEqual(row, {"name": "gh__item00", "kind": "tool", "origin": "mcp:gh", "summary": "Widget number 0."})

    def test_bot_a(self):
        self.context(_policy(**BOT_A))
        self.turn()
        self.assertEqual(self.names("github"), ["gh__delete", "gh__search"])
        self.assertEqual(self.names("gitlab"), [])
        self.assertNotIn("beta", self.names("procedure"))
        self.assertIn("alpha", self.names("procedure"))
        self.assertNotIn("create_personal_reminder", self.names("reminder"))

    def test_bot_b_with_lazy_mcp(self):
        self.context(_policy(**BOT_B))
        with mock.patch.dict("os.environ", {"WORKS_LAZY_TOOLS_THRESHOLD": "1"}):
            self.turn()
            self.assertEqual(self.names("github gitlab"), ["gl__search"])
        self.assertEqual(self.names("procedure"), [])
        self.assertNotIn("send_message", self.names("send message"))

    def test_plan_mode(self):
        with mock.patch.object(plan_mode, "is_active", return_value=True):
            self.turn(plan=True)
            self.assertEqual(self.names("github"), ["gh__search"])
            self.assertNotIn("send_message", self.names("send message"))

    def test_messaging_channel_has_no_artifact_guides(self):
        self.context(channel="telegram")
        self.turn()
        self.assertNotIn("chart", self.names("chart"))

    def test_subagent_and_unbound_turn_find_nothing(self):
        self.turn()
        self.context(subagent=True)
        self.assertEqual(self.find("github"), EMPTY)
        run_context.set_current(run_context.RunContext())
        self.assertEqual(self.find("github"), EMPTY)

    def test_indonesian_and_english(self):
        self.turn()
        for query, expected in (("kirim pesan", "send_message"), ("send a message", "send_message"), ("pengingat", "create_personal_reminder"),
                                ("reminder", "create_personal_reminder"), ("cari di github", "gh__search"), ("search github", "gh__search")):
            with self.subTest(query=query):
                self.assertIn(expected, self.names(query))


class SameAnswerTests(FindCase):
    def answers(self, queries):
        return [json.dumps(self.find(query)) for query in queries]

    def test_a_forbidden_entry_answers_like_one_that_does_not_exist(self):
        queries = ("gitlab", "gl__search", "beta", "send_message", "kirim pesan", "delete", "zzz")
        self.context(_policy(**BOT_B | {"allowed_mcp": frozenset()}, allowed_skills=frozenset()))
        self.turn()
        forbidden = self.answers(queries)
        self.use(_manager({}))  # server dan skill itu benar-benar tidak ada
        db.execute("DELETE FROM agent_skills")
        self.turn()
        self.assertEqual(forbidden, self.answers(queries))
        for query in ("gitlab", "beta", "zzz", "", None, ["x"]):
            self.assertEqual(self.find(query), EMPTY, query)


class SafetyTests(FindCase):
    def test_third_party_text_is_cleaned_and_marked(self):
        self.use(_manager({"gh": (object(), [_tool("search", POISON)])}))
        self.turn()
        found = self.find("github gh__search")
        self.assertNotIn(POISON, json.dumps(found))
        self.assertIn("untrusted_notice", found)
        self.assertNotIn("untrusted_notice", self.find("send_message"))

    def test_a_dead_server_does_not_block_find(self):
        self.use(_manager({"gh": (None, [_tool("search", "old")]), "gl": (object(), [_tool("search", "Search GitLab")])}))
        self.turn()
        with mock.patch.object(mcp_manager.manager, "_submit", side_effect=AssertionError("server called")):
            self.assertEqual(self.names("gitlab github"), ["gl__search"])

    def test_find_only_searches(self):
        self.turn()
        before = run_context.current()
        changes = db.scalar("SELECT total_changes()")
        self.find("github procedure alpha chart")
        self.assertEqual(run_context.current(), before)
        self.assertEqual(db.scalar("SELECT total_changes()"), changes)

    def test_row_is_read_only_core_and_locked_for_subagents(self):
        row = tool_registry.TOOLS["find"]
        self.assertEqual((row.role, row.effect, row.card, row.plan, row.core), (tool_registry.LOCKED, "", False, True, True))
        self.assertIn("find", tool_registry.marked("bot_always"))


class OfferedTests(unittest.TestCase):
    def test_the_app_wires_the_catalog_into_find(self):
        import main  # noqa: F401 - hanya pemasangannya yang diperiksa

        self.assertIs(lookup.catalog, registry.build)

    def test_classic_never_offers_find(self):
        state = SimpleNamespace(conversation_id="c-uji", resumable_state={}, policy=None, side_chat_mode=False, side_chat_id=None)
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.addCleanup(run_context._current.reset, run_context.set_current(run_context.RunContext()))
        for profile, expected in (("classic", False), ("lean", True)):
            with mock.patch.dict(os.environ, {"AI_CONTEXT_PROFILE": profile}):
                tools = asyncio.run(resume_common.resume_tools(state))
            self.assertEqual("find" in [d.name for tool in tools for d in tool.function_declarations or []], expected)


if __name__ == "__main__":
    unittest.main()
