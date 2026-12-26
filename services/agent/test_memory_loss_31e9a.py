"""31e.9a: fakta baru tidak hilang (I2), fakta tidak terlupa karena umur (I3), gabungan memilih yang baru."""

import unittest
from datetime import timedelta
from types import SimpleNamespace

import agent_memory
import learning
import memory_extract
import memory_curator as curator
from store import db
from test_memory_curator import NOW, CuratorCase

# Pasangan fakta yang berubah: hari, tempat, angka, nama, negasi (ID dan EN). Semuanya mirip >= 0,6 menurut ukuran lama.
CHANGED = [
    ("Rapat tim mingguan pengguna diadakan setiap hari Senin pagi.", "Rapat tim mingguan pengguna diadakan setiap hari Kamis pagi."),
    ("The user works at the Gojek office in South Jakarta.", "The user works at the Tokopedia office in South Jakarta."),
    ("Pengguna bangun pagi jam 5 sebelum berangkat ke kantor.", "Pengguna bangun pagi jam 7 sebelum berangkat ke kantor."),
    ("The manager of the user's design team is Budi.", "The manager of the user's design team is Sari."),
    ("Pengguna suka minum kopi susu setiap pagi di kantor.", "Pengguna tidak suka minum kopi susu setiap pagi di kantor."),
    ("Budi melapor kepada Andi setiap akhir pekan.", "Andi melapor kepada Budi setiap akhir pekan."),
]
SAME = ("Pengguna bekerja sebagai akuntan di Bandung.", "pengguna bekerja sebagai akuntan di Bandung")


class ChangedFactTests(CuratorCase):
    def setUp(self):
        super().setUp()
        learning.set_mode("agresif")

    def save(self, text):
        return learning._auto_save_memory(learning.MemoryIdea(content=text, kind="fact", importance=3), "test", None)

    def test_a_changed_fact_is_saved_in_aggressive_mode(self):
        for old, new in CHANGED:
            with self.subTest(new=new):
                db.execute("DELETE FROM agent_memories")
                self.save(old)
                self.save(new)
                self.assertEqual(agent_memory.count(), 2)

    def test_the_same_sentence_is_not_doubled(self):
        self.save(SAME[0])
        self.save(SAME[1])
        self.save("The " + SAME[1] + "!")
        self.assertEqual(agent_memory.count(), 1)

    def test_signs_and_symbols_are_meaningful(self):
        for old, new in (("Suhu kamar -5", "Suhu kamar 5"), ("Pengguna menulis C++", "Pengguna menulis C#")):
            with self.subTest(new=new):
                db.execute("DELETE FROM agent_memories")
                self.save(old)
                self.save(new)
                self.assertEqual(agent_memory.count(), 2)

    def test_extraction_flush_keeps_changed_facts_and_skips_identical_ones(self):
        db.execute("INSERT INTO conversations (id, title) VALUES ('c1', 't')")
        old, new = CHANGED[0]
        agent_memory.add(old, "fact", conversation_id="c1")
        result = SimpleNamespace(parsed={"items": [{"content": new}, {"content": old.rstrip(".")}]}, text="")
        saved = memory_extract._extract_body("x", "c1", None, lambda **kw: result, skip_near_duplicates=True)
        self.assertEqual([m["content"] for m in saved], [new])


class AgeTests(CuratorCase):
    def test_only_episodes_are_archived_by_age(self):
        kept = [self.memory(f"Panggil pengguna dengan nama Raka {kind}", kind=kind, created=31) for kind in ("fact", "preference", "procedure")]
        episode = self.memory("Kemarin pengguna mengirim laporan", kind="episode", created=31)
        curator.run(now=NOW)
        self.assertEqual([self.state(m) for m in kept], ["stale"] * 3)
        self.assertEqual(self.state(episode), "archived")
        self.assertIn(kept[0], [hit["id"] for hit in agent_memory.search("nama panggil Raka", semantic=False)])


class RepairTests(CuratorCase):
    def archived(self):
        fact = self.memory("Panggil pengguna dengan nama Raka", state="archived")
        episode = self.memory("Kemarin pengguna mengirim laporan", kind="episode", state="archived")
        return fact, episode

    def test_archived_facts_come_back_once_and_the_repair_can_be_undone(self):
        fact, episode = self.archived()
        curator.should_run(NOW, idle_seconds=0, busy=True)
        self.assertEqual((self.state(fact), self.state(episode)), ("active", "archived"))
        run = curator.overview()["last_run"]
        curator.restore(run["id"])
        self.assertEqual(self.state(fact), "archived")
        curator.should_run(NOW + timedelta(days=1), idle_seconds=0, busy=True)
        self.assertEqual(self.state(fact), "archived")

    def test_the_weekly_run_waits_so_the_undo_stays_the_last_run(self):
        self.archived()
        self.assertFalse(curator.should_run(NOW, idle_seconds=99999, busy=False))

    def test_memories_the_owner_deleted_stay_deleted_and_an_empty_repair_adds_no_run(self):
        fact, _ = self.archived()
        agent_memory.delete(fact)
        curator.should_run(NOW, idle_seconds=0, busy=True)
        self.assertIsNone(agent_memory.get(fact))
        self.assertIsNone(curator.overview()["last_run"])


class MergeTests(CuratorCase):
    def test_a_merge_suggestion_keeps_the_newer_text(self):
        old = self.memory("Pengguna lebih suka laporan singkat setiap Jumat sore", used=2, created=9, importance=4)
        new = self.memory("Pengguna lebih suka laporan singkat setiap Senin sore", used=2, created=2)
        curator.run(now=NOW)
        merge = curator.list_merges()[0]
        self.assertEqual((merge["keep_id"], merge["drop_id"]), (new, old))


if __name__ == "__main__":
    unittest.main()
