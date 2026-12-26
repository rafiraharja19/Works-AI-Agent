"""31e.12: task and report formats (`agent_context/handoff.py`), roles, delivery, and how `delegate` uses them."""

from __future__ import annotations

import threading
import unittest

from agent_context import delivery, handoff, loader
from conversation_summary import estimate_tokens
from store import subagents as store
from test_integration_5_7 import IntegrationCase
from test_subagents import DbCase, Recorder, delegate, report, task

import skills_store
import subagents


def names_of(call):
    return sorted(d.name for t in call["tools"] or [] for d in t.function_declarations)


class TaskFormatTests(unittest.TestCase):
    def test_a_complete_task_is_rendered_with_locations(self):
        text = handoff.render_task(task("Find the bug", materials=["services/agent/subagents.py"], constraints=["Read only"]))
        for part in ("Goal: Find the bug", "- Read only", "- services/agent/subagents.py", "Done when: ", "Evidence required: "):
            self.assertIn(part, text)
        self.assertEqual(handoff.goal_of(text), "Find the bug")

    def test_empty_lists_say_none(self):
        self.assertIn("Constraints:\n- none", handoff.render_task(task("x")))

    def test_an_incomplete_task_names_every_missing_field(self):
        with self.assertRaises(handoff.TaskError) as caught:
            handoff.render_task({"goal": "x", "constraints": []})
        for field in ("materials", "done_when", "evidence"):
            self.assertIn(field, str(caught.exception))

    def test_copied_material_and_wrong_types_are_rejected(self):
        for changes in ({"materials": ["line one\nline two"]}, {"materials": ["x" * 501]}, {"materials": "a.py"}, {"goal": "  "}, {"constraints": [1]}):
            with self.subTest(changes=changes), self.assertRaises(handoff.TaskError):
                handoff.render_task({**task("x"), **changes})


class ReportFormatTests(unittest.TestCase):
    def test_complete_report_passes_with_common_markdown(self):
        self.assertIsNone(handoff.check_report(report("ok")))
        self.assertIsNone(handoff.check_report("**RESULT:** a\n## Done\n- b\n**Found**: c\nremaining: none\nEVIDENCE:\nhttps://x"))

    def test_broken_and_empty_reports_say_what_is_wrong(self):
        self.assertEqual(handoff.check_report("  "), "empty report")
        self.assertEqual(handoff.check_report(None), "empty report")
        problem = handoff.check_report("RESULT: a\nDONE:\nFOUND: c\nREMAINING: none")
        self.assertIn("DONE", problem)
        self.assertIn("EVIDENCE", problem)
        self.assertNotIn("FOUND", problem)

    def test_a_word_inside_a_sentence_is_not_a_heading(self):
        self.assertIn("RESULT", handoff.check_report("The result: fine."))


class OwnerViewTests(unittest.TestCase):
    def view(self, result, **extra):
        return handoff.owner_view({"result": result, **extra})

    def test_result_comes_first_and_none_sections_and_done_are_hidden(self):
        self.assertEqual(self.view(report("fine")), "fine\n\nFindings:\n\nfine")
        text = "**RESULT:** a\n## Done\n- secret step\n**Found**: none.\nREMAINING:\n- b\nEVIDENCE:\n- docs/x.md"
        self.assertEqual(self.view(text), "a\n\nNot finished:\n\n- b\n\nSources:\n\n- docs/x.md")

    def test_text_before_the_first_heading_is_kept_after_the_result(self):
        self.assertTrue(self.view("Note first.\n" + report("fine")).startswith("fine\n\nNote first.\n\n"))

    def test_a_broken_report_is_shown_as_written_with_its_note(self):
        shown = self.view("RESULT: half only", report_problem="missing or empty sections: DONE")
        self.assertIn("does not follow the expected format", shown)
        self.assertTrue(shown.endswith("RESULT: half only"))

    def test_a_truncated_report_says_cut_off_not_broken(self):
        shown = self.view("RESULT: long\nDONE: x\nFOUND: y", report_problem=handoff.TRUNCATED + "200.")
        self.assertIn("cut off", shown)
        self.assertNotIn("expected format", shown)
        self.assertNotIn("RESULT:", shown)
        self.assertIn("long\n\nFindings:\n\ny", shown)


class RoleFileTests(unittest.TestCase):
    ROLES = ("bot", "boss", "worker", "subagent", "external-agent")

    def test_every_role_and_protocol_loads_through_delivery(self):
        text = "\n".join(delivery.standing_rules(role, **({"bot_name": "Ada", "team_name": "Core"} if role in ("bot", "boss") else {})) for role in self.ROLES)
        for name, rule in loader.RULES.items():
            if name.startswith(("roles/", "protocols/")):
                self.assertIn(rule.body.split("{")[0][:40], text, name)

    def test_each_role_stays_within_150_tokens(self):
        for role in self.ROLES:
            rule = loader.RULES[f"roles/{role}"]
            self.assertEqual(rule.max_tokens, 150, role)
            self.assertLessEqual(estimate_tokens(rule.body), 150, role)

    def test_rule_files_are_english_ascii(self):
        for name, rule in loader.RULES.items():
            if name.startswith(("roles/", "protocols/")):
                self.assertTrue(rule.body.isascii(), name)


