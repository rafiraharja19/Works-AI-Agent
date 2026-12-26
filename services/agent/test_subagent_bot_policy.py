"""Fase 31d.1 butir G: subagen tidak boleh punya tool, folder, atau mode yang lebih luas daripada Bot induknya."""

import dataclasses
import unittest
from unittest import mock

import bot_policy
import permissions
import run_context
import subagents
import test_subagents
import work_mode
from store import db, subagents as store
from test_subagents import task


def _policy(**overrides):
    values = dict(
        team_id="t1", bot_id="b1", channel="desktop", is_boss=False, allowed_tools=frozenset({"delegate"}), allowed_skills=frozenset(),
        allowed_mcp=frozenset(), folder_grants=(), work_mode="manual", engine="works", model=None, model_fallback_to_routing=False,
        style="", global_max_usd_per_month=None, team_max_usd_per_month=None, bot_max_usd_per_month=None, fields={},
    )
    return bot_policy.EffectiveBotPolicy(**{**values, **overrides})


class SubagentBotPolicyTests(test_subagents.DbCase):
    def _run(self, policy, background=False):
        """Jalankan satu subagen di bawah ``policy``; kembalikan yang terlihat dari dalam subagen."""
        store.create_profile("luas", {"name": "Luas", "instruction": "x", "tools": ["web_search", "calculate", "read_file"]})
        db.execute("INSERT INTO conversations (id, title, created_at, updated_at, work_mode) VALUES ('c1', 't', ?, ?, 'auto')", (db.now_iso(), db.now_iso()))
        seen = {}

        def runner(**kwargs):
            context = run_context.current()
            seen.update(context=context, policy=bot_policy.active_policy(), mode=work_mode.get(context.conversation_id))
            seen["declared"] = {d.name for tool in (kwargs["tools"] or []) for d in tool.function_declarations}
            seen["calls"] = {name: kwargs["tool_dispatcher"](name, args)[0] for name, args in (("web_search", {"query": "a"}), ("calculate", {"expression": "1+1"}), ("read_file", {"path": "x.txt"}))}
            yield "ok"

        run_context.set_current(dataclasses.replace(run_context.current(), team_id=policy.team_id, bot_id=policy.bot_id, bot_policy=policy, route="r1"))
        tasks = {"tasks": [task("cek", profile="luas")]}
        if background:
            import background as background_module

            with mock.patch("budget_guard.block_reason", return_value=None):  # Bot palsu tanpa baris DB
                background_module.start_delegate([(store.get_profile("luas"), "cek")], run_context.current(), max_parallel=1, runner=runner, wait=True)
        else:
            response, _ = subagents.dispatch_delegate_tool_call("delegate", tasks, runner=runner)
            self.assertEqual(response["results"][0]["status"], "completed", response)
        return seen

    def _assert_narrowed(self, seen, policy):
        self.assertIs(seen["policy"], policy)
        self.assertEqual((seen["context"].team_id, seen["context"].bot_id, seen["context"].route), ("t1", "b1", "r1"))
        self.assertEqual(seen["mode"], "manual")  # mode Bot, bukan mode percakapan (auto)
        self.assertEqual(seen["declared"], set())
        self.assertNotIn("delegate", seen["declared"])
        for name, result in seen["calls"].items():
            self.assertIn(result.get("error"), ("tool_not_in_profile", "bot_policy_denied"), (name, result))

    def test_subagent_inherits_the_bot_tools_folders_and_mode(self):
        policy = _policy()
        self._assert_narrowed(self._run(policy), policy)
        with self.assertRaises(permissions.PermissionDenied):
            policy.resolve_path("x.txt")

    def test_a_tool_the_bot_has_stays_available_to_its_subagent(self):
        seen = self._run(_policy(allowed_tools=frozenset({"delegate", "calculate"})))
        self.assertEqual(seen["declared"], {"calculate"})

    def test_background_subagent_inherits_the_bot_policy(self):
        policy = _policy()
        self._assert_narrowed(self._run(policy, background=True), policy)

    def test_web_search_and_calculate_are_checked_against_the_bot_in_the_parent_dispatcher(self):
        from chat_pipeline.helpers import _make_agentic_dispatcher

        run_context.set_current(dataclasses.replace(run_context.current(), bot_policy=_policy()))
        dispatch = _make_agentic_dispatcher()
        for name, args in (("web_search", {"query": "a"}), ("calculate", {"expression": "1+1"})):
            self.assertEqual(dispatch(name, args)[0].get("error"), "bot_policy_denied", name)


if __name__ == "__main__":
    unittest.main()
