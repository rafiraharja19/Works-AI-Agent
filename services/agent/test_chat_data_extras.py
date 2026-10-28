"""REST pendukung UI (Fase 8-API-1, bagian 2): pertanyaan tertunda, catatan penjelasan, keputusan aksi, umpan balik, pengingat."""

import unittest

from fastapi.testclient import TestClient

import main
from store import db


class ApiCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.client = TestClient(main.app)
        self.cid = db.insert("conversations", {})["id"]
        self.mid = db.insert("messages", {"conversation_id": self.cid, "role": "assistant", "content": "jawab"})["id"]


class PendingToolCallTests(ApiCase):
    def pending(self, status="pending"):
        return db.insert(
            "pending_tool_calls",
            {"conversation_id": self.cid, "tool_name": "ask_user_question", "state": '{"system":"rahasia"}', "questions": [{"q": "Warna?"}], "status": status},
        )["id"]

    def test_read_returns_questions_but_never_the_model_state(self):
        pid = self.pending()
        body = self.client.get(f"/api/conversations/{self.cid}/pending-tool-call").json()["pending"]
        self.assertEqual((body["id"], body["tool_name"], body["questions"]), (pid, "ask_user_question", [{"q": "Warna?"}]))
        self.assertNotIn("state", body)
        self.assertNotIn("rahasia", str(body))

    def test_read_without_pending_is_null_and_unknown_conversation_is_404(self):
        self.assertIsNone(self.client.get(f"/api/conversations/{self.cid}/pending-tool-call").json()["pending"])
        self.assertEqual(self.client.get("/api/conversations/tidak-ada/pending-tool-call").status_code, 404)

    def test_cancel_deletes_pending_row(self):
        pid = self.pending()
        self.assertEqual(self.client.delete(f"/api/pending-tool-calls/{pid}").json(), {"deleted": True})
        self.assertEqual(db.scalar("SELECT count(*) FROM pending_tool_calls"), 0)
        self.assertEqual(self.client.delete(f"/api/pending-tool-calls/{pid}").status_code, 404)

    def test_cancel_refuses_while_an_attempt_is_running(self):
        pid = self.pending("running")
        response = self.client.delete(f"/api/pending-tool-calls/{pid}")
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (409, "pending_running"))
        self.assertEqual(db.scalar("SELECT count(*) FROM pending_tool_calls"), 1)


class ExplainNotesTests(ApiCase):
    def test_returns_notes_only_for_messages_that_have_them(self):
        other = db.insert("messages", {"conversation_id": self.cid, "role": "assistant", "content": "x"})["id"]
        db.insert("message_explain_notes", {"message_id": self.mid, "notes": [{"id": "n1", "title": "Catatan"}]})
        body = self.client.get("/api/messages/explain-notes", params={"ids": f"{self.mid},{other},tidak-ada,"}).json()["notes"]
        self.assertEqual(list(body), [self.mid])
        self.assertEqual(body[self.mid], [{"id": "n1", "title": "Catatan"}])

    def test_requires_ids_and_caps_their_number(self):
        self.assertEqual(self.client.get("/api/messages/explain-notes").status_code, 422)
        many = ",".join(f"m{i}" for i in range(500))
        self.assertEqual(self.client.get("/api/messages/explain-notes", params={"ids": many}).status_code, 200)


class ActionDecisionTests(ApiCase):
    def test_only_final_decisions_are_returned_keyed_by_op(self):
        for op_id, status, detail in (("a", "applied", "ok"), ("b", "rejected", None), ("c", "failed", "gagal"), ("d", "pending", None)):
            db.insert("action_decisions", {"message_id": self.mid, "op_id": op_id, "decision": "approve", "status": status, "detail": detail})
        body = self.client.get(f"/api/messages/{self.mid}/action-decisions").json()["decisions"]
        self.assertEqual(body, {"a": {"status": "applied", "detail": "ok"}, "b": {"status": "rejected"}, "c": {"status": "failed", "detail": "gagal"}})

    def test_unknown_message_gives_empty_map(self):
        self.assertEqual(self.client.get("/api/messages/tidak-ada/action-decisions").json(), {"decisions": {}})


class FeedbackTests(ApiCase):
    def url(self, message_id=None):
        return f"/api/messages/{message_id or self.mid}/feedback"

    def test_put_creates_and_switching_value_keeps_comment(self):
        self.assertIsNone(self.client.get(self.url()).json()["feedback"])
        self.assertEqual(self.client.put(self.url(), json={"value": "dislike"}).json()["feedback"]["feedback"], "dislike")
        self.client.patch(self.url(), json={"comment": "  [alasan: salah_fakta] keliru  "})
        row = self.client.put(self.url(), json={"value": "like"}).json()["feedback"]
        self.assertEqual((row["feedback"], row["comment"]), ("like", "[alasan: salah_fakta] keliru"))
        self.assertEqual(db.scalar("SELECT count(*) FROM ai_response_feedback"), 1)

    def test_put_validates_value_and_message(self):
        self.assertEqual(self.client.put(self.url(), json={"value": "meh"}).status_code, 422)
        self.assertEqual(self.client.put(self.url("tidak-ada"), json={"value": "like"}).status_code, 404)

    def test_comment_needs_existing_feedback_and_empty_text_clears(self):
        self.assertEqual(self.client.patch(self.url(), json={"comment": "x"}).status_code, 404)
        self.client.put(self.url(), json={"value": "like"})
        self.client.patch(self.url(), json={"comment": "bagus"})
        self.assertIsNone(self.client.patch(self.url(), json={"comment": "   "}).json()["feedback"]["comment"])
        self.assertEqual(self.client.patch(self.url(), json={"comment": "x" * 4001}).status_code, 422)

    def test_delete_removes_and_is_idempotent(self):
        self.client.put(self.url(), json={"value": "like"})
        self.assertEqual(self.client.delete(self.url()).json(), {"deleted": True})
        self.assertEqual(self.client.delete(self.url()).json(), {"deleted": False})
        self.assertIsNone(self.client.get(self.url()).json()["feedback"])

    def test_feedback_is_removed_with_its_message(self):
        self.client.put(self.url(), json={"value": "like"})
        self.client.delete(f"/api/conversations/{self.cid}")
        self.assertEqual(db.scalar("SELECT count(*) FROM ai_response_feedback"), 0)


