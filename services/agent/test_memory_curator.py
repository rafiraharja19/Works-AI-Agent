"""Curator memori (15.4-c): tandai basi 14 hari, arsip 30 hari, snapshot + pulihkan, dan usulan gabung duplikat dengan persetujuan."""

import json
import unittest
from datetime import datetime, timedelta, timezone
from unittest import mock

from fastapi.testclient import TestClient

import activity
import agent_memory
import main
import memory_curator as curator
from store import audit, db

NOW = datetime(2026, 10, 25, 12, 0, tzinfo=timezone.utc)


class FrozenDatetime(datetime):
    """Jam curator untuk jalur API: `POST /api/curator/run` tidak menerima `now`, jadi dibekukan di NOW."""

    @classmethod
    def now(cls, tz=None):
        return NOW


def iso(days_ago: float) -> str:
    return (NOW - timedelta(days=days_ago)).strftime("%Y-%m-%dT%H:%M:%S.000000+00:00")


class CuratorCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        embed = mock.patch.object(agent_memory, "_embed_and_store")
        embed.start()
        self.addCleanup(embed.stop)

    def memory(self, text, *, used=None, created=40, source="agent", importance=3, kind="fact", state=None):
        row = agent_memory.add(text, kind, importance=importance, source=source)
        db.execute(
            "UPDATE agent_memories SET created_at = ?, last_used_at = ?, state = COALESCE(?, state) WHERE id = ?",
            (iso(created), iso(used) if used is not None else None, state, row["id"]),
        )
        return row["id"]

    def state(self, memory_id):
        return db.row("SELECT state FROM agent_memories WHERE id = ?", (memory_id,))["state"]


class PlanTests(CuratorCase):
    def test_idle_memories_become_stale_at_14_days_and_archived_at_30(self):  # C1-06
        fresh = self.memory("Dibuat kemarin dan baru dipakai", used=1, created=60)
        thirteen = self.memory("Terakhir dipakai tiga belas hari lalu", used=13, created=60)
        stale = self.memory("Terakhir dipakai empat belas hari lalu", used=14, created=60)
        old = self.memory("Terakhir dipakai tiga puluh hari lalu", used=30, created=60, kind="episode")
        never_used_old = self.memory("Tidak pernah dipakai sejak dibuat", used=None, created=45, kind="episode")
        never_used_new = self.memory("Baru dibuat dan belum dipakai", used=None, created=3)
        report = curator.run(now=NOW)
        self.assertEqual([self.state(m) for m in (fresh, thirteen, stale, old, never_used_old, never_used_new)], ["active", "active", "stale", "archived", "archived", "active"])
        self.assertEqual((report["stale"], report["archived"]), (1, 2))

    def test_user_memories_and_top_importance_are_never_touched(self):  # C1-06
        mine = self.memory("Saya tinggal di Bandung", source="user", used=None, created=100)
        pinned = self.memory("Aturan penting yang harus selalu diingat", importance=5, used=None, created=100)
        curator.run(now=NOW)
        self.assertEqual((self.state(mine), self.state(pinned)), ("active", "active"))

    def test_a_second_run_changes_nothing(self):  # C1-06
        self.memory("Memori lama yang basi", used=20, created=60)
        curator.run(now=NOW)
        again = curator.run(now=NOW)
        self.assertEqual((again["stale"], again["archived"]), (0, 0))

    def test_stale_memories_come_back_when_they_are_used(self):  # C1-06
        memory = self.memory("Jadwal rapat mingguan hari Selasa", used=20, created=60)
        curator.run(now=NOW)
        self.assertEqual(self.state(memory), "stale")
        hits = agent_memory.search("jadwal rapat mingguan", semantic=False)
        self.assertEqual([h["id"] for h in hits], [memory])
        self.assertEqual(self.state(memory), "active")

    def test_archived_memories_are_not_searched_or_injected_and_nothing_is_deleted(self):  # C1-06
        memory = self.memory("Nomor referensi proyek lama adalah 4711", used=40, created=60, kind="episode")
        curator.run(now=NOW)
        self.assertEqual(self.state(memory), "archived")
        self.assertEqual(agent_memory.search("nomor referensi proyek", semantic=False), [])
        self.assertEqual(agent_memory.recall_block("nomor referensi proyek lama 4711"), "")
        self.assertEqual(agent_memory.get(memory)["content"], "Nomor referensi proyek lama adalah 4711")

    def test_a_memory_can_be_restored_by_hand(self):  # C1-06
        memory = self.memory("Preferensi warna biru tua", used=40, created=60, kind="episode")
        curator.run(now=NOW)
        updated = agent_memory.update(memory, state="active")
        self.assertEqual(updated["state"], "active")
        self.assertEqual(len(agent_memory.search("preferensi warna biru", semantic=False)), 1)
        with self.assertRaises(agent_memory.MemoryError_):
            agent_memory.update(memory, state="archived")


