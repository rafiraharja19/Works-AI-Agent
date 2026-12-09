"""REST pendukung UI (Fase 8-API-1, bagian 2): pertanyaan tertunda, catatan penjelasan, keputusan aksi, umpan balik, pengingat."""

import unittest
from unittest import mock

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
        self.assertEqual((body[self.mid][0]["id"], body[self.mid][0]["title"], body[self.mid][0]["origin"]), ("n1", "Catatan", "auto"))

    def test_requires_ids_and_caps_their_number(self):
        self.assertEqual(self.client.get("/api/messages/explain-notes").status_code, 422)
        many = ",".join(f"m{i}" for i in range(500))
        self.assertEqual(self.client.get("/api/messages/explain-notes", params={"ids": many}).status_code, 200)


    def test_delete_removes_one_note_then_the_row(self):
        db.insert("message_explain_notes", {"message_id": self.mid, "notes": [{"id": "n1"}, {"id": "n2"}]})
        url = f"/api/messages/{self.mid}/explain-notes"
        self.assertEqual(self.client.delete(f"{url}/n1").json(), {"deleted": True})
        self.assertEqual(self.client.get("/api/messages/explain-notes", params={"ids": self.mid}).json()["notes"][self.mid][0]["id"], "n2")
        self.assertEqual(self.client.delete(f"{url}/n1").status_code, 404)
        self.assertEqual(self.client.delete(f"{url}/n2").json(), {"deleted": True})
        self.assertEqual(db.scalar("SELECT count(*) FROM message_explain_notes"), 0)
        self.assertEqual(self.client.delete(f"/api/messages/tidak-ada/explain-notes/n1").status_code, 404)


class ActionDecisionTests(ApiCase):
    def test_only_final_decisions_are_returned_keyed_by_op(self):
        for op_id, status, detail in (("a", "applied", "ok"), ("b", "rejected", None), ("c", "failed", "gagal"), ("d", "pending", None)):
            db.insert("action_decisions", {"message_id": self.mid, "op_id": op_id, "decision": "approve", "status": status, "detail": detail})
        body = self.client.get(f"/api/messages/{self.mid}/action-decisions").json()["decisions"]
        self.assertEqual(body, {"a": {"status": "applied", "detail": "ok"}, "b": {"status": "rejected"}, "c": {"status": "failed", "detail": "gagal"}})

    def test_unknown_message_gives_empty_map(self):
        self.assertEqual(self.client.get("/api/messages/tidak-ada/action-decisions").json(), {"decisions": {}})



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


