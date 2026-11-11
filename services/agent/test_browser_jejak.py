"""14b 10.4 (15.7g) banner "controlled" + Stop dan jejak aksi: Stop menutup sesi dan menolak aksi berikutnya; jejak dari audit tanpa isi form."""

import json
import unittest
from unittest import mock

import browser_control as bc
import mcp_manager
import run_context
import secret_store
import tools_local
from store import db

SECRET = "rahasia-super-123"


class TrailCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        secret_store.set_backend(secret_store.MemoryBackend())
        bc.reset_session()
        self.addCleanup(bc.reset_session)
        token = run_context._current.set(run_context.RunContext(channel="desktop", conversation_id="c1"))
        self.addCleanup(run_context._current.reset, token)
        bc.update_settings(enabled=True, sites=["contoh.id"], mode="works")
        self.calls = []

        def fake_call(server, tool, arguments, timeout=60):
            self.calls.append(tool)
            if tool == "browser_tabs":
                return {"content": "### Open tabs\n- 0: [A](https://contoh.id/)\n- 1: [B](about:blank)"}
            return {"content": "### Page\n- Page URL: https://contoh.id/\n"}

        patcher = mock.patch.object(mcp_manager.manager, "call", side_effect=fake_call)
        patcher.start()
        self.addCleanup(patcher.stop)
        patcher = mock.patch.object(mcp_manager.manager, "disconnect")
        self.disconnect = patcher.start()
        self.addCleanup(patcher.stop)
        patcher = mock.patch.object(bc, "stop", wraps=bc.stop)
        self.stop_spy = patcher.start()
        self.addCleanup(patcher.stop)

    def dispatch(self, tool, args):
        return mcp_manager.call_browser(tool, args)


class SessionTests(TrailCase):
    def test_session_view_follows_actions_and_tabs(self):
        self.assertFalse(bc.session_view()["active"])
        self.dispatch("browser_navigate", {"url": "https://contoh.id/"})
        self.dispatch("browser_tabs", {"action": "list"})
        view = bc.session_view()
        self.assertTrue(view["active"])
        self.assertEqual(view["tabs"], 2)
        self.assertEqual(view["actions"], 2)

    def test_stop_closes_session_and_refuses_next_action(self):
        self.dispatch("browser_navigate", {"url": "https://contoh.id/"})
        bc.stop_control()
        self.stop_spy.assert_called()
        self.disconnect.assert_called_with(bc.SERVER_ID)
        self.assertFalse(bc.session_view()["active"])
        before = len(self.calls)
        result = self.dispatch("browser_click", {"element": "Orders"})
        self.assertEqual(result["error"], "browser_session_stopped")
        self.assertEqual(len(self.calls), before)  # tidak ada aksi yang sampai ke browser
        self.assertEqual(bc.trail("c1")[-1]["action"], "Stopped by you")

    def test_turning_browser_on_again_starts_a_clean_session(self):
        self.dispatch("browser_snapshot", {})
        bc.stop_control()
        bc.reset_session()  # apply_settings -> start() memanggil ini saat dinyalakan lagi
        self.assertNotIn("error", self.dispatch("browser_snapshot", {}))


class TrailTests(TrailCase):
    def act_audited(self, tool, args):
        tools_local.audit_event("mcp_call", "allowed", f"{bc.SERVER_ID}:{tool}", {"site": "contoh.id", **bc.action_detail(tool, args)})

    def test_trail_has_time_origin_action_and_never_form_values(self):
        self.dispatch("browser_navigate", {"url": "https://contoh.id/path?token=" + SECRET})
        self.act_audited("browser_navigate", {"url": "https://contoh.id/path?token=" + SECRET})
        self.act_audited("browser_click", {"element": "Orders"})
        self.act_audited("browser_type", {"element": "Search", "text": SECRET})
        self.act_audited("browser_fill_form", {"fields": [{"name": "Email", "value": SECRET}]})
        self.act_audited("browser_press_key", {"key": "Enter"})
        self.act_audited("browser_press_key", {"key": "p"})
        items = bc.trail("c1")
        self.assertEqual([i["action"] for i in items], ["Opened page", "Clicked “Orders”", "Typed in “Search” field", "Filled in a form", "Pressed Enter", "Pressed a key"])
        self.assertTrue(all(i["origin"] == "contoh.id" and i["time"] for i in items))
        dump = json.dumps(items) + json.dumps(db.rows("SELECT summary, detail FROM audit_log"))
        self.assertNotIn(SECRET, dump)
        self.assertNotIn("token=", dump)

    def test_sensitive_element_name_is_not_echoed(self):
        self.assertEqual(bc.trail_label("browser_type", {"element": "Password input", "text": SECRET}), "Typed in")

    def test_other_conversations_and_blocked_rows_stay_out(self):
        self.act_audited("browser_click", {"element": "Orders"})
        tools_local.audit_event("mcp_call", "blocked", f"{bc.SERVER_ID}:browser_click", {"reason": "bad_url"})
        with mock.patch.object(run_context, "current", return_value=run_context.RunContext(channel="desktop", conversation_id="c2")):
            self.act_audited("browser_click", {"element": "Other"})
        self.assertEqual([i["action"] for i in bc.trail("c1")], ["Clicked “Orders”"])
        self.assertEqual(bc.trail("kosong"), [])

    def test_download_card_is_listed_as_asked_without_values(self):
        info = {"server": bc.SERVER_ID, "tool": "browser_click", "auto": False, "transport": "stdio"}
        with mock.patch.object(mcp_manager.manager, "classify", return_value=info), mock.patch.object(tools_local, "request_approval", return_value={"__approval__": {}}):
            mcp_manager.dispatch_mcp_tool_call("browser_click", {"element": "Download report.zip", "text": SECRET})
        last = bc.trail("c1")[-1]
        self.assertEqual(last["action"], "Download asked")
        self.assertNotIn(SECRET, json.dumps(db.rows("SELECT detail FROM audit_log")))


if __name__ == "__main__":
    unittest.main()
