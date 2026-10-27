"""Fase 18.2: penegakan mode Plan (tanpa efek samping, pertahanan berlapis)."""

import tempfile
import unittest
from pathlib import Path
from unittest import mock

import plan_mode
import run_context
import tools_local as tl
import work_mode
from chat_pipeline import helpers
from providers.tools import FunctionDeclaration, Tool
from store import audit, db


class PlanCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        audit.add_folder(str(self.root), "readwrite")
        self.conversation = db.insert("conversations", {})["id"]
        token = run_context.set_current(run_context.RunContext(conversation_id=self.conversation, task_id="t1"))
        self.addCleanup(run_context._current.reset, token)

    def plan(self):
        work_mode.set_mode(self.conversation, "plan")

    def names(self, tools):
        return {declaration.name for tool in tools for declaration in tool.function_declarations}


class BlockedTests(PlanCase):
    def test_manual_blocks_nothing(self):
        for name in ("write_file", "run_shell", "move_files", "send_message"):
            self.assertIsNone(plan_mode.blocked(name, {}))

    def test_plan_blocks_every_side_effect_tool_with_a_clear_error(self):
        self.plan()
        for name in sorted(plan_mode.BLOCKED_NAMES):
            with self.subTest(tool=name):
                result = plan_mode.blocked(name, {})
                self.assertEqual(result["error"], "plan_mode_blocked")
                self.assertIn("Plan mode", result["message"])

    def test_plan_keeps_reading_tools(self):
        self.plan()
        for name in ("read_file", "list_dir", "search_files", "web_search", "memory_search", "session_search", "use_skill", "calculate", "delegate", "view_image", "web_extract"):
            with self.subTest(tool=name):
                self.assertIsNone(plan_mode.blocked(name, {}))

    def test_schedule_manage_only_blocks_write_actions(self):
        self.plan()
        self.assertIsNone(plan_mode.blocked("schedule_manage", {"action": "list"}))
        self.assertIsNone(plan_mode.blocked("schedule_manage", {"action": "get"}))
        for action in ("pause", "resume", "run_now", "delete"):
            self.assertEqual(plan_mode.blocked("schedule_manage", {"action": action})["error"], "plan_mode_blocked")

    def test_mcp_tools_only_read_only_trusted_ones_pass(self):
        self.plan()
        infos = {"srv__baca": {"auto": True}, "srv__tulis": {"auto": False}}
        with mock.patch("mcp_manager.manager.classify", side_effect=lambda name: infos.get(name)), mock.patch("mcp_manager.manager.tool_names", return_value=set(infos)):
            self.assertIsNone(plan_mode.blocked("srv__baca", {}))
            self.assertEqual(plan_mode.blocked("srv__tulis", {})["error"], "plan_mode_blocked")
            self.assertIsNone(plan_mode.blocked("dispatch_action", {"name": "srv__baca"}))
            self.assertEqual(plan_mode.blocked("dispatch_action", {"name": "srv__tulis"})["error"], "plan_mode_blocked")
            self.assertEqual(plan_mode.blocked("dispatch_action", {"name": "tidak-ada"})["error"], "plan_mode_blocked")


class FilterTests(PlanCase):
    def test_declarations_of_side_effect_tools_are_not_offered(self):
        offered = [tl.LOCAL_TOOL, Tool(function_declarations=[FunctionDeclaration(name="memory_save", description="x", parameters={"type": "OBJECT", "properties": {}})])]
        self.assertTrue({"write_file", "run_shell", "move_files", "edit", "list_dir", "read_file", "memory_save"} <= self.names(plan_mode.filter_tools(offered)))
        self.plan()
        remaining = self.names(plan_mode.filter_tools(offered))
        self.assertTrue({"list_dir", "read_file", "search_files"} <= remaining)
        self.assertFalse(remaining & {"write_file", "edit", "apply_patch", "move_files", "run_shell", "memory_save"}, remaining)

    def test_a_tool_with_only_blocked_declarations_disappears(self):
        self.plan()
        only_blocked = Tool(function_declarations=[FunctionDeclaration(name="memory_save", description="x", parameters={"type": "OBJECT", "properties": {}})])
        self.assertEqual(plan_mode.filter_tools([only_blocked]), [])


class DispatchTests(PlanCase):
    def test_central_dispatcher_refuses_and_audits_in_plan_but_reads_still_work(self):
        (self.root / "a.txt").write_text("isi", encoding="utf-8")
        self.plan()
        result, _ = helpers._dispatch_any_tool_call("write_file", {"path": str(self.root / "b.txt"), "content": "x"})
        self.assertEqual(result["error"], "plan_mode_blocked")
        self.assertFalse((self.root / "b.txt").exists())
        self.assertEqual(audit.recent(1, "write_file")[0]["decision"], "blocked")
        shell, _ = helpers._dispatch_any_tool_call("run_shell", {"command": "echo hi", "cwd": str(self.root)})
        self.assertEqual(shell["error"], "plan_mode_blocked")
        read, _ = helpers._dispatch_any_tool_call("read_file", {"path": str(self.root / "a.txt")})
        self.assertIn("isi", read["content"])

    def test_subagents_inherit_the_parent_mode(self):
        self.plan()
        token = run_context.set_current(run_context.RunContext(conversation_id=self.conversation, task_id="t1", subagent=True))
        self.addCleanup(run_context._current.reset, token)
        result, _ = helpers._dispatch_any_tool_call("write_file", {"path": str(self.root / "s.txt"), "content": "x"})
        self.assertEqual(result["error"], "plan_mode_blocked")

    def test_a_card_created_in_manual_does_not_run_after_switching_to_plan(self):
        target = self.root / "kartu.txt"
        card = tl.dispatch_local_tool_call("write_file", {"path": str(target), "content": "x"})[0]["__approval__"]
        self.plan()
        result = tl.run_approval(card, True)
        self.assertEqual(result["error"], "plan_mode_blocked")
        self.assertFalse(target.exists())

    def test_switching_back_to_manual_restores_everything(self):
        self.plan()
        work_mode.set_mode(self.conversation, "manual")
        result, _ = helpers._dispatch_any_tool_call("write_file", {"path": str(self.root / "pulih.txt"), "content": "x"})
        self.assertIn("__approval__", result)

    def test_other_conversations_are_unaffected(self):
        self.plan()
        other = db.insert("conversations", {})["id"]
        token = run_context.set_current(run_context.RunContext(conversation_id=other, task_id="t2"))
        self.addCleanup(run_context._current.reset, token)
        self.assertIsNone(plan_mode.blocked("write_file", {}))


if __name__ == "__main__":
    unittest.main()
