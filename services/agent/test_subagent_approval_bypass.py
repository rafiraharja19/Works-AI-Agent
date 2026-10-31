"""Fase 21.1 (AB-06-01): subagent tidak pernah mengeksekusi tindakan berisiko, walau induk sudah memberi izin sesi/aturan/Auto/amplop."""

import unittest
from unittest import mock

import approval_policy
import run_context
import tools_local
from store import db

ARGS = {"path": "C:/x/a.txt", "content": "hi", "overwrite": True}


class SubagentApprovalTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.ran = []
        patcher = mock.patch.object(tools_local, "_execute_approved", lambda tool, args: self.ran.append((tool, args)) or {"ok": True})
        patcher.start()
        self.addCleanup(patcher.stop)

    def attempt(self, subagent: bool, **extra):
        ctx = run_context.RunContext(channel="desktop", task_id="t", conversation_id="conv1", subagent=subagent, **extra)
        token = run_context.set_current(ctx)
        try:
            return tools_local.request_approval("write_file", dict(ARGS), "tulis", "p")
        finally:
            run_context._current.reset(token)

    def test_session_grant_runs_for_parent_but_not_for_subagent(self):
        approval_policy.remember_session("write_file", {}, "conv1")
        self.assertEqual(self.attempt(False), {"ok": True})
        self.assertEqual(len(self.ran), 1)
        result = self.attempt(True)
        self.assertIn("__approval__", result)
        self.assertEqual(len(self.ran), 1)  # subagent tidak mengeksekusi

    def test_allow_rule_does_not_apply_to_subagent(self):
        with mock.patch.object(approval_policy, "evaluate", return_value=approval_policy.Verdict("allow", "aturan")):
            result = self.attempt(True)
        self.assertIn("__approval__", result)
        self.assertEqual(self.ran, [])

    def test_smart_and_auto_never_run_for_subagent(self):
        import auto_mode
        import smart_approval

        with mock.patch.object(smart_approval, "allows", return_value=(True, "x")) as smart, mock.patch.object(auto_mode, "allows", return_value=(True, "x")) as auto:
            result = self.attempt(True)
        self.assertIn("__approval__", result)
        self.assertEqual(self.ran, [])
        smart.assert_not_called()
        auto.assert_not_called()

    def test_deny_rule_still_blocks_subagent(self):
        with mock.patch.object(approval_policy, "evaluate", return_value=approval_policy.Verdict("deny", "aturan tolak")):
            result = self.attempt(True)
        self.assertEqual(result.get("error", {}).get("code") if isinstance(result.get("error"), dict) else result.get("error"), "denied_by_rule")
        self.assertEqual(self.ran, [])


if __name__ == "__main__":
    unittest.main()
