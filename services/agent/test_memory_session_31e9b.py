"""31e.9b bagian B: belajar per sesi (rencana §4.10): antrean tahan tutup aplikasi, asal dan tanda isi luar per giliran."""

import unittest
from types import SimpleNamespace
from unittest import mock

from fastapi.testclient import TestClient

import agent_memory
import compaction
import learning
import learning_turn
import main
from store import app_settings, db
from test_memory_replacement_31e9b import Case, PAIRS

# Dua alat aman = pemicu "success" tanpa membuat giliran tidak bersih.
SAFE = [("memory_search", True), ("memory_search", True)]
WEB = [("web_search", True), ("web_search", True)]
MRT_OLD, MRT, MRT_SAID = PAIRS[1]
WAKE_OLD, WAKE, WAKE_SAID = PAIRS[2]


def answering(*per_call):
    """Model palsu: satu daftar ide per panggilan, perintahnya disimpan."""
    prompts = []

    def generate(**kwargs):
        prompts.append(kwargs["messages"][0]["parts"][0]["text"])
        ideas = per_call[len(prompts) - 1] if len(prompts) <= len(per_call) else []
        return SimpleNamespace(parsed={"memories": [{"content": c, "operation": "add", "target": None} for c in ideas], "skill": None})

    generate.prompts = prompts
    return generate


class SessionCase(Case):
    def setUp(self):
        super().setUp()
        self.cid = db.insert("conversations", {})["id"]
        self.other = db.insert("conversations", {})["id"]

    def turn(self, message, trace=SAFE, cid=None, **kwargs):
        learning_turn.run(message, "oke", list(trace), [], cid or self.cid, **kwargs)

    def flush(self, model, **kwargs):
        with mock.patch.object(learning, "_default_generate", model):
            learning_turn.flush(**({"idle_seconds": 0} | kwargs))

    def saved(self):
        return {r["content"]: r["origin"] for r in db.rows("SELECT content, origin FROM agent_memories")}


class SessionTimingTests(SessionCase):
    def test_a_turn_is_queued_without_a_model_call_and_reviewed_once_after_the_chat_is_idle(self):
        model = answering([MRT])
        with mock.patch.object(learning, "_default_generate", model):
            self.turn(MRT_SAID)
            self.turn(WAKE_SAID)
            learning_turn.flush()
        self.assertEqual(model.prompts, [])  # belum 10 menit
        self.assertEqual(len(learning_turn.queued()), 2)
        with mock.patch("learning_turn.time.time", return_value=learning_turn.time.time() + learning_turn.IDLE_SECONDS + 1):
            self.flush(model, idle_seconds=learning_turn.IDLE_SECONDS)
        self.assertEqual(len(model.prompts), 1)
        self.assertIn(MRT_SAID, model.prompts[0])
        self.assertIn(WAKE_SAID, model.prompts[0])
        self.assertEqual(self.saved(), {MRT: "owner_said"})
        self.assertEqual(learning_turn.queued(), [])

    def test_material_survives_a_close_during_the_model_call_and_is_not_learned_twice(self):
        self.turn(MRT_SAID)
        with self.assertRaises(SystemExit):
            self.flush(mock.Mock(side_effect=SystemExit))  # proses mati di tengah panggilan
        self.assertEqual(len(learning_turn.queued()), 1)
        model = answering([MRT], [MRT])
        self.flush(model)
        self.flush(model)
        self.assertEqual(len(model.prompts), 1)
        self.assertEqual(list(self.saved()), [MRT])

    def test_opening_another_chat_reviews_only_the_chats_left_behind(self):
        self.turn(MRT_SAID)
        self.turn(WAKE_SAID, cid=self.other)
        model = answering()
        self.flush(model, except_conversation=self.other, idle_seconds=None)
        self.assertEqual(len(model.prompts), 1)
        self.assertIn(MRT_SAID, model.prompts[0])
        self.assertEqual([e["c"] for e in learning_turn.queued()], [self.other])
        with mock.patch.object(learning_turn, "flush_soon") as soon:
            TestClient(main.app).get(f"/api/conversations/{self.cid}/active-path")
        soon.assert_called_once_with(except_conversation=self.cid)

    def test_compaction_reviews_that_chat_first(self):
        with mock.patch.object(learning_turn, "flush_soon") as soon:
            compaction.compact_conversation({"id": self.cid}, None, fetch_fn=lambda *a: [], save_fn=mock.Mock(), set_compact_fn=mock.Mock(), generate_fn=lambda _: None)
        soon.assert_called_once_with(conversation_id=self.cid)

    def test_flush_soon_starts_a_thread_only_when_something_is_due(self):
        self.assertIsNone(learning_turn.flush_soon(except_conversation=self.other))
        self.turn(MRT_SAID)
        self.assertIsNone(learning_turn.flush_soon(except_conversation=self.cid))
        model = answering([MRT])
        with mock.patch.object(learning, "_default_generate", model):
            thread = learning_turn.flush_soon(except_conversation=self.other)
            thread.join(10)
        self.assertEqual(len(model.prompts), 1)