class ExplainSelectionApiTests(ApiCase):
    """7.9b-1: Explain dari seleksi + Explain again (model dipalsukan; tanpa jaringan)."""

    TEXT = "Rumus kecepatan rata-rata dihitung dari total jarak dibagi total waktu tempuh."
    GOOD = '{"kind": "context", "title": "Judul %d", "body": "Penjelasan tambahan nomor %d yang cukup panjang untuk lolos validasi."}'

    def setUp(self):
        super().setUp()
        db.execute("UPDATE messages SET content = ? WHERE id = ?", (self.TEXT + "\n\nParagraf kedua.", self.mid))
        self.calls = []
        self.fail = False

        def fake(**kwargs):
            self.calls.append(kwargs["model"])
            if self.fail:
                raise RuntimeError("boom")
            n = len(self.calls)
            return mock.Mock(text=self.GOOD % (n, n))

        patcher = mock.patch("gemini_client.generate_once", fake)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.url = f"/api/messages/{self.mid}/explain-notes"

    def create(self, quote="total jarak dibagi"):
        return self.client.post(self.url, json={"quote": quote})

    def test_create_uses_active_model_and_old_note_stays_readable(self):
        db.insert("message_explain_notes", {"message_id": self.mid, "notes": [{"id": "n1", "kind": "reason", "title": "Lama", "body": "Isi lama"}]})
        db.execute("UPDATE conversations SET model_override = 'gemini-pilihan' WHERE id = ?", (self.cid,))
        response = self.create()
        self.assertEqual(response.status_code, 200)
        note = response.json()["note"]
        self.assertEqual((note["id"], note["origin"], note["current"], len(note["versions"]), note["quote"]), ("n2", "selection", 0, 1, "total jarak dibagi"))
        self.assertEqual(self.calls, ["gemini-pilihan"])
        listed = self.client.get("/api/messages/explain-notes", params={"ids": self.mid}).json()["notes"][self.mid]
        self.assertEqual([n["id"] for n in listed], ["n1", "n2"])
        self.assertEqual((listed[0]["origin"], listed[0]["current"], listed[0]["versions"][0]["body"]), ("auto", 0, "Isi lama"))

    def test_pin_patch_payload_again_and_errors(self):
        note = self.create().json()["note"]
        self.assertIs(note["pinned"], False)
        url = f"{self.url}/{note['id']}"
        done = self.client.patch(url, json={"pinned": True})
        self.assertEqual((done.status_code, done.json()["pinned"], done.json()["id"]), (200, True, note["id"]))
        listed = self.client.get("/api/messages/explain-notes", params={"ids": self.mid}).json()["notes"][self.mid]
        self.assertIs(listed[0]["pinned"], True)
        again = self.client.post(f"{url}/again").json()["note"]
        self.assertEqual((again["pinned"], len(again["versions"])), (True, 2))
        self.assertIs(self.client.patch(url, json={"pinned": False}).json()["pinned"], False)
        missing = self.client.patch(f"{self.url}/n99", json={"pinned": True})
        self.assertEqual((missing.status_code, missing.json()["detail"]["code"]), (404, "explain_note_not_found"))
        self.assertEqual(self.client.patch(f"/api/messages/tidak-ada/explain-notes/n1", json={"pinned": True}).status_code, 404)
        for bad in ({}, {"pinned": "ya"}, {"pinned": 1}, {"pinned": True, "x": 1}):
            self.assertEqual(self.client.patch(url, json=bad).status_code, 422)

    def test_old_note_without_pinned_reads_false(self):
        db.insert("message_explain_notes", {"message_id": self.mid, "notes": [{"id": "n1", "title": "Lama"}]})
        listed = self.client.get("/api/messages/explain-notes", params={"ids": self.mid}).json()["notes"][self.mid]
        self.assertIs(listed[0]["pinned"], False)

    def test_quote_must_exist_and_message_must_be_an_answer(self):
        self.assertEqual(self.create("tidak ada di sini").json()["detail"]["code"], "quote_not_in_message")
        self.assertEqual(self.create("ab").json()["detail"]["code"], "invalid_quote")
        self.assertEqual(self.client.post("/api/messages/tidak-ada/explain-notes", json={"quote": "abcdef"}).status_code, 404)  # incognito/side chat tidak punya baris pesan
        user = db.insert("messages", {"conversation_id": self.cid, "role": "user", "content": "pertanyaan saya"})["id"]
        self.assertEqual(self.client.post(f"/api/messages/{user}/explain-notes", json={"quote": "pertanyaan"}).status_code, 422)
        self.assertEqual(self.calls, [])

    def test_model_failure_is_502_and_changes_nothing(self):
        self.fail = True
        response = self.create()
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (502, "explain_model_failed"))
        self.assertEqual(db.scalar("SELECT count(*) FROM message_explain_notes"), 0)

    def test_total_limit_is_20(self):
        for _ in range(20):
            self.assertEqual(self.create().status_code, 200)
        response = self.create()
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (409, "explain_limit_reached"))
        self.assertEqual(len(self.calls), 20)

    def test_again_keeps_max_5_versions_and_drops_oldest(self):
        note_id = self.create().json()["note"]["id"]
        again = f"{self.url}/{note_id}/again"
        for _ in range(5):
            note = self.client.post(again).json()["note"]
        self.assertEqual((len(note["versions"]), note["current"]), (5, 4))
        self.assertEqual([v["title"] for v in note["versions"]], ["Judul 2", "Judul 3", "Judul 4", "Judul 5", "Judul 6"])
        self.assertEqual(note["title"], "Judul 6")
        self.assertEqual(self.client.post(f"{self.url}/n99/again").status_code, 404)
        self.fail = True
        self.assertEqual(self.client.post(again).status_code, 502)
        stored = self.client.get("/api/messages/explain-notes", params={"ids": self.mid}).json()["notes"][self.mid][0]
        self.assertEqual(len(stored["versions"]), 5)

    def test_again_on_old_note_without_versions(self):
        db.insert("message_explain_notes", {"message_id": self.mid, "notes": [{"id": "n1", "anchor_quote": "Rumus kecepatan", "kind": "reason", "title": "Lama", "body": "Isi lama"}]})
        note = self.client.post(f"{self.url}/n1/again").json()["note"]
        self.assertEqual(([v["title"] for v in note["versions"]], note["current"]), (["Lama", "Judul 1"], 1))


class ExplainBudgetTests(ExplainSelectionApiTests):
    """Anggaran token per tugas (Pengaturan) berlaku untuk Explain; diwarisi setUp (model palsu menghitung panggilan)."""

    def test_exhausted_budget_blocks_both_endpoints_without_calling_the_model(self):
        note_id = self.create().json()["note"]["id"]
        calls = len(self.calls)
        with mock.patch("store.app_settings.max_tokens_per_task", return_value=1):
            first = self.create()
            again = self.client.post(f"{self.url}/{note_id}/again")
        for response in (first, again):
            self.assertEqual((response.status_code, response.json()["detail"]["code"]), (429, "budget_exceeded"))
        self.assertEqual(len(self.calls), calls)
        stored = self.client.get("/api/messages/explain-notes", params={"ids": self.mid}).json()["notes"][self.mid]
        self.assertEqual((len(stored), len(stored[0]["versions"])), (1, 1))

    def test_enough_budget_runs(self):
        with mock.patch("store.app_settings.max_tokens_per_task", return_value=1_000_000):
            self.assertEqual(self.create().status_code, 200)
