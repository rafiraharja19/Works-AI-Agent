"""31e.7a: panduan fitur (``rules/guides/``), daftar fitur, dan tool ``open`` pada profil ``lean``."""

from __future__ import annotations

import asyncio
import contextvars
import os
import unittest
from types import SimpleNamespace
from unittest import mock

import artifacts
import plan_mode
import run_context
import tool_registry
import tools_open
from agent_context import documents, loader
from chat_pipeline import helpers
from chat_pipeline.turn import resume_common
from providers.tools import FunctionDeclaration, Tool

ARTIFACT_TYPES = {
    "chart": "chart", "function-plot": "parametric-chart", "diagram": "diagram", "document": "document", "mini-app": "web-app",
    "quiz": "quiz", "recipe": "recipe", "steps": "carousel", "comparison": "comparison-card", "kpi": "kpi-card", "progress": "progress",
}
UNKNOWN = {"error": "unknown_feature", "message": "No feature with that name is available."}
EVERY = frozenset(tool for tools in tool_registry.FEATURE_TOOLS.values() for tool in tools) | {"open"}
FEATURES = tuple(tool_registry.FEATURE_TOOLS) + tuple(ARTIFACT_TYPES)


def in_context(function):
    """Jalankan di salinan konteks supaya RunContext uji tidak terbawa ke uji lain."""
    return contextvars.copy_context().run(function)


def opened(name: str, tools=EVERY, channel: str = "desktop", subagent: bool = False) -> dict:
    def run():
        run_context.set_current(run_context.RunContext(channel=channel))
        tools_open.bind([Tool(function_declarations=[FunctionDeclaration(name=name, description="d") for name in tools])])
        if subagent:
            run_context.set_current(run_context.RunContext(channel=channel, subagent=True, features=run_context.current().features))
        return helpers._dispatch_any_tool_call("open", {"name": name})[0]

    return in_context(run)


class GuideTests(unittest.TestCase):
    def test_every_feature_has_one_guide_within_the_limit(self):
        self.assertEqual(sorted(tools_open.ARTIFACT_GUIDES), sorted(ARTIFACT_TYPES))
        self.assertEqual(len(FEATURES), 25)
        for name in FEATURES + ("artifact",):
            rule = loader.RULES[f"guides/{name}"]
            self.assertEqual(rule.max_tokens, 500, name)
            self.assertLessEqual(documents.estimate_tokens(rule.body), 500, name)
            self.assertTrue(rule.body.isascii() and rule.summary.isascii(), name)

    def test_every_artifact_example_passes_the_real_validator(self):
        for name, kind in ARTIFACT_TYPES.items():
            body = loader.text(f"guides/{name}")
            found = artifacts.parse_artifacts(body)[1]
            self.assertGreaterEqual(body.count("<artifact "), 1, name)
            self.assertEqual([item.type for item in found], [kind] * body.count("<artifact "), name)

    def test_the_artifact_common_rules_come_with_every_artifact_guide(self):
        common = loader.text("guides/artifact")
        for name in ARTIFACT_TYPES:
            guide = opened(name)["guide"]
            self.assertTrue(guide.startswith(loader.text(f"guides/{name}")), name)
            self.assertTrue(guide.endswith(common), name)

    def test_every_grouped_tool_is_a_registry_row(self):
        rows = set(tool_registry.TOOLS)
        self.assertEqual(EVERY - rows, set())


class ListTests(unittest.TestCase):
    def listed(self, tools=EVERY, channel="desktop") -> list[str]:
        return list(tools_open.available(tools, channel))

    def test_the_list_fits_the_limit_and_follows_find(self):
        block = tools_open.prompt_block(tools_open.available(EVERY, "desktop"))
        find = loader.text("core/find")
        self.assertTrue(block.startswith(find + "\n"))
        listed = block[len(find) + 1:]
        self.assertEqual(len(listed.splitlines()), 25)
        self.assertLessEqual(documents.estimate_tokens(listed), 350)

    def test_nothing_available_means_no_block(self):
        self.assertEqual(tools_open.prompt_block(tools_open.available((), "telegram")), "")

    def test_a_tool_feature_needs_its_tool_to_be_offered(self):
        self.assertEqual(self.listed(), list(FEATURES))
        without = self.listed(EVERY - {"send_message"})
        self.assertEqual(without, [name for name in FEATURES if name != "send_message"])

    def test_plan_mode_drops_features_whose_tools_are_blocked(self):
        listed = self.listed(EVERY - plan_mode.BLOCKED_NAMES)
        for name in ("send_message", "execute_code", "coding_agent"):
            self.assertNotIn(name, listed)
        self.assertIn("schedule", listed)
        self.assertEqual(opened("send_message", EVERY - plan_mode.BLOCKED_NAMES), UNKNOWN)

    def test_messaging_channels_get_no_artifact_guides(self):
        for channel in ("telegram", "whatsapp", "email"):
            self.assertEqual(self.listed(channel=channel), list(tool_registry.FEATURE_TOOLS), channel)
        self.assertEqual(self.listed(channel="web-remote"), list(FEATURES))


class OpenTests(unittest.TestCase):
    def test_a_tool_group_returns_its_guide_and_offered_tool_names(self):
        result = opened("vault", EVERY - {"vault_fill"})
        self.assertEqual(result["tools"], ["vault_list"])
        self.assertEqual(result["guide"], loader.text("guides/vault"))
        self.assertNotIn("tools", opened("chart"))

    def test_forbidden_and_unknown_names_get_the_same_answer(self):
        answers = [
            opened("tidak_ada"),
            opened("artifact"),
            opened("find"),
            opened("send_message", EVERY - {"send_message"}),  # Bot tanpa izin, atau Plan
            opened("chart", channel="telegram"),
            opened("reminder", subagent=True),
            opened("chart", subagent=True),
            opened(None),
        ]
        self.assertEqual(answers, [UNKNOWN] * len(answers))

    def test_without_a_binding_nothing_opens(self):
        def run():
            run_context.set_current(run_context.RunContext())
            return helpers._dispatch_any_tool_call("open", {"name": "chart"})[0]

        self.assertEqual(in_context(run), UNKNOWN)

    def test_open_is_read_only_core_and_locked_for_subagents(self):
        row = tool_registry.TOOLS["open"]
        self.assertEqual((row.role, row.effect, row.card, row.plan, row.core), (tool_registry.LOCKED, "", False, True, True))
        self.assertIn("open", tool_registry.marked("bot_always"))


class OfferedTests(unittest.TestCase):
    def names(self, profile: str) -> list[str]:
        state = SimpleNamespace(conversation_id="c-uji", resumable_state={}, policy=None, side_chat_mode=False, side_chat_id=None)

        def run():
            run_context.set_current(run_context.RunContext())
            with mock.patch.dict(os.environ, {"AI_CONTEXT_PROFILE": profile}):
                tools = asyncio.run(resume_common.resume_tools(state))
            return [declaration.name for tool in tools for declaration in tool.function_declarations or []]

        return in_context(run)

    def test_only_lean_offers_the_on_demand_tools_and_keeps_every_other_tool(self):
        classic, lean = self.names("classic"), self.names("lean")
        self.assertNotIn("open", classic)
        self.assertEqual(sorted(lean), sorted(classic + ["find", "open", "use_tool"]))


if __name__ == "__main__":
    unittest.main()
