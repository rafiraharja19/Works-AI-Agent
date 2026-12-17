"""34.9c: mode ``tab`` (tab agen di dalam Works): matriks izin sama dengan ``works``, sambungan ke API desktop hanya di memori, pagar pengalihan, kolom sandi, dan rahasia."""

import asyncio
import io
import json
import logging
import unittest
from unittest import mock

import approval_policy
import browser_control as bc
import browser_tab as bt
import mcp_manager
import remote_access
import run_context
import secret_store
from pydantic import ValidationError
from routers import browser as router
from store import audit, db

PORT = 41234
TOKEN = "ab" * 24


def run(coro):
    return asyncio.run(coro)


class Case(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, secret_store.MemoryBackend())
        approval_policy.clear_session()
        self.addCleanup(approval_policy.clear_session)
        bc.reset_session()
        self.addCleanup(bc.reset_session)
        self.addCleanup(bt.clear)
        token = run_context.set_current(run_context.RunContext(conversation_id="c1"))
        self.addCleanup(run_context._current.reset, token)

    def settings(self, *sites, mode="tab"):
        bc.update_settings(enabled=True, sites=list(sites), mode=mode)


CASES = [
    ("browser_snapshot", {}),
    ("browser_navigate", {"url": "https://allowed.example/a"}),
    ("browser_navigate", {"url": "https://other.example/a"}),
    ("browser_navigate", {"url": "file:///C:/secret.txt"}),
    ("browser_click", {"element": "Buy", "ref": "@e3"}),
    ("browser_type", {"element": "Search box", "ref": "@e2", "text": "hello"}),
    ("browser_type", {"element": "Password field", "ref": "@e4", "text": "x"}),
    ("browser_evaluate", {"function": "() => document.cookie"}),
    ("browser_run_code", {"code": "async (page) => 1"}),
    ("browser_file_upload", {"paths": ["C:/a.txt"]}),
    ("browser_take_screenshot", {}),
    ("browser_navigate_back", {}),
]


class MatrixTests(Case):
    def decisions(self, mode, current):
        self.settings("allowed.example", mode=mode)
        with bc._lock:
            bc._current_url = current
        return [(d.kind, d.host, d.code, d.summary) for d in (bc.plan(tool, args) for tool, args in CASES)]

    def test_tab_permission_matrix_equals_works(self):
        for current in (None, "https://allowed.example/start", "https://other.example/start"):
            with self.subTest(current=current):
                self.assertEqual(self.decisions("tab", current), self.decisions("works", current))

    def test_dangerous_tools_always_ask_and_passwords_are_refused_in_tab_mode(self):
        self.settings("allowed.example")
        with bc._lock:
            bc._current_url = "https://allowed.example/start"
        for tool, args in (("browser_evaluate", {"function": "() => 1"}), ("browser_run_code_unsafe", {"code": "x"}), ("browser_file_upload", {"paths": []})):
            self.assertEqual(bc.plan(tool, args).kind, "ask", tool)
        refused = bc.plan("browser_type", {"element": "Password field", "ref": "@e4", "text": "x"})
        self.assertEqual((refused.kind, refused.code), ("deny", "use_vault"))
        self.assertEqual(bc.plan("browser_navigate", {"url": "https://allowed.example/a"}).kind, "auto")
        card = bc.plan("browser_navigate", {"url": "https://other.example/a"})
        self.assertEqual((card.kind, card.host, card.summary.startswith("Open other.example")), ("ask", "other.example", True))

    def test_mode_label_and_switching_need_no_edge(self):
        self.assertIn("agent tab", bc.mode_label("tab"))
        with mock.patch.object(bc, "find_browser", return_value=None), mock.patch.object(bc, "_reconnect", return_value=True), mock.patch.object(bc, "stop"):
            bc.apply_settings(enabled=True, mode="tab")
            self.assertEqual(bc.get_settings()["mode"], "tab")
            with self.assertRaises(bc.BrowserError):
                bc.apply_settings(mode="works")  # works tetap butuh Edge/Chrome

    def test_show_has_no_window_in_tab_mode(self):
        self.settings()
        with self.assertRaises(bc.BrowserError) as raised:
            bc.show()
        self.assertEqual(raised.exception.code, "browser_tab_mode")


class FakeDesktop:
    """Pengganti ``browser_tab.rpc``: satu tab, satu sewa; URL hasil dikendalikan tes."""

    def __init__(self, url="https://allowed.example/start"):
        self.url = url
        self.calls = []
        self.redirect_to = None

    def __call__(self, method, params=None):
        params = params or {}
        self.calls.append((method, params))
        if method == "tab.open":
            self.url = params["url"]
            return {"tabId": "agent-aabbccddeeff"}
        if method == "lease.acquire":
            return {"leaseId": "c" * 32}
        if method == "navigate":
            self.url = self.redirect_to or params["url"]
            return {"url": self.url}
        if method == "blank":
            self.url = "about:blank"
            return {"url": self.url}
        if method == "snapshot":
            return {"url": self.url, "title": "T", "snapshot": '- button "Go" [@e1]'}
        if method == "url":
            return {"url": self.url, "title": "T"}
        if method == "screenshot":
            return {"url": self.url, "dataUrl": "data:image/png;base64,AAAA", "width": 1, "height": 1}
        return {}


