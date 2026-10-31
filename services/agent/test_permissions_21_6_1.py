"""Fase 21.6-1 (B-F6, B-F3, B-F9): izin sesi memperhatikan akses; Plan mode menutup tool tulis yang terlewat; hook "ask" tidak mematikan tool berkartu."""

import unittest
from unittest import mock

import permissions
import plan_mode
import test_tools_local as base
import tools_local as tl
from chat_pipeline import helpers
from store import app_settings


class SessionGrantAccessTests(base.LocalToolCase):
    """B-F6: izin sesi hasil baca TIDAK boleh berlaku untuk tulis; izin sesi hasil tulis berlaku untuk baca dan tulis."""

    def setUp(self):
        super().setUp()
        app_settings.set_outside_access(True)
        self.target = self.outside / "a.txt"
        self.target.write_text("isi", encoding="utf-8")

    def ask(self, name, args):
        return tl.dispatch_local_tool_call(name, args)[0]

    def test_read_grant_does_not_unlock_writing(self):
        card = self.ask("read_file", {"path": str(self.target)})["__approval__"]
        tl.run_approval(card, True, remember_for_session=True)
        self.assertEqual(self.ask("read_file", {"path": str(self.target)})["content"], "isi")  # baca sudah bebas
        response = self.ask("write_file", {"path": str(self.outside / "baru.txt"), "content": "x", "overwrite": False})
        self.assertIn("__approval__", response)  # tulis tetap lewat kartu
        self.assertEqual(response["__approval__"]["tool"], "outside_access")
        self.assertFalse((self.outside / "baru.txt").exists())

    def test_write_grant_covers_reads_and_writes_in_that_folder(self):
        card = self.ask("write_file", {"path": str(self.outside / "baru.txt"), "content": "x"})["__approval__"]
        tl.run_approval(card, True, remember_for_session=True)
        self.assertEqual(self.ask("read_file", {"path": str(self.target)})["content"], "isi")
        again = self.ask("write_file", {"path": str(self.outside / "lagi.txt"), "content": "y"})
        self.assertNotEqual(again.get("__approval__", {}).get("tool"), "outside_access")  # izin folder luar sudah ada

    def test_grants_stay_per_conversation_and_clear(self):
        permissions.clear_session_grants()  # keadaan global antar-tes
        self.addCleanup(permissions.clear_session_grants)
        permissions.grant_session("c1", str(self.outside), "read")
        permissions.grant_session("c1", str(self.outside), "readwrite")
        self.assertEqual(permissions.session_grants("c1"), [permissions.audit.normalize(str(self.outside))])
        self.assertEqual(permissions.session_grants("c2"), [])
        self.assertGreaterEqual(permissions.clear_session_grants(), 1)

    def test_default_access_of_grant_session_is_the_safe_one(self):
        permissions.grant_session("c1", str(self.outside))
        self.assertEqual(permissions.session_grant_access("c1", str(self.outside)), "read")


class PlanModeGapTests(unittest.TestCase):
    def test_remaining_side_effect_tools_are_blocked_in_plan(self):
        with mock.patch.object(plan_mode, "is_active", return_value=True):
            for name, args in (
                ("about_me_update", {"text": "x"}),
                ("todo", {"todos": []}),
                ("process_manage", {"action": "stop", "id": "p1"}),
            ):
                with self.subTest(tool=name):
                    self.assertEqual(plan_mode.blocked(name, args)["error"], "plan_mode_blocked")

    def test_read_only_process_actions_stay_allowed(self):
        with mock.patch.object(plan_mode, "is_active", return_value=True):
            for action in ("list", "status", "output", "wait"):
                with self.subTest(action=action):
                    self.assertIsNone(plan_mode.blocked("process_manage", {"action": action, "id": "p1"}))

    def test_nothing_is_blocked_outside_plan(self):
        with mock.patch.object(plan_mode, "is_active", return_value=False):
            self.assertIsNone(plan_mode.blocked("about_me_update", {"text": "x"}))
            self.assertIsNone(plan_mode.blocked("process_manage", {"action": "stop", "id": "p1"}))

    def test_filter_tools_drops_them_from_the_offer(self):
        from providers.tools import FunctionDeclaration, Tool

        decls = [FunctionDeclaration(name=n, description="d", parameters={"type": "OBJECT", "properties": {}}) for n in ("about_me_update", "todo", "memory_search")]
        with mock.patch.object(plan_mode, "is_active", return_value=True):
            kept = plan_mode.filter_tools([Tool(function_declarations=decls)])
        names = [d.name for tool in kept for d in tool.function_declarations]
        self.assertEqual(names, ["memory_search"])


class HookAskTests(unittest.TestCase):
    def test_every_tool_that_raises_its_own_card_is_known_to_the_hook_path(self):
        for name in ("execute_code", "send_message", "coding_agent", "vault_fill", "outside_access", "write_file", "run_shell", "move_files"):
            with self.subTest(tool=name):
                self.assertTrue(helpers.tool_has_own_approval(name, {}))

    def test_tools_without_a_card_still_get_the_hook_gate(self):
        for name in ("read_file", "list_dir", "web_search", "memory_search"):
            with self.subTest(tool=name):
                self.assertFalse(helpers.tool_has_own_approval(name, {}))


if __name__ == "__main__":
    unittest.main()