class CallCountTests(SessionCase):
    """Dulu satu panggilan per giliran yang layak (1, 5, 20)."""

    def calls(self, turns, mixed=False):
        for n in range(turns):
            self.turn(f"pesan {n}", WEB if mixed and n % 2 else SAFE)
        model = answering()
        self.flush(model)
        return len(model.prompts)

    def test_calls_for_a_session_of_1_5_and_20_turns(self):
        self.assertEqual([self.calls(n) for n in (1, 5, 20)], [1, 1, 3])

    def test_calls_when_every_other_turn_reads_the_web(self):
        self.assertEqual([self.calls(n, mixed=True) for n in (1, 5, 20)], [1, 2, 4])


class PerTurnOriginTests(SessionCase):
    def test_a_web_turn_is_reviewed_apart_and_cannot_pass_or_taint_the_clean_turn(self):
        self.turn(MRT_SAID)
        self.turn(WAKE_SAID, WEB)
        model = answering([MRT], [WAKE])
        self.flush(model)
        self.assertEqual(len(model.prompts), 2)
        self.assertNotIn(WAKE_SAID, model.prompts[0])
        self.assertNotIn(MRT_SAID, model.prompts[1])
        self.assertEqual(self.saved(), {MRT: "owner_said"})  # fakta dari giliran web tidak tersimpan
        pending = [p for p in learning.list_proposals("pending") if p["kind"] == "memory"]
        self.assertEqual([(p["payload"]["content"], p["payload"]["reason"]) for p in pending], [(WAKE, learning.UNTRUSTED_REASON)])

    def test_the_outside_mark_of_one_turn_stays_on_that_turn(self):
        self.turn(MRT_SAID)
        self.turn("tolong cek lagi", external=True)
        model = answering([MRT], [WAKE])
        self.flush(model)
        self.assertEqual(self.saved(), {MRT: "owner_said", WAKE: "outside"})

    def test_owner_said_needs_one_clean_turn_that_says_it(self):
        self.turn("sekarang aku berangkat kerja")
        self.turn("tadi ada yang naik MRT")
        self.turn(WAKE_SAID, [("run_shell", True), ("run_shell", True)])  # tool lokal: bukan giliran bersih
        self.flush(answering([MRT, WAKE]))
        self.assertEqual(self.saved(), {MRT: None, WAKE: None})


class QueueGuardTests(SessionCase):
    def test_incognito_and_private_turns_are_not_queued(self):
        thread = learning_turn.schedule(MRT_SAID, "oke", SAFE, [], self.cid, owner_turn=True, incognito=True, save_failed=False, side_chat=False)
        self.assertIsNone(thread)
        with mock.patch("browser_control.is_private", return_value=True):
            self.turn(MRT_SAID)
        self.assertEqual(learning_turn.queued(), [])

    def test_side_chat_turns_are_queued_as_their_own_session(self):
        learning_turn.schedule(MRT_SAID, "oke", SAFE, [], self.cid, owner_turn=True, incognito=False, save_failed=False, side_chat=True).join(10)
        self.turn(WAKE_SAID)
        model = answering()
        self.flush(model)
        self.assertEqual(len(model.prompts), 2)

    def test_emergency_stop_keeps_the_queue_and_learning_off_drops_it(self):
        self.turn(MRT_SAID)
        model = answering([MRT])
        with mock.patch.object(app_settings, "automation_paused", return_value=True):
            self.flush(model)
        self.assertEqual(len(learning_turn.queued()), 1)
        learning.set_mode("off")
        self.flush(model)
        self.assertEqual((model.prompts, learning_turn.queued()), ([], []))

    def test_a_deleted_message_a_deleted_chat_or_a_moved_chat_is_not_learned(self):
        message = db.insert("messages", {"conversation_id": self.cid, "role": "assistant", "content": "oke"})["id"]
        self.turn(MRT_SAID, message_id=message)
        db.execute("DELETE FROM messages WHERE id = ?", (message,))
        self.turn(WAKE_SAID, cid=self.other)
        db.execute("DELETE FROM conversations WHERE id = ?", (self.other,))
        moved = db.insert("conversations", {})["id"]
        self.turn(WAKE_SAID, cid=moved)
        db.execute("UPDATE conversations SET team_id = 'lain' WHERE id = ?", (moved,))
        model = answering([MRT])
        self.flush(model)
        self.assertEqual((model.prompts, learning_turn.queued()), ([], []))

    def test_learned_items_appear_on_the_last_message_of_the_session(self):
        answer = db.insert("messages", {"conversation_id": self.cid, "role": "assistant", "content": "oke"})["id"]
        self.turn(MRT_SAID, message_id=answer)
        self.flush(answering([MRT]))
        self.assertEqual([item["summary"] for item in learning.learned_for_messages([answer])[answer]], [MRT])


if __name__ == "__main__":
    unittest.main()
