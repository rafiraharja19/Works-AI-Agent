"""Phase 282-FE2: metadata aman, ownership/path/lease, dan resume sebelum klaim (offline)."""

import asyncio
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
import unittest
from unittest import mock

import httpx
from fastapi import HTTPException
import auth
import main
import pending_tool_calls as pending
from routers import chat_resume as route
from chat_pipeline import resume_response as resume
from schemas import AskUserQuestionResponseRequest
from test_resume_guard import valid_state


def checkpoint():
    return {"id": "p1", "conversation_id": "c1", "tool_name": "ask_user_question", "status": "pending",
            "lease_expires_at": None, "state": {**valid_state(), "tree_parent_id": "u1", "tree_expected_leaf_id": "a1"},
            "questions": [{"question": "Pilih jadwal?", "header": "Jadwal", "options": [{"label": "Pagi"}, {"label": "Malam"}]}]}


CONVERSATION = {"id": "c1", "user_id": "owner", "active_leaf_id": "a1"}
PATH = [{"id": "u1", "conversation_id": "c1", "role": "user"},
        {"id": "a1", "conversation_id": "c1", "role": "assistant"}]


class PendingQuestionMetadataTests(unittest.TestCase):
    def setUp(self):
        self.row = checkpoint()

    def public(self, *, conversation=None, path=None):
        return pending.public_pending_question(self.row, conversation or CONVERSATION, PATH if path is None else path)

    def test_public_whitelist_excludes_all_private_state(self):
        self.row.update({"attempt_id": "secret", "signature": "secret"})
        self.row["questions"][0].update({"signature": "secret", "state": "secret"})
        result = self.public()
        self.assertEqual(set(result), {"id", "conversation_id", "tool_name", "questions", "parent_message_id", "expected_leaf_id"})
        self.assertNotIn("secret", str(result))
        self.assertEqual(result["parent_message_id"], "u1")
        self.assertEqual(result["expected_leaf_id"], "a1")

    def test_bounds_text_options_and_preserves_assumption(self):
        q = self.row["questions"][0]
        q.update({"question": "q" * 5000, "header": "h" * 100,
                  "options": [{"label": "l" * 900, "description": "d" * 3000, "preview": "p" * 5000}] * 7 + [{"label": "Pakai asumsi"}]})
        q = self.public()["questions"][0]
        self.assertEqual((len(q["question"]), len(q["header"]), len(q["options"])), (4000, 12, 4))
        self.assertEqual((len(q["options"][0]["label"]), len(q["options"][0]["description"]), len(q["options"][0]["preview"])), (500, 2000, 4000))
        self.assertEqual(q["options"][-1]["label"], "Pakai asumsi")

    def test_free_input_whitelist(self):
        self.row["questions"] = [{"question": "Tanggal berapa?", "header": "Tanggal", "input_type": "date", "unknown": "x"}]
        self.assertEqual(self.public()["questions"][0]["input_type"], "date")

    def test_invalid_question_shapes_are_not_offered(self):
        for questions in (None, [], [{}], ["bad"], [{"question": "q", "header": "h"}],
                          [{"question": "Tanggal?", "header": "h", "input_type": "text", "multiSelect": True}],
                          [checkpoint()["questions"][0]] * 5):
            with self.subTest(questions=questions):
                self.row["questions"] = questions
                self.assertIsNone(self.public())

    def test_invalid_state_and_legacy_are_not_offered(self):
        for state in (None, {}, {**valid_state(), "tree_parent_id": "u1"}, valid_state()):
            self.row["state"] = state
            self.assertIsNone(self.public())

    def test_pending_wrong_tool_conversation_id_status_are_hidden(self):
        for changes in ({"tool_name": "other"}, {"conversation_id": "other"}, {"id": None}, {"status": "done"}, {"status": None}):
            self.row = {**checkpoint(), **changes}
            self.assertIsNone(self.public())

    def test_live_or_invalid_running_lease_is_not_offered(self):
        for lease in ((datetime.now(timezone.utc) + timedelta(hours=1)).isoformat(), "bad", None, "2000-01-01"):
            self.row.update({"status": "running", "lease_expires_at": lease})
            self.assertIsNone(self.public())

    def test_expired_running_lease_is_restorable(self):
        self.row.update({"status": "running", "lease_expires_at": "2000-01-01T00:00:00Z"})
        self.assertIsNotNone(self.public())

    def test_off_path_parent_or_foreign_or_assistant_is_hidden(self):
        for path in ([], [PATH[-1]], [{**PATH[0], "role": "assistant"}, PATH[-1]],
                     [{**PATH[0], "conversation_id": "foreign"}, PATH[-1]]):
            self.assertIsNone(self.public(path=path))

    def test_changed_leaf_and_inconsistent_path_are_hidden(self):
        self.assertIsNone(self.public(conversation={**CONVERSATION, "active_leaf_id": "other"}))
        self.assertIsNone(self.public(path=PATH + [{"id": "other"}]))

    def test_regenerate_parent_earlier_on_path_can_restore(self):
        path = [PATH[0], {"id": "u-later", "conversation_id": "c1", "role": "user"}, PATH[1]]
        self.assertIsNotNone(self.public(path=path))

    def test_repository_read_returns_internal_checkpoint_for_the_conversation(self):
        from store import db

        db.reset(":memory:")
        self.addCleanup(db.close)
        conversation = db.insert("conversations", {})["id"]
        other = db.insert("conversations", {})["id"]
        state = {**valid_state(), "tree_parent_id": "u1", "tree_expected_leaf_id": "a1"}
        db.insert("pending_tool_calls", {
            "id": "p1", "conversation_id": conversation, "tool_name": "ask_user_question",
            "state": state, "questions": self.row["questions"]})
        row = pending.load_conversation_pending_question("owner", conversation)
        self.assertEqual((row["id"], row["conversation_id"], row["status"]), ("p1", conversation, "pending"))
        self.assertEqual(row["questions"], self.row["questions"])
        self.assertNotIn("attempt_id", row)
        self.assertIsNone(pending.load_conversation_pending_question("owner", other))
        self.assertEqual(db.scalar("SELECT count(*) FROM pending_tool_calls"), 1)  # membaca tidak menulis/menghapus


