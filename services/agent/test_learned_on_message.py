"""14b.B4f: hasil belajar otomatis tertaut ke pesan asisten dan muncul di active-path."""

import unittest
from unittest import mock

from fastapi.testclient import TestClient

import agent_memory
import learning
import learning_turn
import main
from store import db


class LearnedFixture(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.cid = db.insert("conversations", {})["id"]
        user = db.insert("messages", {"conversation_id": self.cid, "role": "user", "content": "namaku Budi"})["id"]
        self.answer = db.insert("messages", {"conversation_id": self.cid, "role": "assistant", "content": "Halo Budi", "parent_id": user})["id"]
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (self.answer, self.cid))

    def fake_review(self, *args, **kwargs):
        db.execute("INSERT INTO learning_proposals (kind, trigger_kind, payload, conversation_id, status, result) VALUES ('memory', 'turn', ?, ?, 'approved', ?)",
                   ('{"content": "Nama pengguna Budi"}', self.cid, '{"memory_id": "mem-1", "auto": true}'))
        db.execute("INSERT INTO learning_proposals (kind, trigger_kind, payload, conversation_id) VALUES ('skill', 'turn', ?, ?)", ('{"name": "buat-laporan"}', self.cid))

class LearnedOnMessageTests(LearnedFixture):
    def test_run_links_new_proposals_and_extraction_rows_to_the_message(self):
        db.execute("INSERT INTO learning_proposals (kind, trigger_kind, payload, conversation_id) VALUES ('memory', 'old', '{\"content\": \"lama\"}', ?)", (self.cid,))
        with mock.patch("learning.enabled", return_value=True), mock.patch("learning.review_turns", side_effect=self.fake_review), \
                mock.patch("learning.detect_trigger", return_value="correction"), mock.patch("memory_extract.enabled", return_value=True), \
                mock.patch("memory_extract.extract_and_store", return_value=[{"id": "mem-2", "content": "Suka kopi", "duplicate": False}, {"id": "mem-3", "content": "dup", "duplicate": True}]):
            learning_turn.run("namaku Budi", "Halo Budi", [], [], self.cid, message_id=self.answer)
            learning_turn.flush(idle_seconds=0)  # 31e.9b: tinjauan datang belakangan, per sesi
        path = TestClient(main.app).get(f"/api/conversations/{self.cid}/active-path").json()["messages"]
        learned = path[-1]["learned"]
        self.assertEqual([(item["kind"], item["summary"]) for item in learned], [("memory", "Suka kopi"), ("memory", "Nama pengguna Budi"), ("skill", "buat-laporan")])
        self.assertEqual(learned[1]["memory_id"], "mem-1")
        self.assertEqual(learned[0]["status"], "approved")
        self.assertEqual(path[0]["role"], "user")
        self.assertNotIn("learned", path[0])
        self.assertEqual(db.scalar("SELECT count(*) FROM learning_proposals WHERE message_id IS NULL"), 1)  # usulan lama tidak ikut tertaut

    def test_without_message_id_nothing_is_linked(self):
        with mock.patch("learning.enabled", return_value=True), mock.patch("learning.review_turns", side_effect=self.fake_review), \
                mock.patch("learning.detect_trigger", return_value="correction"), mock.patch("memory_extract.enabled", return_value=False):
            learning_turn.run("x", "y", [], [], self.cid)
            learning_turn.flush(idle_seconds=0)
        self.assertEqual(db.scalar("SELECT count(*) FROM learning_proposals"), 2)
        self.assertEqual(db.scalar("SELECT count(*) FROM learning_proposals WHERE message_id IS NOT NULL"), 0)


