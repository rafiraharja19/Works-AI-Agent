"""19.7: Google Workspace MCP: tool tulis (kirim email, tulis kalender, bagikan Drive, dst.) SELALU kartu, tidak bisa dilonggarkan anotasi server, aturan izinkan, izin sesi, Auto, amplop, atau smart approval."""

import unittest
from unittest import mock

import approval_policy
import auto_mode
import curated_catalog
import job_envelope
import mcp_manager
import run_context
import smart_approval
import tools_local as tl
from store import db

SERVER = approval_policy.GOOGLE_SERVER_ID
WRITE_TOOLS = ("send_gmail_message", "draft_gmail_message", "manage_event", "manage_drive_access", "set_drive_file_permissions", "modify_doc_text", "manage_task", "tool_baru_yang_belum_dikenal")
READ_TOOLS = ("search_gmail_messages", "get_events", "read_sheet_values", "list_tasks")


class Case(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        approval_policy.clear_session()
        self.addCleanup(approval_policy.clear_session)
        token = run_context.set_current(run_context.RunContext(conversation_id="c1"))
        self.addCleanup(run_context._current.reset, token)
        self.calls: list[str] = []
        patcher = mock.patch.object(mcp_manager.manager, "call", side_effect=lambda server, tool, arguments, timeout=60: self.calls.append(tool) or {"content": "ok"})
        patcher.start()
        self.addCleanup(patcher.stop)

    def dispatch(self, tool, *, hinted_read_only=False, args=None):
        info = {"server": SERVER, "tool": tool, "auto": hinted_read_only, "transport": "stdio"}
        with mock.patch.object(mcp_manager.manager, "classify", return_value=info):
            return mcp_manager.dispatch_mcp_tool_call("google_x", args or {})[0]

    @staticmethod
    def call_args(tool):
        return {"server": SERVER, "tool": tool, "arguments": {}}


class AlwaysCardTests(Case):
    def test_every_write_tool_asks_even_when_the_server_claims_read_only(self):
        for tool in WRITE_TOOLS:
            with self.subTest(tool=tool):
                result = self.dispatch(tool, hinted_read_only=True)
                self.assertIn("__approval__", result)
        self.assertEqual(self.calls, [])

    def test_read_tools_keep_the_normal_behaviour(self):
        for tool in READ_TOOLS:
            with self.subTest(tool=tool):
                result = self.dispatch(tool, hinted_read_only=True)
                self.assertNotIn("__approval__", result)
        self.assertEqual(self.calls, list(READ_TOOLS))
        self.assertIn("__approval__", self.dispatch("search_gmail_messages", hinted_read_only=False))  # tanpa anotasi baca-saja tetap kartu seperti MCP lain

    def test_allow_rule_does_not_skip_the_card_for_a_write_tool(self):
        approval_policy.add_rule("allow", "mcp_call", f"^{SERVER}:.*")
        self.assertEqual(approval_policy.evaluate("mcp_call", self.call_args("send_gmail_message"), "c1").kind, "ask")
        self.assertEqual(approval_policy.evaluate("mcp_call", self.call_args("get_events"), "c1").kind, "allow")  # baca tetap bisa diizinkan aturan

    def test_deny_rule_still_wins(self):
        approval_policy.add_rule("deny", "mcp_call", f"^{SERVER}:send_gmail_message$")
        self.assertEqual(approval_policy.evaluate("mcp_call", self.call_args("send_gmail_message"), "c1").kind, "deny")

    def test_session_grant_is_not_offered_nor_remembered(self):
        result = self.dispatch("send_gmail_message")
        labels = [option["label"] for option in result["__approval__"]["question"]["questions"][0]["options"]]
        self.assertNotIn(tl.SESSION_LABEL, labels)
        tl.run_approval(result["__approval__"], True, remember_for_session=True)
        self.assertEqual(self.calls, ["send_gmail_message"])
        self.assertIn("__approval__", self.dispatch("send_gmail_message"))  # kartu lagi
        self.assertEqual(approval_policy.session_count(), 0)

    def test_other_servers_are_not_affected(self):
        self.assertFalse(approval_policy.is_google_write("mcp_call", {"server": "lain", "tool": "send_gmail_message"}))
        self.assertFalse(approval_policy.is_google_write("run_shell", {"server": SERVER, "tool": "send_gmail_message"}))

    def test_auto_envelope_and_smart_approval_never_cover_mcp_calls(self):
        self.assertNotIn("mcp_call", auto_mode.AUTO_TOOLS)
        self.assertNotIn("mcp_call", job_envelope.ENVELOPE_TOOLS)
        self.assertNotIn("mcp_call", smart_approval.SMART_TOOLS)

    def test_read_allowlist_contains_no_write_looking_names(self):
        for name in approval_policy.GOOGLE_READ_TOOLS:
            self.assertRegex(name, r"^(search|get|list|read|check|inspect|query)_", name)


class CatalogEntryTests(unittest.TestCase):
    def test_google_workspace_is_pinned_and_declares_its_secrets_and_hosts(self):
        entry = curated_catalog.find("google-workspace")
        self.assertEqual(entry["id"], approval_policy.GOOGLE_SERVER_ID)
        self.assertEqual(entry["kind"], "mcp")
        self.assertIn("workspace-mcp==2.2.1", entry["args"])
        self.assertEqual(entry["requires"]["env"], ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"])
        self.assertIn("gmail.googleapis.com", entry["api_hosts"])
        self.assertEqual(entry["tree_hash"], curated_catalog.manifest_hash(entry))


if __name__ == "__main__":
    unittest.main()