class SnapshotTests(CuratorCase):
    def test_a_run_can_be_undone(self):  # C1-06
        a = self.memory("Memori yang akan diarsipkan nanti", used=40, created=60)
        b = self.memory("Memori yang akan ditandai basi", used=15, created=60)
        c = self.memory("Memori yang tidak berubah sama sekali", used=2, created=60)
        report = curator.run(now=NOW)
        curator.restore(report["run_id"])
        self.assertEqual([self.state(m) for m in (a, b, c)], ["active", "active", "active"])
        self.assertIsNotNone(db.row("SELECT restored_at FROM curator_runs WHERE id = ?", (report["run_id"],))["restored_at"])
        with self.assertRaises(curator.CuratorError):
            curator.restore(report["run_id"])  # sekali saja
        with self.assertRaises(curator.CuratorError):
            curator.restore(9999)

    def test_restore_leaves_memories_deleted_in_the_meantime_alone(self):  # C1-06
        a = self.memory("Memori yang dihapus pengguna sesudahnya", used=40, created=60)
        report = curator.run(now=NOW)
        agent_memory.delete(a)
        curator.restore(report["run_id"])  # tidak melempar
        self.assertIsNone(agent_memory.get(a))

    def test_runs_are_listed_newest_first(self):  # C1-06
        self.memory("Satu", used=40, created=60)
        first = curator.run(now=NOW)
        second = curator.run(now=NOW + timedelta(days=1))
        self.assertEqual([r["id"] for r in curator.recent_runs()], [second["run_id"], first["run_id"]])


class MergeTests(CuratorCase):
    def pair(self):
        a = self.memory("Pengguna lebih suka laporan singkat setiap hari Jumat sore", used=1, created=5, importance=3)
        b = self.memory("Pengguna lebih suka laporan singkat setiap Jumat sore", used=2, created=2, importance=4)
        return a, b

    def test_near_duplicates_of_the_same_kind_are_proposed_never_merged_on_their_own(self):  # C1-06
        a, b = self.pair()
        report = curator.run(now=NOW)
        self.assertEqual(report["merges_proposed"], 1)
        merge = curator.list_merges()[0]
        self.assertEqual((merge["keep_id"], merge["drop_id"]), (b, a))  # penting lebih tinggi dipertahankan
        self.assertEqual((agent_memory.get(a) is not None, agent_memory.get(b) is not None), (True, True))
        self.assertEqual(curator.run(now=NOW)["merges_proposed"], 0)  # tidak diusulkan dua kali

    def test_different_kinds_unrelated_text_and_archived_memories_are_not_proposed(self):  # C1-06
        self.memory("Pengguna lebih suka laporan singkat setiap Jumat sore", kind="fact", used=1, created=5)
        self.memory("Pengguna lebih suka laporan singkat setiap Jumat sore ya", kind="preference", used=1, created=5)
        self.memory("Anggaran renovasi dapur empat puluh juta rupiah", used=1, created=5)
        self.memory("Pengguna lebih suka laporan singkat setiap Jumat sore dong", kind="fact", used=1, created=5, state="archived")
        self.assertEqual(curator.run(now=NOW)["merges_proposed"], 0)

    def test_approving_keeps_the_better_memory_and_records_what_was_dropped(self):  # C1-06
        a, b = self.pair()
        db.execute("UPDATE agent_memories SET use_count = 3 WHERE id = ?", (a,))
        db.execute("UPDATE agent_memories SET use_count = 2 WHERE id = ?", (b,))
        curator.run(now=NOW)
        merge = curator.list_merges()[0]
        done = curator.approve_merge(merge["id"])
        self.assertEqual(done["status"], "approved")
        self.assertIsNone(agent_memory.get(a))
        kept = agent_memory.get(b)
        self.assertEqual((kept["importance"], kept["use_count"]), (4, 5))
        self.assertIn("hari Jumat", json.loads(done["dropped"])["content"])
        with self.assertRaises(curator.CuratorError) as again:
            curator.approve_merge(merge["id"])
        self.assertEqual(again.exception.status, 409)

    def test_rejecting_keeps_both_and_does_not_come_back(self):  # C1-06
        a, b = self.pair()
        curator.run(now=NOW)
        curator.reject_merge(curator.list_merges()[0]["id"])
        self.assertEqual(curator.list_merges("pending"), [])
        self.assertEqual(curator.run(now=NOW)["merges_proposed"], 0)
        self.assertTrue(agent_memory.get(a) and agent_memory.get(b))

    def test_a_proposal_whose_memory_disappeared_cannot_be_approved(self):  # C1-06
        a, b = self.pair()
        curator.run(now=NOW)
        agent_memory.delete(b)
        with self.assertRaises(curator.CuratorError) as caught:
            curator.approve_merge(curator.list_merges()[0]["id"])
        self.assertEqual(caught.exception.status, 409)

    def test_the_pending_queue_is_capped(self):  # C1-06
        for index in range(15):
            self.memory(f"Fakta rahasia nomor {index} tentang kebiasaan makan siang tim kantor", used=1, created=5)
            self.memory(f"Fakta rahasia nomor {index} tentang kebiasaan makan siang tim kantor besar", used=1, created=5)
        curator.run(now=NOW)
        self.assertLessEqual(len(curator.list_merges("pending")), curator.MAX_PENDING_MERGES)


