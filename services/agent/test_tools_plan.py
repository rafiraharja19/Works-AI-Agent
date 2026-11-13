"""Fase 18.3: tool propose_plan, kartu Rencana, dan keputusan pengguna."""

import unittest

import plan_mode
import resume_guard
import run_context
import tools_plan
import work_mode
from chat_pipeline import helpers
from store import audit, db

PLAN = {
    "goal": "Sortir Downloads berdasarkan jenis",
    "steps": [
        {"text": "Daftar isi Downloads", "paths": ["D:/Downloads"]},
        {"text": "Pindahkan PDF", "paths": ["D:/Downloads/*.pdf"], "commands": ["move_files"]},
    ],
    "risks": ["Nama berkas bentrok"],
    "rollback": "Roll back turn",
}


class PlanToolCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.conversation = db.insert("conversations", {})["id"]
        self.enter(channel="desktop")

    def enter(self, channel="desktop", subagent=False):
        token = run_context.set_current(run_context.RunContext(conversation_id=self.conversation, task_id="t1", channel=channel, subagent=subagent))
        self.addCleanup(run_context._current.reset, token)

    def plan_mode_on(self):
        work_mode.set_mode(self.conversation, "plan")


class DispatchTests(PlanToolCase):
    def test_only_works_in_plan_mode(self):
        response, _ = tools_plan.dispatch("propose_plan", PLAN)
        self.assertEqual(response["error"], "not_in_plan_mode")

    def test_subagents_cannot_propose(self):
        self.plan_mode_on()
        self.enter(subagent=True)
        self.assertEqual(tools_plan.dispatch("propose_plan", PLAN)[0]["error"], "not_available")

    def test_valid_plan_becomes_a_card_with_four_choices_and_the_full_plan(self):
        self.plan_mode_on()
        response, _ = helpers._dispatch_any_tool_call("propose_plan", PLAN)
        approval = response["__approval__"]
        self.assertEqual((approval["tool"], approval["tier"]), ("propose_plan", "read"))
        item = approval["question"]["questions"][0]
        self.assertEqual([option["label"] for option in item["options"]], ["Run in Manual", "Run in Auto", "Revise", "Cancel"])
        self.assertLessEqual(len(item["header"]), 12)
        for text in ("Sortir Downloads", "1. Daftar isi Downloads", "2. Pindahkan PDF", "path: D:/Downloads/*.pdf", "run: move_files", "Nama berkas bentrok", "Roll back turn"):
            self.assertIn(text, item["question"])
        self.assertEqual(audit.recent(1, "propose_plan")[0]["decision"], "asked")
        self.assertEqual(work_mode.get(self.conversation), "plan")  # mengajukan tidak mengganti mode

    def test_validation_limits_and_redaction(self):
        self.plan_mode_on()
        for bad in ({}, {"goal": "x"}, {"goal": "x", "steps": []}, {"goal": "x", "steps": [{"text": " "}]}, {"goal": "x", "steps": [{"text": "a"}] * 21}):
            with self.subTest(bad=bad):
                self.assertEqual(tools_plan.dispatch("propose_plan", bad)[0]["error"], "invalid_arguments")
        plan, _ = tools_plan.normalize({"goal": "Pakai kunci sk-TEST1234567890abcdef", "steps": [{"text": "langkah", "commands": ["curl -H 'Bearer sk-TEST1234567890abcdef'"]}]})
        self.assertNotIn("sk-TEST1234567890abcdef", str(plan))

    def test_plan_card_is_resumable_and_not_session_cacheable(self):
        approval = {"tool": "propose_plan", "args": PLAN, "slot": 0, "results": [None]}
        self.assertTrue(resume_guard._valid_approval(approval))
        import approval_policy

        self.assertIn("propose_plan", approval_policy.NO_SESSION_TOOLS)
        self.assertIn("propose_plan", approval_policy.HIDE_SESSION_OPTION)


