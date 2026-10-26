"""15.8-b katalog tool malas: lebih dari 40 tool MCP -> model hanya melihat tool_search/tool_describe/dispatch_action; izin per tool tetap berlaku."""

import threading
import unittest
from types import SimpleNamespace
from unittest import mock

import mcp_manager
from chat_pipeline import helpers
from mcp_manager import McpManager
from store import db


def make_tool(name: str, description: str = "", read_only: bool = False):
    return SimpleNamespace(name=name, description=description, input_schema={"type": "object", "properties": {"q": {"type": "string"}}}, annotations=SimpleNamespace(read_only_hint=read_only))


def make_manager(count: int, trust: str = "read") -> McpManager:
    manager = McpManager()
    tools = [make_tool(f"op{index:02d}", f"operation number {index}") for index in range(count)]
    tools += [make_tool("github_issue_search", "Search GitHub issues by keyword", read_only=True), make_tool("github_issue_delete", "Delete a GitHub issue")]
    connection = SimpleNamespace(server={"id": "gh", "transport": "stdio", "trust": trust}, client=object(), tools=tools)
    manager._connections = {"gh": connection}
    manager._rebuild_registry()
    return manager


class LazyCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)


class CatalogShapeTests(LazyCase):
    def test_few_tools_are_declared_as_before(self):
        manager = make_manager(5)
        self.assertFalse(manager.lazy())
        names = {declaration.name for declaration in manager.tool().function_declarations}
        self.assertIn("gh__op01", names)
        self.assertNotIn("tool_search", names)
        self.assertNotIn("tool_search", manager.tool_names())

    def test_many_tools_collapse_to_three_catalog_tools(self):
        manager = make_manager(60)
        self.assertTrue(manager.lazy())
        self.assertEqual({declaration.name for declaration in manager.tool().function_declarations}, {"tool_search", "tool_describe", "dispatch_action"})
        self.assertTrue({"tool_search", "dispatch_action", "gh__op01"} <= manager.tool_names())
        self.assertEqual(len(manager.full_tool().function_declarations), 62)  # subagent dan GUI tetap melihat semuanya

    def test_threshold_is_exactly_forty_and_configurable(self):
        self.assertFalse(make_manager(38).lazy())  # 38 + 2 = 40
        self.assertTrue(make_manager(39).lazy())  # 41
        with mock.patch.dict("os.environ", {"WORKS_LAZY_TOOLS_THRESHOLD": "3"}):
            self.assertTrue(make_manager(5).lazy())

    def test_search_ranks_by_keyword_and_describe_returns_the_schema(self):
        manager = make_manager(60)
        found = manager.search_tools("github issue")
        self.assertEqual([item["name"] for item in found][:2], ["gh__github_issue_delete", "gh__github_issue_search"])
        self.assertTrue(all(len(item["description"]) <= 200 for item in found))
        self.assertEqual(manager.search_tools(""), [])
        self.assertEqual(manager.search_tools("zzzz-tidak-ada"), [])
        self.assertLessEqual(len(manager.search_tools("operation", limit=500)), mcp_manager.MAX_SEARCH_RESULTS)
        described = manager.describe_tool("gh__github_issue_delete")
        self.assertEqual(described["parameters"]["properties"]["q"]["type"], "string")
        self.assertTrue(described["needs_approval"])
        self.assertFalse(manager.describe_tool("gh__github_issue_search")["needs_approval"])
        self.assertIsNone(manager.describe_tool("tidak-ada"))


