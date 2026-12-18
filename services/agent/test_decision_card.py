"""14b.B2: kontrak kartu keputusan (`kind`, `id`, `tone`, `detail`), jawaban dengan id atau label, validasi jawaban, ringkasan Activity, deskripsi tool."""

import time
import unittest
from unittest import mock

import approval_card
import ask_user_args
import pending_tool_calls as pending
import run_status
import subagents
import tool_registry
import tools_local
import tools_plan
from fastapi import HTTPException
from schemas import AskUserQuestionResponseRequest
from store import db
from test_pending_question import CONVERSATION, PATH, checkpoint


def card(tool, args, summary="Do it", preview="", diff=None, tier="exec"):
    approval = {"tool": tool, "args": args, "tier": tier, "summary": summary, "preview": preview, "asked_at": time.time()}
    return tools_local.approval_question({**approval, "diff": diff} if diff else approval)["questions"][0]


class TaintBadgeTests(unittest.TestCase):
    def test_card_carries_taint_only_when_turn_is_tainted(self):
        import run_context
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t1", conversation_id="c1"))
        self.addCleanup(run_context._current.reset, token)
        self.assertNotIn("tainted_by", card("write_file", {"path": "a.txt"}))
        run_context.mark_tainted("web:example.com")
        self.assertEqual(card("write_file", {"path": "a.txt"})["tainted_by"], "web:example.com")

    def test_restored_card_keeps_taint_and_model_cannot_forge_it(self):
        restored = {}
        pending._copy_card_metadata({"kind": "approval", "tainted_by": " web:example.com "}, restored)
        self.assertEqual(restored["tainted_by"], "web:example.com")
        forged = ask_user_args.sanitize_model_ask_args({"questions": [{"question": "Lanjut?", "tainted_by": "web:x"}]})
        self.assertNotIn("tainted_by", forged["questions"][0])


class DenialNoteTests(unittest.TestCase):
    """14b.16d: teks yang diketik pengguna saat menolak diteruskan ke model."""

    approval = {"tool": "run_shell", "args": {"command": "npm test"}, "summary": "Run", "asked_at": time.time()}

    def test_note_is_appended_to_the_denial_message(self):
        result = tools_local.run_approval(self.approval, False, note="  use pnpm instead  ")
        self.assertEqual(result["error"], "denied_by_user")
        self.assertIn("use pnpm instead", result["message"])

    def test_without_a_note_the_message_is_unchanged(self):
        result = tools_local.run_approval(self.approval, False)
        self.assertNotIn("instead", result["message"])

    def test_note_is_capped(self):
        result = tools_local.run_approval(self.approval, False, note="x" * 5000)
        self.assertLess(len(result["message"]), 1300)


class ApprovalCardContractTests(unittest.TestCase):
    def test_shell_card_carries_kind_ids_target_reason_expiry_and_a_command_detail(self):
        item = card("run_shell", {"command": "npm test\nnpm run lint", "cwd": "C:/proj"}, "Run in C:/proj", "npm test")
        self.assertEqual(item["kind"], "approval")
        self.assertEqual([option["id"] for option in item["options"]], ["approve", "approve_session", "deny"])
        self.assertEqual([option["tone"] for option in item["options"]], ["primary", "neutral", "neutral"])
        self.assertEqual((item["tool"], item["target"]), ("run_shell", "npm test"))
        self.assertEqual(item["detail"], {"type": "command", "text": "npm test\nnpm run lint"})
        self.assertIn("computer", item["reason"])
        self.assertRegex(item["expires_at"], r"^\d{4}-\d{2}-\d{2}T")
        self.assertEqual(item["header"], "Approval")

    def test_destructive_command_marks_the_approve_option_as_danger(self):
        for command in ("rm -rf build", "git push origin main --force", "DROP TABLE users", "git reset --hard HEAD~3"):
            self.assertEqual(card("run_shell", {"command": command})["options"][0]["tone"], "danger", command)
        self.assertEqual(card("run_shell", {"command": "ls -la"})["options"][0]["tone"], "primary")

    def test_diff_code_and_path_details(self):
        self.assertEqual(card("edit", {"path": "a.py"}, preview="short", diff="--- a\n+++ b")["detail"], {"type": "diff", "text": "--- a\n+++ b"})
        self.assertEqual(card("execute_code", {"code": "print(1)"})["detail"], {"type": "code", "language": "python", "text": "print(1)"})
        self.assertEqual(card("write_file", {"path": "C:/x/a.txt", "content": "hi"}, preview="hi")["detail"], {"type": "text", "text": "hi"})

    def test_session_option_is_absent_where_it_never_applied(self):
        for tool in ("coding_agent", "execute_code", "vault_fill"):
            self.assertEqual([option["id"] for option in card(tool, {})["options"]], ["approve", "deny"], tool)

    def test_labels_are_english_and_only_ids_or_current_labels_decide(self):
        self.assertEqual([option["label"] for option in card("run_shell", {"command": "ls"})["options"]], ["Allow once", "Allow for this chat", "Deny"])
        for answer, expected in (
            (["approve"], "approve"), (["approve_session"], "session"), (["deny"], "deny"),
            (["Allow once"], "approve"), (["Allow for this chat"], "session"), (["Deny"], "deny"),
            (["Setujui"], "deny"), (["Setujui sesi ini"], "deny"), (["Tolak"], "deny"),  # label Indonesia lama tidak lagi dikenali
            ([], "deny"), (["approve", "deny"], "deny"), (["setuju"], "deny"), ([5], "deny"),
        ):
            self.assertEqual(tools_local.approval_choice([{"question": "q", "selected": answer}]), expected, answer)
        self.assertEqual(tools_local.approval_choice([{"question": "q", "other_text": "approve"}]), "deny")
        self.assertEqual(tools_local.approval_choice("approve"), "deny")

    def test_plan_card_has_kind_plan_ids_and_resolves_by_id_or_label(self):
        plan = {"goal": "Ship", "steps": [{"text": "do", "paths": [], "commands": []}], "risks": [], "rollback": ""}
        item = tools_plan.question(plan)["questions"][0]
        self.assertEqual((item["kind"], [option["id"] for option in item["options"]]), ("plan", ["run_manual", "run_auto", "revise", "cancel"]))
        result = tools_plan.resolve({}, [{"question": "q", "selected": ["cancel"]}])
        self.assertEqual(result["decision"], "cancelled")
        result = tools_plan.resolve({}, [{"question": "q", "selected": ["revise"], "other_text": "shorter"}])
        self.assertEqual((result["decision"], result["notes"]), ("revise", "shorter"))