class ScheduleTests(CuratorCase):
    def test_it_is_due_after_a_week_and_only_when_enabled(self):  # C1-06
        self.assertTrue(curator.due(NOW))
        curator.run(now=NOW)
        self.assertFalse(curator.due(NOW + timedelta(days=6)))
        self.assertTrue(curator.due(NOW + timedelta(days=7, minutes=1)))
        curator.set_enabled(False)
        self.assertFalse(curator.due(NOW + timedelta(days=30)))

    def test_it_runs_only_when_idle_and_not_busy(self):  # C1-06
        self.assertTrue(curator.should_run(NOW, idle_seconds=601, busy=False))
        self.assertFalse(curator.should_run(NOW, idle_seconds=599, busy=False))
        self.assertFalse(curator.should_run(NOW, idle_seconds=9999, busy=True))
        curator.run(now=NOW)
        self.assertFalse(curator.should_run(NOW + timedelta(days=1), idle_seconds=9999, busy=False))

    def test_activity_tracks_idle_time(self):  # C1-06
        activity.touch()
        self.assertLess(activity.idle_seconds(), 5)


class PromotionTests(CuratorCase):
    def uses(self, memory_id, count):
        db.execute("UPDATE agent_memories SET use_count = ? WHERE id = ?", (count, memory_id))

    def importance(self, memory_id):
        return db.row("SELECT importance FROM agent_memories WHERE id = ?", (memory_id,))["importance"]

    def test_often_and_recently_used_memories_gain_one_importance_level(self):  # C1-10
        hot = self.memory("Memori yang sering sekali dipakai minggu ini", used=2, created=60, importance=3)
        self.uses(hot, curator.PROMOTE_USES)
        report = curator.run(now=NOW)
        self.assertEqual((report["promoted"], self.importance(hot)), (1, 4))
        self.assertEqual(db.row("SELECT promoted_count FROM curator_runs WHERE id = ?", (report["run_id"],))["promoted_count"], 1)

    def test_not_often_enough_or_not_recent_or_already_top_stays_as_is(self):  # C1-10
        few = self.memory("Baru dipakai empat kali saja", used=2, created=60)
        self.uses(few, curator.PROMOTE_USES - 1)
        old = self.memory("Dulu sering dipakai tetapi sudah lama tidak", used=10, created=60, source="user")
        self.uses(old, 50)
        top = self.memory("Sudah di tingkat penting tertinggi", used=1, created=60, importance=5)
        self.uses(top, 50)
        never = self.memory("Banyak dipakai tetapi tanpa catatan waktu", used=None, created=60)
        self.uses(never, 50)
        report = curator.run(now=NOW)
        self.assertEqual(report["promoted"], 0)
        self.assertEqual([self.importance(m) for m in (few, old, top, never)], [3, 3, 5, 3])

    def test_memories_by_the_user_can_be_promoted_too(self):  # C1-10
        mine = self.memory("Preferensi yang saya tulis sendiri dan sering dipakai", used=1, created=60, source="user")
        self.uses(mine, 9)
        self.assertEqual(curator.run(now=NOW)["promoted"], 1)
        self.assertEqual(self.importance(mine), 4)

    def test_a_promoted_memory_is_no_longer_aged_once_it_reaches_the_top(self):  # C1-10
        hot = self.memory("Dipakai terus sampai naik ke tingkat tertinggi", used=1, created=60, importance=4)
        self.uses(hot, 9)
        curator.run(now=NOW)
        self.assertEqual(self.importance(hot), 5)
        later = curator.run(now=NOW + timedelta(days=60))
        self.assertEqual((later["stale"], later["archived"], self.state(hot)), (0, 0, "active"))

    def test_undoing_a_run_takes_the_promotion_back(self):  # C1-10
        hot = self.memory("Naik penting lalu dibatalkan oleh pengguna", used=2, created=60, importance=3)
        self.uses(hot, 7)
        report = curator.run(now=NOW)
        curator.restore(report["run_id"])
        self.assertEqual(self.importance(hot), 3)

    def test_a_stale_memory_is_not_promoted(self):  # C1-10
        quiet = self.memory("Sering dipakai dulu, sekarang basi", used=20, created=90)
        self.uses(quiet, 30)
        self.assertEqual(curator.run(now=NOW)["promoted"], 0)

    def test_recent_runs_report_the_promotions(self):  # C1-10
        hot = self.memory("Dilaporkan di ringkasan putaran terakhir", used=2, created=60)
        self.uses(hot, 6)
        curator.run(now=NOW)
        self.assertEqual(curator.overview()["last_run"]["promoted_count"], 1)