class DispatchTests(LazyCase):
    def setUp(self):
        super().setUp()
        self.manager = make_manager(60)
        self.calls: list[tuple[str, str]] = []
        patcher = mock.patch.object(mcp_manager, "manager", self.manager)
        patcher.start()
        self.addCleanup(patcher.stop)
        patcher = mock.patch.object(self.manager, "call", side_effect=lambda server, tool, arguments, timeout=60: self.calls.append((server, tool)) or {"content": "hasil"})
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_search_and_describe_results_are_marked_untrusted(self):
        result, _ = mcp_manager.dispatch_mcp_tool_call("tool_search", {"query": "github"})
        self.assertIn("tools", result)
        self.assertTrue(result.get("untrusted_notice") or result.get("source"))
        described, _ = mcp_manager.dispatch_mcp_tool_call("tool_describe", {"name": "gh__github_issue_search"})
        self.assertEqual(described["name"], "gh__github_issue_search")

    def test_a_read_only_trusted_tool_runs_through_dispatch_action(self):
        result, _ = mcp_manager.dispatch_mcp_tool_call("dispatch_action", {"name": "gh__github_issue_search", "arguments": {"q": "bug"}})
        self.assertNotIn("__approval__", result)
        self.assertEqual(self.calls, [("gh", "github_issue_search")])

    def test_a_write_tool_still_needs_the_approval_card_through_dispatch_action(self):
        result, _ = mcp_manager.dispatch_mcp_tool_call("dispatch_action", {"name": "gh__github_issue_delete", "arguments": {"q": "1"}})
        self.assertIn("__approval__", result)
        self.assertEqual(result["__approval__"]["args"]["tool"], "github_issue_delete")
        self.assertEqual(self.calls, [])  # tidak jalan sebelum disetujui

    def test_unknown_or_nested_catalog_names_are_refused(self):
        for name in ("tidak-ada", "dispatch_action", "tool_search", "", None):
            with self.subTest(name=name):
                result, _ = mcp_manager.dispatch_mcp_tool_call("dispatch_action", {"name": name, "arguments": {}})
                self.assertEqual(result["error"], "unknown_tool")
        self.assertEqual(self.calls, [])

    def test_bad_arguments_do_not_crash(self):
        result, _ = mcp_manager.dispatch_mcp_tool_call("dispatch_action", {"name": "gh__github_issue_search", "arguments": "bukan-objek"})
        self.assertNotIn("error", result)


class HookTests(LazyCase):
    def test_hooks_see_the_real_tool_not_dispatch_action(self):
        manager = make_manager(60)
        seen: list[str] = []
        with mock.patch.object(mcp_manager, "manager", manager), mock.patch.object(helpers, "mcp_manager", mcp_manager), mock.patch.object(helpers.tool_hooks, "before", side_effect=lambda name, args: seen.append(name) or ("allow", "")), mock.patch.object(helpers.tool_hooks, "after"), mock.patch.object(helpers, "_dispatch_any_tool_call", return_value=({"ok": True}, None)):
            dispatch = helpers._make_agentic_dispatcher()
            dispatch("dispatch_action", {"name": "gh__github_issue_delete", "arguments": {"q": "1"}})
            dispatch("dispatch_action", {"name": "tidak-ada", "arguments": {}})
        self.assertEqual(seen, ["gh__github_issue_delete", "dispatch_action"])  # nama tak dikenal tidak dipetakan ulang

    def test_a_blocking_hook_on_the_real_tool_also_blocks_the_catalog_route(self):
        manager = make_manager(60)
        with mock.patch.object(mcp_manager, "manager", manager), mock.patch.object(helpers.tool_hooks, "before", side_effect=lambda name, args: ("block", "dilarang") if name == "gh__github_issue_delete" else ("allow", "")), mock.patch.object(helpers, "_dispatch_any_tool_call", return_value=({"ok": True}, None)) as inner:
            result, _ = helpers._make_agentic_dispatcher()("dispatch_action", {"name": "gh__github_issue_delete", "arguments": {}})
        self.assertEqual(result["error"], "blocked_by_hook")
        inner.assert_not_called()


class SubagentTests(LazyCase):
    def test_subagents_still_see_the_individual_tools(self):
        import subagents

        manager = make_manager(60)
        with mock.patch.object(mcp_manager, "manager", manager):
            index = subagents._declaration_index() if hasattr(subagents, "_declaration_index") else None
            names = set(manager.tool_names()) - mcp_manager.META_TOOL_NAMES
            self.assertIn("gh__op01", names)
            if index is not None:
                self.assertIn("gh__op01", index)
                self.assertNotIn("dispatch_action", index)


if __name__ == "__main__":
    unittest.main()