class CallTests(Case):
    def setUp(self):
        super().setUp()
        bt.set_connection(PORT, TOKEN)
        self.desk = FakeDesktop()
        patcher = mock.patch.object(bt, "rpc", self.desk)
        patcher.start()
        self.addCleanup(patcher.stop)

    def call(self, tool, arguments, approved=False):
        return mcp_manager.call_browser(tool, arguments, approved=approved)

    def test_allowed_site_runs_through_the_api_and_the_page_url_leads_the_result(self):
        self.settings("allowed.example")
        result = self.call("browser_navigate", {"url": "https://allowed.example/a"})
        self.assertTrue(result["content"].startswith("Page URL: https://allowed.example/a"))
        self.assertIn("@e1", result["content"])
        clicked = self.call("browser_click", {"element": "Go", "ref": "e1"})  # tanpa @ dinormalkan
        self.assertIn(("click", {"leaseId": "c" * 32, "ref": "@e1"}), self.desk.calls)
        self.assertIn("Page URL:", clicked["content"])

    def test_the_newer_playwright_argument_name_target_works_as_ref(self):
        self.settings("allowed.example")
        self.call("browser_navigate", {"url": "https://allowed.example/a"})
        self.call("browser_type", {"target": "@e2", "text": "Ada"})
        self.assertIn(("type", {"leaseId": "c" * 32, "ref": "@e2", "text": "Ada"}), self.desk.calls)

    def test_redirect_to_a_site_that_is_not_allowed_gives_a_refusal_and_about_blank(self):
        self.settings("allowed.example")
        self.call("browser_navigate", {"url": "https://allowed.example/a"})
        self.desk.redirect_to = "https://evil.example/landing"
        result = self.call("browser_navigate", {"url": "https://allowed.example/b"}, approved=True)
        self.assertEqual(result["error"], "site_not_allowed")
        self.assertNotIn("@e1", json.dumps(result))
        self.assertEqual(self.desk.url, "about:blank")
        self.assertIn(("blank", {"leaseId": "c" * 32}), self.desk.calls)

    def test_a_click_that_lands_on_another_site_is_replaced_by_a_refusal(self):
        self.settings("allowed.example")
        self.call("browser_navigate", {"url": "https://allowed.example/a"})
        self.desk.url = "https://evil.example/after-click"
        result = self.call("browser_click", {"element": "Go", "ref": "@e1"})
        self.assertEqual(result["error"], "site_not_allowed")
        self.assertEqual(self.desk.url, "about:blank")

    def test_card_for_a_non_navigate_action_frees_the_host_of_the_agent_tab_not_playwright(self):
        self.settings("allowed.example")
        self.call("browser_navigate", {"url": "https://card.example/form"}, approved=True)
        # Playwright (tidak dipakai di mode tab) menunjuk situs lain; kartu harus membebaskan situs tab agen.
        with mock.patch.object(bc, "current_url", return_value="https://stale-playwright.example/") as playwright:
            clicked = self.call("browser_click", {"element": "Go", "ref": "@e1"}, approved=True)
        self.assertNotIn("error", clicked)
        self.assertIn("Page URL: https://card.example/form", clicked["content"])
        playwright.assert_not_called()

    def test_screenshot_is_an_inline_image_and_unknown_tools_are_unsupported(self):
        self.settings("allowed.example")
        self.call("browser_navigate", {"url": "https://allowed.example/a"})
        shot = self.call("browser_take_screenshot", {})
        self.assertEqual(shot["__images__"], [{"type": "inline", "mime_type": "image/png", "data": "AAAA"}])
        self.assertEqual(self.call("browser_hover", {"element": "x", "ref": "@e1"})["error"], "tab_tool_unsupported")

    def test_bad_ref_and_submit_are_rejected_before_any_call(self):
        self.settings("allowed.example")
        self.call("browser_navigate", {"url": "https://allowed.example/a"})
        before = len(self.desk.calls)
        self.assertEqual(self.call("browser_click", {"element": "x", "ref": "e1; drop"})["error"], "tab_call_failed")
        self.assertEqual(self.call("browser_type", {"element": "Search", "ref": "@e2", "text": "x", "submit": True})["error"], "tab_call_failed")
        self.assertEqual(len(self.desk.calls), before)

    def test_the_action_limit_still_applies(self):
        self.settings("allowed.example")
        with mock.patch.object(bc, "MAX_ACTIONS", 1):
            self.call("browser_navigate", {"url": "https://allowed.example/a"})
            self.assertEqual(self.call("browser_snapshot", {})["error"], "browser_action_limit")

    def test_owner_pause_is_a_clear_tool_result_not_a_crash_and_resumes_afterwards(self):
        self.settings("allowed.example")
        self.call("browser_navigate", {"url": "https://allowed.example/a"})
        paused = {"on": True}
        real = self.desk

        def desk(method, params=None):
            if paused["on"] and method != "lease.release":
                raise bt.TabError("dijeda pemilik")
            return real(method, params)

        with mock.patch.object(bt, "rpc", desk):
            for tool, args in (("browser_click", {"element": "Go", "ref": "@e1"}), ("browser_snapshot", {}), ("browser_type", {"ref": "@e1", "text": "x"}), ("browser_navigate", {"url": "https://allowed.example/b"})):
                result = self.call(tool, args)
                self.assertEqual(result["error"], "tab_paused_by_owner", tool)
                self.assertIn("press Continue", result["message"])
                self.assertNotIn("dijeda", result["message"])
            paused["on"] = False
            self.assertNotIn("error", self.call("browser_snapshot", {}))

    def test_pause_does_not_change_the_permission_matrix(self):
        self.settings("allowed.example")
        self.call("browser_navigate", {"url": "https://allowed.example/a"})
        plan = bc.plan("browser_navigate", {"url": "https://card.example/x"})
        with mock.patch.object(bt, "rpc", side_effect=bt.TabError("dijeda pemilik")):
            self.assertEqual(bt.call("browser_snapshot", {})["error"], "tab_paused_by_owner")
        self.assertEqual(bc.plan("browser_navigate", {"url": "https://card.example/x"}), plan)

    def test_stop_releases_the_lease(self):
        self.settings("allowed.example")
        self.call("browser_navigate", {"url": "https://allowed.example/a"})
        with mock.patch.object(bc, "stop"), mock.patch("mcp_manager.manager.disconnect"), mock.patch("tools_local.audit_event"):
            bc.stop_control()
        self.assertEqual(self.desk.calls[-1][0], "lease.release")