class PendingQuestionEndpointTests(unittest.TestCase):
    def request(self, *, enabled=True, conversation=CONVERSATION, row=None, error=None, authenticate=True):
        async def run():
            overrides = {auth.get_current_user: lambda: {"user_id": "owner"}} if authenticate else {}
            with mock.patch.dict(main.app.dependency_overrides, overrides, clear=True), \
                 mock.patch.object(route, "tree_mode_enabled", return_value=enabled), \
                 mock.patch.object(route, "get_or_create_conversation", side_effect=error, return_value=conversation), \
                 mock.patch.object(route, "load_conversation_pending_question", return_value=row) as load, \
                 mock.patch.object(route, "get_active_path", return_value=PATH):
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://offline.local", trust_env=False) as client:
                    response = await client.get("/api/conversations/c1/pending-question")
                return response, load
        return asyncio.run(run())

    def test_bearer_auth_is_required(self):
        response, load = self.request(authenticate=False)
        self.assertEqual(response.status_code, 401)
        load.assert_not_called()

    def test_tree_disabled_before_lookup(self):
        response, load = self.request(enabled=False)
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (409, "tree_disabled"))
        load.assert_not_called()

    def test_ownership_checked_before_pending(self):
        response, load = self.request(error=HTTPException(status_code=404, detail="missing"))
        self.assertEqual(response.status_code, 404)
        load.assert_not_called()

    def test_storage_fail_closed_no_private_exception(self):
        response, _ = self.request(error=RuntimeError("private DB secret"))
        self.assertEqual(response.status_code, 503)
        self.assertNotIn("secret", response.text)

    def test_empty_and_safe_envelope(self):
        for row in (None, checkpoint()):
            response, load = self.request(row=row)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["conversation_id"], "c1")
            self.assertEqual(response.json()["pending_question"] is None, row is None)
            load.assert_called_once_with("owner", "c1")


