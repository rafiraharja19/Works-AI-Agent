"""35.9 (C7, C8): dedup dan gabungan memori tidak boleh melintasi scope (Team/Bot)."""

from __future__ import annotations

import unittest
from unittest import mock

import agent_memory
import learning
import memory_curator as curator
from store import bot_teams, bots, chat_data, db

TEXT = "Rapat proyek setiap hari Jumat sore"
PARAPHRASE = "Rapat proyek diadakan setiap hari Jumat sore"


def _conv(team_id: str = "umum", bot_id: str | None = None) -> str:
    cid = chat_data.create_conversation()["id"]
    db.execute("UPDATE conversations SET team_id = ?, bot_id = ? WHERE id = ?", (team_id, bot_id, cid))
    return cid


class MemoryScopeCase(unittest.TestCase):
    def setUp(self) -> None:
        db.reset(":memory:")
        self.addCleanup(db.close)
        embed = mock.patch.object(agent_memory, "_embed_and_store")
        embed.start()
        self.addCleanup(embed.stop)
        self.scopes = {"chat": _conv()}
        for key in ("alpha", "beta"):
            team = bot_teams.create_team(f"tim-{key}", f"Tim {key}")
            bot = bots.create_bot(team_id=team["id"], name=f"Bot {key}", slug=f"bot-{key}")
            self.scopes[key] = _conv(team["id"], bot["id"])
            self.ids = {**getattr(self, "ids", {}), key: (team["id"], bot["id"])}

    def add(self, scope: str, text: str = TEXT, **kwargs) -> dict:
        return agent_memory.add(text, conversation_id=self.scopes[scope], **kwargs)

    def read(self, scope: str) -> list[str]:
        team_id, bot_id = self.ids.get(scope, (None, None))
        return [hit["id"] for hit in agent_memory.search("rapat proyek Jumat", semantic=False, team_id=team_id, bot_id=bot_id, enforce_scope=scope == "chat")]


class DedupTests(MemoryScopeCase):
    def test_the_same_sentence_is_stored_for_every_scope_that_cannot_see_it(self):
        for first, second, third in (("alpha", "chat", "beta"), ("alpha", "beta", "chat")):
            db.execute("DELETE FROM agent_memories")
            saved = {scope: self.add(scope, importance=2 if scope == first else 5) for scope in (first, second)}
            self.assertFalse(saved[second]["duplicate"])
            self.assertNotEqual(saved[first]["id"], saved[second]["id"])
            self.assertIn(saved[second]["id"], self.read(second))
            self.assertEqual(agent_memory.get(saved[first]["id"])["importance"], 2)
            self.assertIn(self.add(third)["id"], self.read(third))

    def test_saving_twice_in_one_scope_does_not_double(self):
        for scope in ("alpha", "chat", "beta"):
            first = self.add(scope, importance=2)
            again = self.add(scope, TEXT.upper(), importance=4)
            self.assertEqual((again["id"], again["duplicate"], again["importance"]), (first["id"], True, 4))

    def test_a_visible_global_memory_is_reused_without_touching_its_importance(self):
        shared = self.add("chat", importance=2)
        again = self.add("alpha", importance=5)
        self.assertEqual((again["id"], again["duplicate"], agent_memory.get(shared["id"])["importance"]), (shared["id"], True, 2))

    def test_old_rows_with_the_unscoped_hash_are_not_doubled(self):
        old = self.add("chat")
        db.execute("UPDATE agent_memories SET source_conversation_id = ? WHERE id = ?", (self.scopes["alpha"], old["id"]))
        self.assertEqual(db.scalar("SELECT content_hash FROM agent_memories"), agent_memory._hash(TEXT))
        self.assertEqual(self.add("alpha")["id"], old["id"])
        self.assertNotEqual(self.add("chat")["id"], old["id"])
        self.assertEqual(agent_memory.count(), 2)

    def test_a_row_left_by_a_deleted_conversation_does_not_block_a_new_save(self):
        for scope in ("alpha", "chat"):
            gone = self.add(scope)
            db.execute("UPDATE agent_memories SET source_conversation_id = 'gone-' || id WHERE id = ?", (gone["id"],))
            self.assertIn(self.add(scope)["id"], self.read(scope))

    def test_owner_edit_clashes_only_inside_one_scope(self):
        other = self.add("alpha")
        mine = self.add("chat", "Catatan lain tentang anggaran dapur")
        self.assertEqual(agent_memory.update(mine["id"], content=TEXT)["content"], TEXT)
        self.assertEqual(agent_memory.update(other["id"], content=TEXT, importance=5)["importance"], 5)
        third = self.add("chat", "Catatan ketiga tentang jadwal libur")
        with self.assertRaises(agent_memory.MemoryError_):
            agent_memory.update(third["id"], content=TEXT)