class DelegateFormatTests(DbCase):
    def test_subagent_gets_the_role_and_the_formatted_task(self):
        runner = Recorder(texts=(report("fine"),), echo=False)
        response, _ = delegate([task("Read the plan", materials=["docs/PLAN.md"])], runner)
        call = runner.calls[0]
        self.assertIn(delivery.standing_rules("subagent"), call["system_instruction"])
        self.assertEqual(call["contents"][0]["text"], handoff.render_task(task("Read the plan", materials=["docs/PLAN.md"])))
        result = response["results"][0]
        self.assertEqual(result["task"], "Read the plan")
        self.assertNotIn("report_problem", result)

    def test_an_incomplete_task_is_rejected_and_the_others_still_run(self):
        runner = Recorder()
        response, _ = delegate([{"goal": "x"}, task("y"), {"instruction": "old shape"}], runner)
        self.assertEqual([r["status"] for r in response["results"]], ["failed", "completed", "failed"])
        self.assertIn("done_when", response["results"][0]["error"])
        self.assertEqual(len(runner.calls), 1)

    def test_the_declaration_asks_for_the_five_fields(self):
        item = subagents.delegate_tool().function_declarations[0].parameters["properties"]["tasks"]["items"]
        self.assertEqual(item["required"], list(handoff.TASK_FIELDS))
        self.assertNotIn("instruction", item["properties"])

    def test_a_broken_report_is_marked_and_its_text_still_reaches_the_parent(self):
        response, _ = delegate([task("x")], Recorder(texts=("I found three things.",), echo=False))
        result = response["results"][0]
        self.assertEqual((result["status"], result["result"]), ("completed", "I found three things."))
        self.assertIn("missing or empty sections", result["report_problem"])

    def test_a_cut_report_is_called_truncated_and_the_parent_gets_raw_text(self):
        store.update_profile("peneliti", {"max_result_chars": 200})
        result = delegate([task("x")], Recorder(texts=(report("a" * 300),), echo=False))[0]["results"][0]
        self.assertEqual(result["result"], report("a" * 300)[:200])
        self.assertTrue(result["report_problem"].startswith(handoff.TRUNCATED + "200"))

    def test_an_empty_report_is_marked(self):
        response, _ = delegate([task("x")], Recorder(texts=(), echo=False))
        result = response["results"][0]
        self.assertEqual((result["status"], result["result"]), ("completed", None))
        self.assertIn("empty report", result["report_problem"])

    def test_a_subagent_that_fails_midway_is_failed_not_reported(self):
        def runner(**_kwargs):
            yield "RESULT: half"
            raise RuntimeError("model died")

        result = delegate([task("x")], runner)[0]["results"][0]
        self.assertEqual((result["status"], result["error"]), ("failed", "RuntimeError"))
        self.assertNotIn("report_problem", result)

    def test_parallel_subagents_are_checked_one_by_one(self):
        barrier = threading.Barrier(3)

        def runner(**kwargs):
            barrier.wait(timeout=5)
            goal = handoff.goal_of(kwargs["contents"][0]["text"])
            yield report(goal) if goal != "b" else "just prose"

        results = delegate([task(goal) for goal in "abc"], runner)[0]["results"]
        self.assertEqual([("report_problem" in r, r["task"]) for r in results], [(False, "a"), (True, "b"), (False, "c")])


class SkillOnDemandTests(IntegrationCase):
    PROFILE = {"skills": ["ringkas-rapat"], "tools": []}

    def run_profile(self, runner, **changes):
        store.ensure_defaults()
        profile = {**store.get_profile("peringkas"), **self.PROFILE, **changes}
        return subagents.run_subagent(profile, "do it", subagents.run_context.current(), runner=runner)

    def test_the_skill_is_listed_by_name_and_opened_when_needed(self):
        self.install_skill()
        seen = {}

        def runner(**kwargs):
            seen.update(kwargs)
            seen["opened"] = kwargs["tool_dispatcher"]("use_skill", {"name": "ringkas-rapat"})[0]
            seen["other"] = kwargs["tool_dispatcher"]("use_skill", {"name": "rahasia"})[0]
            yield report("ok")

        self.install_skill("rahasia", "Lain.")
        self.run_profile(runner)
        self.assertIn("ringkas-rapat: Meringkas rapat.", seen["system_instruction"])
        self.assertNotIn("Lakukan hal pertama", seen["system_instruction"])
        self.assertEqual(names_of(seen), ["use_skill"])
        self.assertIn("Lakukan hal pertama", seen["opened"]["instructions"])
        self.assertEqual(seen["other"]["error"], "skill_not_in_profile")

    def test_the_owners_skill_budget_applies_to_opened_skills(self):
        self.install_skill()
        store.update_settings({"skill_char_budget": 10})
        opened = {}

        def runner(**kwargs):
            opened.update(kwargs["tool_dispatcher"]("use_skill", {"name": "ringkas-rapat"})[0])
            yield report("ok")

        self.run_profile(runner)
        self.assertIn(subagents.TRUNCATION_MARK, opened["instructions"])
        self.assertLess(len(opened["instructions"]), 10 + len(subagents.TRUNCATION_MARK) + 2)

    def test_a_skill_the_model_may_not_load_is_still_sent_in_full(self):
        self.install_skill()
        skills_store.db.execute("UPDATE agent_skills SET disable_model_invocation = 1 WHERE name = 'ringkas-rapat'")
        seen = {}

        def runner(**kwargs):
            seen.update(kwargs)
            yield report("ok")

        self.run_profile(runner)
        self.assertIn("Lakukan hal pertama", seen["system_instruction"])
        self.assertIsNone(seen["tools"])


if __name__ == "__main__":
    unittest.main()