class ConversationRowLearnedTests(LearnedFixture):
    """31e.11b4: hasil belajar sesi ikut baris percakapan yang dipoll, sehingga barisnya muncul tanpa muat ulang."""

    def read(self, cid):
        return TestClient(main.app).get(f"/api/conversations/{cid}").json()["conversation"]["learned"]

    def test_only_this_conversation_gets_its_learned_rows(self):
        other = db.insert("conversations", {})["id"]
        self.assertEqual(self.read(self.cid), {})
        self.fake_review()
        learning_turn._link_to_message(self.answer, self.cid, 0, [])
        self.assertEqual([item["kind"] for item in self.read(self.cid)[self.answer]], ["memory", "skill"])
        self.assertEqual(self.read(other), {})

    def test_a_memory_that_replaced_an_older_one_carries_the_old_text(self):
        embed = mock.patch.object(agent_memory, "_embed_and_store")
        embed.start()
        self.addCleanup(embed.stop)
        old = agent_memory.add("User uses npm for every project", "preference", source="extraction", conversation_id=self.cid)
        idea = learning.MemoryIdea(content="User now uses pnpm, not npm", kind="preference", operation="update", target="m1")
        said = ("I now use pnpm, not npm, for every project",)
        learning._auto_save_memory(idea, "correction", self.cid, labels={"m1": old["id"]}, said=said)
        learning_turn._link_to_message(self.answer, self.cid, 0, [])
        item = self.read(self.cid)[self.answer][0]
        self.assertEqual((item["status"], item["summary"], item["replaced"]), ("approved", "User now uses pnpm, not npm", "User uses npm for every project"))


class LearningUpdateFrameTests(LearnedFixture):
    """N14b-4: frame `learning_update` di ekor stream membawa `learned` yang sama dengan active-path."""

    def run_frame(self, runner, seconds=2.0):
        import asyncio

        thread = learning_turn.schedule("namaku Budi", "Halo Budi", [], [], self.cid, owner_turn=True, incognito=False, save_failed=False, side_chat=False, runner=runner, message_id=self.answer)
        return asyncio.run(learning_turn.update_frame(thread, self.answer, seconds))

    def test_frame_carries_what_was_learned(self):
        def runner(*args, **kwargs):
            self.fake_review()
            learning_turn._link_to_message(self.answer, self.cid, 0, [])

        frame = self.run_frame(runner)
        self.assertEqual((frame["type"], frame["message_id"]), ("learning_update", self.answer))
        self.assertEqual([(item["kind"], item["summary"]) for item in frame["items"]], [("memory", "Nama pengguna Budi"), ("skill", "buat-laporan")])
        self.assertEqual(frame["items"][0]["memory_id"], "mem-1")

    def test_finished_without_results_sends_no_frame(self):
        self.assertIsNone(self.run_frame(lambda *args, **kwargs: None))

    def test_slow_learning_sends_no_frame_and_the_client_falls_back_to_active_path(self):
        import threading

        release = threading.Event()
        self.addCleanup(release.set)
        self.assertIsNone(self.run_frame(lambda *args, **kwargs: release.wait(5), seconds=0.05))

    def test_no_thread_or_message_means_no_frame(self):
        import asyncio

        self.assertIsNone(asyncio.run(learning_turn.update_frame(None, self.answer)))
        thread = learning_turn.schedule("x", "y", [], [], self.cid, owner_turn=True, incognito=False, save_failed=False, side_chat=False, runner=lambda *a, **k: None)
        self.assertIsNone(asyncio.run(learning_turn.update_frame(thread, None)))

    def test_stream_ends_with_the_frame_for_an_eligible_turn(self):
        import json
        import test_stream_offload as offload

        def agentic(**kwargs):
            yield "Halo Budi."

        def learn(message, answer, trace, history, conversation_id, message_id=None):
            self.cid = conversation_id  # percakapan dibuat oleh stream, bukan setUp
            self.fake_review()
            learning_turn._link_to_message(message_id, conversation_id, 0, [])

        client = TestClient(main.app)
        with offload._stream_patches({"generate_agentic_stream": agentic}), mock.patch.object(learning_turn, "run", learn):
            text = client.post("/api/chat/stream", data=offload._CHAT_BODY).text
        frames = [json.loads(line[5:]) for line in text.splitlines() if line.startswith("data:") and "learning_update" in line]
        self.assertEqual(len(frames), 1)
        self.assertEqual([item["kind"] for item in frames[0]["items"]], ["memory", "skill"])


if __name__ == "__main__":
    unittest.main()
