"""15.7-b tool brankas: model hanya melihat nama; nilai tidak pernah ke prompt, hasil tool, atau audit; isi kolom hanya di domain yang terikat dan selalu lewat kartu."""

import json
import unittest
from types import SimpleNamespace
from unittest import mock

import approval_policy
import browser_control as bc
import capabilities
import mcp_manager
import run_context
import secret_store
import tools_local
import tools_vault as tv
import vault
from store import db

PASSWORD = "Sup3r-Rahasia-Banget-42"


class VaultToolCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, secret_store.MemoryBackend())
        bc.reset_session()
        self.addCleanup(bc.reset_session)
        vault.put("bank", "contoh.id", PASSWORD)
        bc.update_settings(enabled=True, sites=["contoh.id"])
        self.typed: list[dict] = []
        self.tab_url = "https://contoh.id/masuk"

        def fake_call(server, tool, arguments, timeout=60):
            if tool == "browser_tabs":
                return {"content": f"### Open tabs\n- 0: (current) [Masuk]({self.tab_url})"}
            if tool == "browser_type":
                self.typed.append(dict(arguments))
                return {"content": f"await page.getByRole('textbox').fill('{arguments['text']}');"}  # server mengulang nilai di keluarannya
            return {"content": "ok"}

        patcher = mock.patch.object(mcp_manager.manager, "call", side_effect=fake_call)
        patcher.start()
        self.addCleanup(patcher.stop)

    def audit_text(self) -> str:
        return json.dumps(db.rows("SELECT * FROM audit_log"), default=str)


class ListAndRequestTests(VaultToolCase):
    def test_list_shows_names_and_domains_only(self):
        result, _ = tv.dispatch_vault_tool_call("vault_list", {})
        self.assertEqual(result, {"entries": [{"name": "bank", "domain": "contoh.id"}]})
        self.assertNotIn(PASSWORD, json.dumps(result))

    def test_tools_are_offered_only_when_the_browser_is_on_and_the_vault_has_entries(self):
        self.assertTrue(tv.available())
        self.assertTrue(capabilities.gather("x").vault)
        self.assertFalse(capabilities.gather("x", enabled=False).vault)  # incognito
        bc.update_settings(enabled=False)
        self.assertFalse(tv.available())
        bc.update_settings(enabled=True)
        vault.delete("bank")
        self.assertFalse(tv.available())

    def test_fill_asks_with_a_card_that_never_contains_the_value(self):
        result, _ = tv.dispatch_vault_tool_call("vault_fill", {"name": "bank", "element": "Password", "target": "e12"})
        card = result["__approval__"]
        self.assertEqual(card["tool"], "vault_fill")
        self.assertNotIn(PASSWORD, json.dumps(card, default=str))
        self.assertEqual(self.typed, [])  # belum diisi sebelum disetujui
        self.assertNotIn(PASSWORD, self.audit_text())

    def test_fill_never_gets_session_or_rule_permission(self):
        self.assertIn("vault_fill", approval_policy.NO_SESSION_TOOLS)
        self.assertIn("vault_fill", approval_policy.HIDE_SESSION_OPTION)
        self.assertIn("vault_fill", approval_policy.APPROVAL_TOOLS)
        card = tools_local.approval_question({"tool": "vault_fill", "summary": "s", "preview": "p"})["questions"][0]
        self.assertNotIn("Setujui sesi ini", [option["label"] for option in card["options"]])

    def test_invalid_requests_are_rejected(self):
        for args in ({}, {"name": "bank"}, {"name": "bank", "element": "x", "target": "y", "extra": 1}, {"name": "bank", "element": " ", "target": "y"}, {"name": "tidak-ada", "element": "x", "target": "y"}):
            with self.subTest(args=args):
                result, _ = tv.dispatch_vault_tool_call("vault_fill", args)
                self.assertIn("error", result)

    def test_subagents_and_a_disabled_browser_cannot_use_it(self):
        with mock.patch.object(run_context, "current", return_value=SimpleNamespace(subagent=True)):
            self.assertEqual(tv.dispatch_vault_tool_call("vault_list", {})[0]["error"], "not_available")
        bc.update_settings(enabled=False)
        self.assertEqual(tv.dispatch_vault_tool_call("vault_fill", {"name": "bank", "element": "x", "target": "y"})[0]["error"], "browser_disabled")


class ApplyTests(VaultToolCase):
    def apply(self):
        return tv.apply({"name": "bank", "element": "Password", "target": "e12"})

    def test_fills_only_on_the_bound_domain_and_returns_no_value(self):
        result = self.apply()
        self.assertEqual(result, {"ok": True, "filled": "bank", "site": "contoh.id"})
        self.assertEqual(self.typed, [{"element": "Password", "target": "e12", "text": PASSWORD, "submit": False}])
        self.assertNotIn(PASSWORD, json.dumps(result))
        self.assertNotIn(PASSWORD, self.audit_text())

    def test_other_domains_get_nothing_typed(self):
        for url in ("https://penipu.com/masuk", "https://contoh.id.penipu.com/", "http://contoh.id/masuk", "about:blank"):
            with self.subTest(url=url):
                self.tab_url = url
                result = self.apply()
                self.assertIn("error", result)
                self.assertEqual(self.typed, [])
                self.assertNotIn(PASSWORD, json.dumps(result))
        self.assertNotIn(PASSWORD, self.audit_text())

    def test_the_page_is_read_again_at_approval_time(self):
        self.tab_url = "https://contoh.id/masuk"
        card, _ = tv.dispatch_vault_tool_call("vault_fill", {"name": "bank", "element": "Password", "target": "e12"})
        self.tab_url = "https://penipu.com/"  # halaman berpindah antara kartu dan persetujuan
        self.assertIn("error", self.apply())
        self.assertEqual(self.typed, [])
        self.assertIn("__approval__", card)

    def test_an_error_from_the_browser_is_reported_without_the_value(self):
        with mock.patch.object(mcp_manager.manager, "call", side_effect=lambda server, tool, arguments, timeout=60: {"content": "x"} if tool == "browser_tabs" else {"error": "mcp_call_failed", "message": f"gagal mengetik {PASSWORD}"}):
            with mock.patch.object(bc, "parse_current_tab_url", return_value="https://contoh.id/"):
                result = self.apply()
        self.assertEqual(result["error"], "fill_failed")
        self.assertNotIn(PASSWORD, json.dumps(result))
        self.assertNotIn(PASSWORD, self.audit_text())

    def test_unknown_page_and_disabled_browser_are_refused(self):
        with mock.patch.object(mcp_manager.manager, "call", return_value={"content": "tidak ada tab"}):
            self.assertEqual(self.apply()["error"], "page_unknown")
        bc.update_settings(enabled=False)
        self.assertEqual(self.apply()["error"], "browser_disabled")

    def test_the_value_is_redacted_from_later_browser_output(self):
        values = mcp_manager._redaction_values({"transport": "http", "id": "x"})
        echoed = mcp_manager._redact_result({"content": f"textbox 'Password': {PASSWORD}"}, values)
        self.assertNotIn(PASSWORD, json.dumps(echoed))


if __name__ == "__main__":
    unittest.main()
