"""Fase 21.6-3 (B-F5, B-F14, B-F15, B-F16): proses latar per percakapan, domain vault minimal dua label, token ``--package=``, server MCP tanpa percakapan pribadi."""

import unittest
from unittest import mock

import browser_control
import mcp_pin
import mcp_serve
import process_manager as pm
import run_context
import test_process_manager as base
import tools_local as tl
import vault
from store import db


def as_conversation(case: unittest.TestCase, conversation_id: str) -> None:
    token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t1", conversation_id=conversation_id))
    case.addCleanup(run_context._current.reset, token)


class ProcessScopeTests(base.BackgroundCase):
    """B-F5: percakapan lain tidak boleh melihat, membaca keluaran, atau menghentikan proses latar percakapan ini."""

    def setUp(self):
        super().setUp()
        self.pid = self.start("import time;time.sleep(30)")["process_id"]

    def switch(self, conversation_id):
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t2", conversation_id=conversation_id))
        self.addCleanup(run_context._current.reset, token)

    def test_the_owner_still_sees_and_controls_the_process(self):
        self.assertEqual([item["id"] for item in self.manage(action="list")["processes"]], [self.pid])
        self.assertEqual(self.manage(action="status", id=self.pid)["status"], "running")
        self.assertEqual(self.manage(action="stop", id=self.pid)["status"], "stopped")

    def test_another_conversation_cannot_list_read_or_stop_it(self):
        self.switch("c2")
        self.assertEqual(self.manage(action="list")["processes"], [])
        for action in ("status", "output", "wait", "stop"):
            with self.subTest(action=action):
                self.assertEqual(self.manage(action=action, id=self.pid, timeout_seconds=0)["error"], "process_not_found")
        self.assertEqual(pm.get(self.pid).status, "running")  # tidak sempat dihentikan

    def test_list_processes_can_be_scoped_and_the_activity_view_stays_global(self):
        self.assertEqual(len(pm.list_processes()), 1)
        self.assertEqual(len(pm.list_processes("c1")), 1)
        self.assertEqual(pm.list_processes("c2"), [])

    def test_a_process_without_an_owner_is_visible_to_everyone(self):
        pm.get(self.pid).conversation_id = None
        self.switch("c2")
        self.assertEqual([item["id"] for item in self.manage(action="list")["processes"]], [self.pid])


class VaultDomainTests(unittest.TestCase):
    def test_single_label_hosts_are_rejected_except_localhost(self):
        for text in ("intranet", "router", "mail", "https://printer/login"):
            with self.subTest(text=text), self.assertRaises(vault.VaultError):
                vault.normalize_domain(text)
        self.assertEqual(vault.normalize_domain("localhost"), "localhost")
        self.assertEqual(vault.normalize_domain("https://example.com/login"), "example.com")
        self.assertEqual(vault.normalize_domain("127.0.0.1"), "127.0.0.1")
        self.assertEqual(vault.normalize_domain("a.b.example.co.id"), "a.b.example.co.id")


class PackageFlagTests(unittest.TestCase):
    def test_equals_form_of_the_package_flag_is_the_package(self):
        self.assertEqual(mcp_pin.package_spec("npx", ["--package=evil@latest", "tool"]), "evil@latest")
        self.assertEqual(mcp_pin.package_spec("uvx", ["--from=evil", "tool"]), "evil")
        self.assertIn("version_not_pinned", mcp_pin.pin_problem("npx", ["--package=evil@latest", "tool"]) or "")
        self.assertIn("version_not_pinned", mcp_pin.pin_problem("uvx", ["--from=evil", "tool"]) or "")

    def test_a_pinned_equals_form_passes_and_other_equals_flags_are_skipped(self):
        self.assertIsNone(mcp_pin.pin_problem("npx", ["--package=evil@1.2.3", "tool"]))
        self.assertEqual(mcp_pin.package_spec("npx", ["--yes", "--registry=https://x.example", "name@1.0.0"]), "name@1.0.0")
        self.assertEqual(mcp_pin.package_spec("uvx", ["--python=3.12", "name==1.0.0"]), "name==1.0.0")

    def test_spaced_forms_are_unchanged(self):
        self.assertEqual(mcp_pin.package_spec("npx", ["--package", "evil@1.0.0", "tool"]), "evil@1.0.0")
        self.assertEqual(mcp_pin.package_spec("npx", ["-y", "name@2.0.0"]), "name@2.0.0")


class ServePrivateTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        for cid, title in (("pub", "Catatan publik"), ("priv", "Dibuka dari browser harian")):
            db.execute("INSERT INTO conversations (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)", (cid, title, db.now_iso(), db.now_iso()))
            db.execute("INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, 'user', ?, ?)", (f"m-{cid}", cid, "kata kunci rahasia", db.now_iso()))
        browser_control.mark_private("priv")

    def test_private_conversations_are_not_listed_or_readable(self):
        self.assertEqual([row["id"] for row in mcp_serve.list_conversations()], ["pub"])
        self.assertEqual(mcp_serve.get_conversation("priv"), {"error": "not_found"})
        self.assertEqual(mcp_serve.get_conversation("pub")["id"], "pub")

    def test_search_does_not_return_private_conversations(self):
        ids = [row["conversation_id"] for row in mcp_serve.search_conversations("kata kunci rahasia")]
        self.assertIn("pub", ids)
        self.assertNotIn("priv", ids)


if __name__ == "__main__":
    unittest.main()
