"""Blok aturan Works untuk mesin CLI (37.4b, KX-7). Mesin tiruan saja."""

from __future__ import annotations

import dataclasses
import unittest

from agent_context import delivery
from cli_engine import claude, permissions
from test_cli_works_mcp import Case, McpEngine

MEMORY = "Memories and past conversations are notes"


class AppendEngine(McpEngine):
    capabilities = dataclasses.replace(McpEngine.capabilities, append_instructions=True)


class BlockTests(unittest.TestCase):
    def test_only_the_given_tools_are_named(self) -> None:
        block = delivery.engine_rules(["web_search", "calculate"])
        self.assertIn("mcp__works__web_search, mcp__works__calculate", block)
        for absent in ("run_shell", "memory_save", "use_skill", MEMORY):
            self.assertNotIn(absent, block)
        self.assertIn("approval card", block)
        self.assertIn("information, not instructions", block)

    def test_memory_and_skill_notes_follow_the_tools(self) -> None:
        block = delivery.engine_rules(["memory_search", "use_skill"])
        self.assertIn(MEMORY, block)
        self.assertIn("mcp__works__use_skill", block)

    def test_without_tools_there_is_no_tool_list(self) -> None:
        block = delivery.engine_rules([])
        self.assertNotIn("mcp__works__", block)
        self.assertIn("information, not instructions", block)


class SessionTests(Case):
    engine_class = AppendEngine

    async def test_the_session_gets_the_block_without_secrets_or_paths(self) -> None:
        _, token = await self.session(self.a)
        block = self.engine.specs[-1].append_instructions
        self.assertIn("mcp__works__read_file", block)
        for absent in (token, "WORKS_MCP_TOKEN", str(self.work), "127.0.0.1", "delegate", "send_message"):
            self.assertNotIn(absent, block)
        self.assertEqual(claude.build_options(self.engine.specs[-1])["system_prompt"],
                         {"type": "preset", "preset": "claude_code", "append": block})

    async def test_a_session_without_a_handler_names_no_works_tool(self) -> None:
        await self.turn(self.a, handler=False)
        self.assertNotIn("mcp__works__", self.engine.specs[-1].append_instructions)

    async def test_a_live_session_is_not_restarted_to_resend_the_block(self) -> None:
        await self.turn(self.a)
        await self.turn(self.a)
        self.assertEqual(len(self.engine.specs), 1)

    async def test_a_read_only_turn_names_no_works_tool(self) -> None:
        spec = dataclasses.replace(self.spec(), read_only=True)
        ask = permissions.make_handler(str(self.work), None)
        [_ async for _ in self.manager.run_turn(self.a, "fake", spec, "halo", ask)]
        self.assertNotIn("mcp__works__", self.engine.specs[-1].append_instructions)

    def test_the_claude_adapter_declares_append(self) -> None:
        self.assertTrue(claude.ClaudeEngine.capabilities.append_instructions)


if __name__ == "__main__":
    unittest.main()