class PendingQuestionResumeTests(unittest.TestCase):
    def prepare(self, *, conversation=CONVERSATION, path=PATH, tree=True, row=None):
        self.claim = mock.Mock(return_value={**checkpoint(), "attempt_id": "a"})
        with mock.patch.object(resume, "load_pending_tool_call", return_value=row or checkpoint()), \
             mock.patch.object(resume, "get_or_create_conversation", return_value=conversation), \
             mock.patch.object(resume, "get_active_path", return_value=path), \
             mock.patch.object(resume, "claim_pending_tool_call", self.claim), \
             mock.patch("tree_mode.enabled", return_value=tree):
            body = AskUserQuestionResponseRequest(pending_id="p1", answers=[{"question": "Jadwal?", "selected": ["Pagi"]}])
            return resume._prepare_ask_user_response(body, {"user_id": "owner"})

    def test_leaf_changed_before_resume_rejects_before_claim(self):
        with self.assertRaises(HTTPException) as error:
            self.prepare(conversation={**CONVERSATION, "active_leaf_id": "other"})
        self.assertEqual((error.exception.status_code, error.exception.detail["code"]), (409, "pending_branch_changed"))
        self.claim.assert_not_called()

    def test_parent_off_path_or_tree_disabled_cannot_claim(self):
        for kwargs in ({"path": [PATH[1]]}, {"tree": False}):
            with self.assertRaises(HTTPException):
                self.prepare(**kwargs)
            self.claim.assert_not_called()

    def test_matching_resume_claims_and_keeps_tree_state(self):
        result = self.prepare()
        self.assertEqual(result["state"]["tree_expected_leaf_id"], "a1")
        self.claim.assert_called_once_with(
            "owner", "p1", conversation_id="c1",
            expected_tree={"conversation_id": "c1", "tree_parent_id": "u1", "tree_expected_leaf_id": "a1"},
        )

    def test_legacy_resume_does_not_require_tree(self):
        row = checkpoint()
        row["state"] = valid_state()
        self.assertEqual(self.prepare(tree=False, row=row)["attempt_id"], "a")


class BindingClaimTests(unittest.TestCase):
    """Klaim memakai binding pohon pada SQLite sungguhan (lihat juga test_resume_guard.PendingClaimTests)."""

    def setUp(self):
        from store import db

        db.reset(":memory:")
        self.addCleanup(db.close)
        self.conversation = db.insert("conversations", {})["id"]
        self.user = db.insert("messages", {"conversation_id": self.conversation, "role": "user", "content": "q"})["id"]
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (self.user, self.conversation))
        state = {**valid_state(), "tree_parent_id": self.user, "tree_expected_leaf_id": self.user}
        self.pending_id = pending.save_pending_tool_call("owner", self.conversation, "ask_user_question", state)

    def test_claim_uses_tree_binding(self):
        expected = {"conversation_id": self.conversation, "tree_parent_id": self.user, "tree_expected_leaf_id": self.user}
        claimed = pending.claim_pending_tool_call("owner", self.pending_id, conversation_id=self.conversation, expected_tree=expected)
        self.assertTrue(claimed["attempt_id"])

    def test_branch_change_is_not_mutated_by_python(self):
        expected = {"conversation_id": self.conversation, "tree_parent_id": "lain", "tree_expected_leaf_id": self.user}
        with self.assertRaises(pending.PendingBranchChanged):
            pending.claim_pending_tool_call("owner", self.pending_id, conversation_id=self.conversation, expected_tree=expected)
        self.assertIsNotNone(pending.load_pending_tool_call("owner", self.pending_id))


if __name__ == "__main__":
    unittest.main()