class ReminderTests(ApiCase):
    def make(self, **extra):
        return self.client.post("/api/reminders", json={"title": "Bayar listrik", **extra})

    def test_create_with_defaults_and_fields(self):
        response = self.make(due_at="2026-11-01T09:00:00+07:00", priority="high", tags=["rumah"], category="tagihan")
        self.assertEqual(response.status_code, 201)
        row = response.json()["reminder"]
        self.assertEqual((row["title"], row["priority"], row["recurrence"], row["tags"], row["is_completed"]), ("Bayar listrik", "high", "none", ["rumah"], False))

    def test_create_validates_title_due_date_and_unknown_fields(self):
        self.assertEqual(self.client.post("/api/reminders", json={"title": ""}).status_code, 422)
        self.assertEqual(self.make(due_at="besok").status_code, 422)
        self.assertEqual(self.make(user_id="x").status_code, 422)
        self.assertEqual(db.scalar("SELECT count(*) FROM personal_reminders"), 0)

    def test_list_filters_by_status_and_orders_by_due_date(self):
        late = self.make(title="b", due_at="2026-12-01T00:00:00Z").json()["reminder"]["id"]
        soon = self.make(title="a", due_at="2026-11-01T00:00:00Z").json()["reminder"]["id"]
        none = self.make(title="c").json()["reminder"]["id"]
        self.client.post(f"/api/reminders/{none}/complete", json={})
        ids = [r["id"] for r in self.client.get("/api/reminders").json()["reminders"]]
        self.assertEqual(ids, [soon, late, none])  # selesai paling akhir
        self.assertEqual([r["id"] for r in self.client.get("/api/reminders?status=pending").json()["reminders"]], [soon, late])
        self.assertEqual([r["id"] for r in self.client.get("/api/reminders?status=completed").json()["reminders"]], [none])
        self.assertEqual(self.client.get("/api/reminders?status=semua").status_code, 422)

    def test_patch_changes_and_clears_fields(self):
        rid = self.make(detail="rinci", due_at="2026-11-01T00:00:00Z").json()["reminder"]["id"]
        row = self.client.patch(f"/api/reminders/{rid}", json={"title": "Baru", "detail": None, "due_at": None, "priority": "low"}).json()["reminder"]
        self.assertEqual((row["title"], row["detail"], row["due_at"], row["priority"]), ("Baru", None, None, "low"))
        self.assertEqual(self.client.patch(f"/api/reminders/{rid}", json={"due_at": "bukan-tanggal"}).status_code, 422)
        self.assertEqual(self.client.patch("/api/reminders/tidak-ada", json={"title": "x"}).status_code, 404)

    def test_complete_sets_and_clears_timestamp(self):
        rid = self.make().json()["reminder"]["id"]
        done = self.client.post(f"/api/reminders/{rid}/complete", json={"is_completed": True}).json()["reminder"]
        self.assertTrue(done["is_completed"] and done["completed_at"])
        undone = self.client.post(f"/api/reminders/{rid}/complete", json={"is_completed": False}).json()["reminder"]
        self.assertFalse(undone["is_completed"])
        self.assertIsNone(undone.get("completed_at"))
        self.assertEqual(self.client.post("/api/reminders/tidak-ada/complete", json={}).status_code, 404)

    def test_complete_without_a_body_defaults_to_done(self):
        rid = self.make().json()["reminder"]["id"]
        res = self.client.post(f"/api/reminders/{rid}/complete")
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.json()["reminder"]["is_completed"])

    def test_delete_and_get(self):
        rid = self.make().json()["reminder"]["id"]
        self.assertEqual(self.client.get(f"/api/reminders/{rid}").json()["reminder"]["title"], "Bayar listrik")
        self.assertEqual(self.client.delete(f"/api/reminders/{rid}").json(), {"deleted": True})
        self.assertEqual(self.client.get(f"/api/reminders/{rid}").status_code, 404)
        self.assertEqual(self.client.delete(f"/api/reminders/{rid}").status_code, 404)

    def test_quick_create_endpoint_still_works(self):
        response = self.client.post("/api/reminders/quick-create", json={"title": "Cepat"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "applied")


if __name__ == "__main__":
    unittest.main()
