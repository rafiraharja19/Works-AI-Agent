"""14b 10.2 (15.7d) batas sesi browser: 5 tab, 30 dtk per aksi, 100 aksi, 10 menit; berlaku juga di mode personal; pelanggaran masuk audit."""

import unittest
from unittest import mock

import browser_control as bc
import mcp_manager
import run_context
import secret_store
from store import db

TABS = "### Open tabs\n" + "\n".join(f"- {i}: [T](about:blank)" for i in range(5))


class LimitCase(unittest.TestCase):
    mode = "works"

    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        secret_store.set_backend(secret_store.MemoryBackend())
        bc.reset_session()
        self.addCleanup(bc.reset_session)
        token = run_context._current.set(run_context.RunContext(channel="desktop", conversation_id="c1"))
        self.addCleanup(run_context._current.reset, token)
        bc.update_settings(enabled=True, sites=["contoh.id"], mode=self.mode)
        self.now = 1000.0
        patcher = mock.patch.object(bc, "_clock", lambda: self.now)
        patcher.start()
        self.addCleanup(patcher.stop)
        patcher = mock.patch.object(bc, "stop", wraps=bc.stop)
        self.stop_spy = patcher.start()
        self.addCleanup(patcher.stop)
        self.calls = []
        self.result = {"content": "### Page\n- Page URL: https://contoh.id/\n"}

        def fake_call(server, tool, arguments, timeout=60):
            self.calls.append((tool, dict(arguments), timeout))
            if tool == "browser_tabs" and arguments.get("action") == "list":
                return {"content": TABS}
            return self.result

        patcher = mock.patch.object(mcp_manager.manager, "call", side_effect=fake_call)
        patcher.start()
        self.addCleanup(patcher.stop)

    def act(self, tool="browser_snapshot", args=None):
        return mcp_manager.call_browser(tool, args or {})

    def audited(self, reason):
        rows = db.rows("SELECT detail FROM audit_log WHERE decision = 'blocked'")
        return any(reason in str(row["detail"]) for row in rows)


class LimitTests(LimitCase):
    def test_sixth_tab_is_refused_and_audited(self):
        result = self.act("browser_tabs", {"action": "new"})
        self.assertEqual(result["error"], "browser_tab_limit")
        self.assertTrue(self.audited("browser_tab_limit"))
        self.assertNotIn(("browser_tabs", {"action": "new"}), [(c[0], c[1]) for c in self.calls])

    def test_action_over_30_seconds_is_stopped_with_a_clear_error(self):
        self.result = {"error": "mcp_call_failed", "message": "Panggilan MCP gagal: TimeoutError"}
        result = self.act()
        self.assertEqual(result["error"], "browser_action_timeout")
        self.assertEqual(self.calls[-1][2], 30.0)
        self.assertTrue(self.audited("browser_action_timeout"))

    def test_action_101_is_refused_and_the_session_stops(self):
        for _ in range(bc.MAX_ACTIONS):
            self.assertNotIn("error", self.act())
        result = self.act()
        self.assertEqual(result["error"], "browser_action_limit")
        self.assertTrue(self.audited("browser_action_limit"))
        self.stop_spy.assert_called()
        self.assertEqual(self.act()["error"], "browser_session_ended")  # tidak pulih sendiri

    def test_session_over_10_minutes_is_stopped(self):
        self.assertNotIn("error", self.act())
        self.now += bc.SESSION_SECONDS + 1
        self.assertEqual(self.act()["error"], "browser_session_time_limit")
        self.assertTrue(self.audited("browser_session_time_limit"))
        self.stop_spy.assert_called()

    def test_restarting_the_browser_starts_a_fresh_session(self):
        self.now += bc.SESSION_SECONDS + 1
        self.act(); self.act()
        bc.reset_session()
        self.assertNotIn("error", self.act())

    def test_limits_are_the_agreed_numbers(self):  # tes mutasi: menaikkan satu batas harus menggagalkan tes
        self.assertEqual((bc.MAX_TABS, bc.ACTION_TIMEOUT_SECONDS, bc.MAX_ACTIONS, bc.SESSION_SECONDS), (5, 30.0, 100, 600.0))


class PersonalLimitTests(LimitCase):
    mode = "personal"

    def test_personal_mode_is_limited_too(self):
        self.assertEqual(self.act("browser_tabs", {"action": "new"})["error"], "browser_tab_limit")
        for _ in range(bc.MAX_ACTIONS):
            self.act()
        self.assertEqual(self.act()["error"], "browser_action_limit")


if __name__ == "__main__":
    unittest.main()