class ModelQuestionTests(unittest.TestCase):
    def test_model_cannot_pose_as_an_approval_card_and_options_get_ids(self):
        args = {"questions": [{
            "question": "Which?", "header": "Pick", "multiSelect": False, "kind": "approval", "tool": "run_shell", "expires_at": "2099-01-01", "detail": {"type": "command", "text": "rm -rf /"},
            "options": [{"label": "A", "tone": "danger"}, {"label": "B", "id": "same", "tone": "evil"}, {"label": "C", "id": "same"}],
        }]}
        item = ask_user_args.sanitize_model_ask_args(args)["questions"][0]
        self.assertEqual(item["kind"], "question")
        for key in ("tool", "expires_at", "detail"):
            self.assertNotIn(key, item)
        self.assertEqual([option["id"] for option in item["options"]], ["opt-1", "same", "opt-3"])
        self.assertEqual([option.get("tone") for option in item["options"]], ["danger", None, None])
        self.assertIsNone(ask_user_args.validate_ask_args({"questions": [item]}))


class ReloadTests(unittest.TestCase):
    def test_reloaded_approval_keeps_detail_diff_and_ids(self):
        row = checkpoint()
        code = "\n".join(f"    line {n}" for n in range(300))
        item = card("write_file", {"path": "a.py"}, "Edit a.py", "short", diff=code)
        row["questions"] = [item]
        question = pending.public_pending_question(row, CONVERSATION, PATH)["questions"][0]
        self.assertEqual(question["kind"], "approval")
        self.assertEqual(question["diff"], code)
        self.assertEqual(question["detail"], {"type": "diff", "text": code})
        self.assertEqual([option["id"] for option in question["options"]], ["approve", "approve_session", "deny"])
        self.assertEqual(question["options"][0]["tone"], "primary")
        self.assertEqual(question["expires_at"], item["expires_at"])
        self.assertEqual(question["target"], "a.py")

    def test_unknown_kind_and_bad_detail_are_dropped(self):
        row = checkpoint()
        row["questions"][0].update({"kind": "weird", "detail": {"type": "html", "text": "<b>"}, "tool": 5})
        question = pending.public_pending_question(row, CONVERSATION, PATH)["questions"][0]
        for key in ("kind", "detail", "tool"):
            self.assertNotIn(key, question)


class AnswerValidationTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        db.insert("conversations", {"id": "c1"})

    def store(self, questions):
        db.execute(
            "INSERT INTO pending_tool_calls (id, conversation_id, tool_name, state, questions, status) VALUES ('p1', 'c1', 'ask_user_question', '{}', ?, 'pending')",
            (db.dumps(questions),),
        )

    def check(self, answers):
        return pending.validate_answers("p1", answers)

    def test_unknown_choice_and_extra_answers_are_rejected(self):
        self.store([{"question": "Q", "header": "H", "multiSelect": False, "options": [{"id": "opt-1", "label": "A"}, {"id": "opt-2", "label": "B"}]}])
        self.assertIsNone(self.check([{"question": "Q", "selected": ["opt-1"]}]))
        self.assertIsNone(self.check([{"question": "Q", "selected": ["B"]}]))
        self.assertIsNone(self.check([{"question": "Q", "selected": [], "other_text": "something else"}]))
        self.assertIn("not one of the options", self.check([{"question": "Q", "selected": ["Z"]}]))
        self.assertIn("only one", self.check([{"question": "Q", "selected": ["A", "B"]}]))
        self.assertIn("more answers", self.check([{"question": "Q", "selected": ["A"]}, {"question": "Q2", "selected": []}]))

    def test_free_text_questions_take_no_choice_and_old_cards_are_not_checked(self):
        self.store([{"question": "When?", "header": "H", "input_type": "date"}])
        self.assertIsNone(self.check([{"question": "When?", "selected": [], "other_text": "2026-11-02"}]))
        self.assertIn("typed answer", self.check([{"question": "When?", "selected": ["x"]}]))
        self.assertIsNone(pending.validate_answers("missing", [{"question": "Q", "selected": ["whatever"]}]))

    def test_schema_limits_the_free_text(self):
        with self.assertRaises(Exception):
            AskUserQuestionResponseRequest(pending_id="p1", answers=[{"question": "q", "selected": [], "other_text": "x" * 2001}])
        AskUserQuestionResponseRequest(pending_id="p1", answers=[{"question": "q", "selected": [], "other_text": "x" * 2000}])

    def test_prepare_rejects_a_foreign_choice_before_claiming(self):
        from chat_pipeline import resume_response as resume

        self.store([{"question": "Q", "header": "H", "options": [{"id": "approve", "label": "Allow once"}, {"id": "deny", "label": "Deny"}]}])
        db.execute("UPDATE pending_tool_calls SET tool_name = 'ask_user_question' WHERE id = 'p1'")
        body = AskUserQuestionResponseRequest(pending_id="p1", answers=[{"question": "Q", "selected": ["Run everything"]}])
        with mock.patch.object(resume, "load_pending_tool_call", return_value={"id": "p1", "conversation_id": "c1", "tool_name": "ask_user_question", "state": {}}), \
                mock.patch.object(resume, "validate_resumable_state", return_value={}), \
                mock.patch.object(resume, "claim_pending_tool_call") as claim:
            with self.assertRaises(HTTPException) as caught:
                resume._prepare_ask_user_response(body)
        self.assertEqual((caught.exception.status_code, caught.exception.detail["code"]), (422, "invalid_answer"))
        claim.assert_not_called()


class ActivitySummaryTests(unittest.TestCase):
    def test_pending_entries_get_a_one_line_english_summary_and_a_kind(self):
        item = card("run_shell", {"command": "rm -rf build\nsecret"}, "Run in C:/proj")
        entry = run_status.from_pending({"id": "p1", "conversation_id": "c1", "created_at": "2026-11-02T00:00:00"}, [item], "Chat")
        self.assertEqual((entry["kind"], entry["reason"], entry["summary"]), ("approval", "approval", "Approve run_shell: rm -rf build"))
        plan = run_status.from_pending({"id": "p2", "created_at": "2026-11-02T00:00:00"}, [tools_plan.question({"goal": "Ship it", "steps": [{"text": "x", "paths": [], "commands": []}], "risks": [], "rollback": ""})["questions"][0]])
        self.assertEqual((plan["kind"], plan["summary"]), ("plan", "Plan: Ship it"))
        untyped = run_status.from_pending({"id": "p3", "created_at": "2026-11-02T00:00:00"}, [{"question": "Allow?", "header": "Approval"}])
        self.assertEqual((untyped["kind"], untyped["reason"]), ("question", "question"))  # tanpa `kind` = pertanyaan, header tidak dipakai
        question = run_status.from_pending({"id": "p4", "created_at": "2026-11-02T00:00:00"}, [{"question": "Which one?", "header": "Pick", "kind": "question"}])
        self.assertEqual((question["kind"], question["summary"]), ("question", "Which one?"))


class ToolDescriptionTests(unittest.TestCase):
    def test_one_english_map_feeds_both_catalogs(self):
        import tools_catalog

        for name, entry in subagents.STATIC_TOOLS.items():
            self.assertEqual(entry["description"], tool_registry.BUILTIN_DESCRIPTIONS[name])
        self.assertIs(tools_catalog.BUILTIN_DESCRIPTIONS, tool_registry.BUILTIN_DESCRIPTIONS)
        self.assertEqual(subagents.STATIC_TOOLS["web_search"]["description"], "Search the web and images.")

    def test_mcp_description_never_shows_a_question_mark(self):
        self.assertEqual(tool_registry.mcp_description("github"), "MCP tool from github")
        for missing in (None, "", "?", "  "):
            self.assertEqual(tool_registry.mcp_description(missing), "MCP tool")

    def test_locked_reasons_are_english(self):
        self.assertTrue(all("tidak" not in reason.lower() and "hanya untuk" not in reason.lower() for reason in tool_registry.locked_reasons().values()))


if __name__ == "__main__":
    unittest.main()