class ApiTests(CuratorCase):
    def setUp(self):
        super().setUp()
        clock = mock.patch.object(curator, "datetime", FrozenDatetime)
        clock.start()
        self.addCleanup(clock.stop)
        self.client = TestClient(main.app)

    def test_overview_manual_run_and_restore(self):  # C1-06
        memory = self.memory("Catatan lama yang sudah lama tidak dipakai", used=40, created=60, kind="episode")
        overview = self.client.get("/api/curator").json()
        self.assertEqual((overview["enabled"], overview["last_run"], overview["pending_merges"]), (True, None, 0))
        run = self.client.post("/api/curator/run").json()
        self.assertEqual(run["archived"], 1)
        self.assertEqual(self.state(memory), "archived")
        overview = self.client.get("/api/curator").json()
        self.assertEqual((overview["counts"]["archived"], overview["last_run"]["id"]), (1, run["run_id"]))
        self.assertEqual(self.client.post(f"/api/curator/runs/{run['run_id']}/restore").status_code, 200)
        self.assertEqual(self.state(memory), "active")
        self.assertEqual(self.client.post(f"/api/curator/runs/{run['run_id']}/restore").status_code, 409)
        self.assertEqual(self.client.post("/api/curator/runs/9999/restore").status_code, 404)
        self.assertEqual(audit.recent(1, "curator")[0]["decision"], "approved")

    def test_settings_and_merge_decisions(self):  # C1-06
        self.assertFalse(self.client.put("/api/curator/settings", json={"enabled": False}).json()["enabled"])
        self.assertEqual(self.client.put("/api/curator/settings", json={"enabled": "ya"}).status_code, 422)
        a = self.memory("Pengguna lebih suka laporan singkat setiap hari Jumat sore", used=1, created=5)
        b = self.memory("Pengguna lebih suka laporan singkat setiap Jumat sore", used=1, created=5, importance=4)
        self.client.post("/api/curator/run")
        merges = self.client.get("/api/curator/merges").json()["merges"]
        self.assertEqual(len(merges), 1)
        self.assertEqual(self.client.post(f"/api/curator/merges/{merges[0]['id']}/approve").status_code, 200)
        self.assertIsNone(agent_memory.get(a))
        self.assertEqual(self.client.post(f"/api/curator/merges/{merges[0]['id']}/reject").status_code, 409)
        self.assertEqual(self.client.post("/api/curator/merges/999/approve").status_code, 404)
        self.assertEqual(self.client.get("/api/curator/merges", params={"status": "x"}).status_code, 422)
        self.assertIsNotNone(agent_memory.get(b))

    def test_patching_a_memory_can_restore_it(self):  # C1-06
        memory = self.memory(kind="episode", text="Preferensi tema gelap", used=40, created=60)
        curator.run(now=NOW)
        response = self.client.patch(f"/api/memories/{memory}", json={"state": "active"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.state(memory), "active")
        self.assertEqual(self.client.patch(f"/api/memories/{memory}", json={"state": "archived"}).status_code, 422)


if __name__ == "__main__":
    unittest.main()