class LearningTests(MemoryScopeCase):
    def learn(self, scope: str, text: str = TEXT, source_kind: str | None = None):
        idea = learning.MemoryIdea(content=text, importance=5)
        with mock.patch.object(learning, "aggressive", return_value=True):
            return learning._auto_save_memory(idea, "test", self.scopes[scope], source_kind)

    def test_learning_neither_drops_nor_reinforces_across_scopes(self):
        for text in (TEXT, PARAPHRASE):
            db.execute("DELETE FROM agent_memories")
            theirs = self.add("alpha", importance=2)
            self.assertIsNotNone(self.learn("chat", text))
            row = agent_memory.get(theirs["id"])
            self.assertEqual((row["importance"], row["use_count"]), (2, 0))
            self.assertTrue(self.read("chat"))

    def test_a_pending_suggestion_from_another_scope_does_not_swallow_it(self):
        self.learn("alpha", source_kind="web")
        self.assertIsNotNone(self.learn("beta"))
        self.assertTrue(self.read("beta"))


class CuratorTests(MemoryScopeCase):
    def test_only_memories_of_one_scope_are_proposed(self):
        self.add("alpha", importance=4)
        self.add("chat", PARAPHRASE)
        self.add("beta", PARAPHRASE)
        self.assertEqual(curator.run(manual=True)["merges_proposed"], 0)

    def test_memory_without_a_source_counts_as_normal_chat(self):
        agent_memory.add(TEXT)
        self.add("chat", PARAPHRASE)
        self.assertEqual(curator.run(manual=True)["merges_proposed"], 1)

    def _stored_cross_scope_merge(self) -> tuple[int, str, str]:
        keep, drop = self.add("alpha")["id"], self.add("chat", PARAPHRASE)["id"]
        db.execute("INSERT INTO curator_merges (keep_id, drop_id, similarity, keep_text, drop_text) VALUES (?, ?, 0.8, ?, ?)", (keep, drop, TEXT, PARAPHRASE))
        return db.scalar("SELECT id FROM curator_merges"), keep, drop

    def test_a_stored_cross_scope_suggestion_is_dismissed_on_approval(self):
        merge_id, keep, drop = self._stored_cross_scope_merge()
        with self.assertRaises(curator.CuratorError) as raised:
            curator.approve_merge(merge_id)
        self.assertEqual(raised.exception.code, "cross_scope")
        self.assertIsNotNone(agent_memory.get(drop))
        self.assertEqual(db.scalar("SELECT status FROM curator_merges WHERE id = ?", (merge_id,)), "rejected")

    def test_a_stored_cross_scope_suggestion_is_dismissed_when_read(self):
        merge_id, _, _ = self._stored_cross_scope_merge()
        self.assertEqual(curator.overview()["pending_merges"], 0)
        self.assertEqual(curator.list_merges(), [])
        self.assertEqual(db.scalar("SELECT status FROM curator_merges WHERE id = ?", (merge_id,)), "rejected")


if __name__ == "__main__":
    unittest.main()