class ResolveTests(PlanToolCase):
    def setUp(self):
        super().setUp()
        self.plan_mode_on()
        self.approval = tools_plan.dispatch("propose_plan", PLAN)[0]["__approval__"]

    def answer(self, label, other=None):
        item = {"question": self.approval["question"]["questions"][0]["question"], "selected": [label] if label else []}
        if other:
            item["other_text"] = other
        return [item]

    def test_run_in_manual_switches_the_mode_and_remembers_it(self):
        result = tools_plan.resolve(self.approval, self.answer("Run in Manual"))
        self.assertEqual((result["decision"], result["mode"]), ("approved", "manual"))
        self.assertEqual(work_mode.get(self.conversation), "manual")
        self.assertEqual(work_mode.last_mode(), "manual")
        self.assertIsNone(plan_mode.blocked("write_file", {}))  # tool berefek samping kembali tersedia untuk eksekusi
        self.assertEqual(audit.recent(1, "propose_plan")[0]["decision"], "approved")

    def test_run_in_auto_from_the_desktop(self):
        result = tools_plan.resolve(self.approval, self.answer("Run in Auto"))
        self.assertEqual((result["decision"], result["mode"]), ("approved", "auto"))
        self.assertEqual(work_mode.get(self.conversation), "auto")

    def test_run_in_auto_is_refused_from_web_remote_and_stays_in_plan(self):
        self.enter(channel="web-remote")
        result = tools_plan.resolve(self.approval, self.answer("Run in Auto"))
        self.assertEqual((result["decision"], result["mode"]), ("not_applied", "plan"))
        self.assertEqual(work_mode.get(self.conversation), "plan")

    def test_run_in_auto_from_telegram_works_without_changing_the_desktop_default(self):  # Fase 18.9
        work_mode.set_last_mode("manual")
        self.enter(channel="telegram")
        result = tools_plan.resolve(self.approval, self.answer("Run in Auto"))
        self.assertEqual((result["decision"], result["mode"]), ("approved", "auto"))
        self.assertEqual(work_mode.last_mode(), "manual")

    def test_run_in_manual_from_a_remote_channel_works_but_does_not_change_the_desktop_default(self):
        work_mode.set_last_mode("auto")
        self.enter(channel="telegram")
        self.assertEqual(tools_plan.resolve(self.approval, self.answer("Run in Manual"))["mode"], "manual")
        self.assertEqual(work_mode.last_mode(), "auto")

    def test_revise_keeps_plan_and_passes_the_notes(self):
        result = tools_plan.resolve(self.approval, self.answer("Revise", other="Jangan sentuh folder Arsip"))
        self.assertEqual((result["decision"], result["mode"], result["notes"]), ("revise", "plan", "Jangan sentuh folder Arsip"))
        self.assertEqual(work_mode.get(self.conversation), "plan")

    def test_revision_rises_after_revise_and_resets_after_a_decision(self):
        self.plan_mode_on()
        revision = lambda: tools_plan.dispatch("propose_plan", PLAN)[0]["__approval__"]["question"]["questions"][0]["revision"]
        self.assertEqual(revision(), 1)
        tools_plan.resolve(self.approval, self.answer("Revise", other="lebih pendek"))
        self.assertEqual(revision(), 2)
        tools_plan.resolve(self.approval, self.answer("Revise", other="lagi"))
        self.assertEqual(revision(), 3)
        tools_plan.resolve(self.approval, self.answer("Cancel"))
        self.assertEqual(revision(), 1)

    def test_cancel_and_unknown_answers_do_nothing(self):
        for answers in (self.answer("Cancel"), self.answer("Bebas"), self.answer(None), [], None, "setuju", [{"selected": ["Run in Manual", "Run in Auto"]}]):
            with self.subTest(answers=answers):
                result = tools_plan.resolve(self.approval, answers)
                self.assertEqual((result["decision"], result["mode"]), ("cancelled", "plan"))
                self.assertEqual(work_mode.get(self.conversation), "plan")

    def test_free_text_without_a_choice_is_treated_as_revise(self):
        result = tools_plan.resolve(self.approval, self.answer(None, other="Tambah langkah backup"))
        self.assertEqual(result["decision"], "revise")


if __name__ == "__main__":
    unittest.main()