class ConnectionTests(Case):
    def test_validation_is_strict_and_the_host_is_never_taken_from_the_payload(self):
        for bad in ({"port": 0, "token": TOKEN}, {"port": 70000, "token": TOKEN}, {"port": "80", "token": TOKEN}, {"port": PORT, "token": "short"}, {"port": PORT, "token": "G" * 48}, {"port": PORT, "token": TOKEN, "host": "evil.example"}):
            with self.subTest(bad=bad), self.assertRaises(ValidationError):
                router.TabAgentConnection(**bad)
        self.assertFalse(bt.connected())
        self.assertEqual(run(router.post_tab_agent_connection(router.TabAgentConnection(port=PORT, token=TOKEN))), {"ok": True})
        self.assertTrue(bt.connected())
        self.assertEqual(bt.HOST, "127.0.0.1")

    def test_no_read_route_and_not_reachable_from_remote_access(self):
        methods = {method for route in router.router.routes if getattr(route, "path", "") == "/api/browser/tab-agent/connection" for method in route.methods}
        self.assertEqual(methods, {"POST"})
        self.assertFalse(remote_access.is_allowed("POST", "/api/browser/tab-agent/connection"))
        self.assertFalse(remote_access.is_allowed("GET", "/api/browser/tab-agent/connection"))

    def test_port_and_token_never_appear_in_status_logs_or_audit(self):
        stream = io.StringIO()
        handler = logging.StreamHandler(stream)
        logging.getLogger().addHandler(handler)
        self.addCleanup(logging.getLogger().removeHandler, handler)
        run(router.post_tab_agent_connection(router.TabAgentConnection(port=PORT, token=TOKEN)))
        self.settings("allowed.example")
        status = json.dumps(bc.status())
        self.assertTrue(json.loads(status)["tab_connected"])
        rows = json.dumps(audit.recent(500), default=str)
        for blob in (status, stream.getvalue(), rows):
            self.assertNotIn(TOKEN, blob)
            self.assertNotIn(str(PORT), blob)
        with mock.patch("urllib.request.OpenerDirector.open", side_effect=OSError(f"refused 127.0.0.1:{PORT} {TOKEN}")):
            with self.assertRaises(bt.TabError) as raised:
                bt.rpc("snapshot", {})
        self.assertNotIn(TOKEN, str(raised.exception))
        self.assertNotIn(str(PORT), str(raised.exception))
        self.assertIsNone(raised.exception.__cause__)

    def test_without_a_connection_calls_fail_closed(self):
        self.settings("allowed.example")
        result = mcp_manager.call_browser("browser_navigate", {"url": "https://allowed.example/a"}, approved=True)
        self.assertEqual(result["error"], "tab_call_failed")


if __name__ == "__main__":
    unittest.main()
