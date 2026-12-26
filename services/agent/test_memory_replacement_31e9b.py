"""31e.9b: penggantian fakta, riwayat, kedaluwarsa, dan asal ingatan (rencana §2.4, §4.10, AC-11, AC-12)."""

import re
import sqlite3
import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from fastapi.testclient import TestClient

import agent_memory
import learning
import main
import run_context
import tools_memory
from store import db, migrate
from test_memory_curator import CuratorCase

# Lima pasangan §2.4: fakta lama, fakta baru, pesan pemilik yang menyatakan perubahannya.
PAIRS = [
    ("Pengguna rapat tim setiap hari Senin.", "Pengguna rapat tim setiap hari Kamis.", "rapat tim sekarang tiap hari Kamis, bukan Senin lagi"),
    ("Pengguna biasanya berangkat kerja naik Gojek.", "Pengguna biasanya berangkat kerja naik MRT.", "sekarang aku berangkat kerja naik MRT"),
    ("Pengguna bangun jam 5 pagi.", "Pengguna bangun jam 7 pagi.", "sekarang aku bangun jam 7 pagi"),
    ("Manajer pengguna bernama Budi.", "Manajer pengguna bernama Sari.", "manajer aku sekarang bernama Sari"),
    ("Pengguna suka minum kopi.", "Pengguna tidak suka minum kopi.", "aku sekarang tidak suka minum kopi"),
]
OLD, NEW, SAID = PAIRS[0]


def idea(content, operation="add", target=None, **extra):
    return {"content": content, "operation": operation, "target": target, **extra}


def model(*ideas, old=OLD):
    """Model palsu: ``target`` = OLD diganti label yang benar-benar tertulis di perintah untuk isi ``old``."""
    seen = {}

    def generate(**kwargs):
        prompt = seen["prompt"] = kwargs["messages"][0]["parts"][0]["text"]
        found = re.search(r"^(m\d+): " + re.escape(old) + "$", prompt, re.M)
        memories = [{**item, "target": found.group(1) if found and item.get("target") == "OLD" else item.get("target")} for item in ideas]
        return SimpleNamespace(parsed={"memories": memories, "skill": None})

    generate.seen = seen
    return generate


class Case(CuratorCase):
    def setUp(self):
        super().setUp()
        learning.set_mode("agresif")
        quota = mock.patch.object(learning.learning_quota, "check", return_value=True)
        quota.start()
        self.addCleanup(quota.stop)
        db.execute("INSERT INTO conversations (id, title) VALUES ('c1', 't')")

    def review(self, generate, message=SAID, conversation="c1", trace=(), **extra):
        # "nama saya" membuat pemicu aktif pada mode agresif
        return learning.review_after_turn(f"nama saya Rio. {message}", "Baik.", list(trace), [], conversation, generate=generate, **extra)

    def old(self, text=OLD, source="agent", conversation="c1"):
        return agent_memory.add(text, source=source, conversation_id=conversation)["id"]

    def row(self, content):
        return db.row("SELECT * FROM agent_memories WHERE content = ?", (content,))

    def current(self):
        return sorted(r["content"] for r in agent_memory.list_memories(include_expired=False))


class LearnedReplacementTests(Case):
    def test_five_changed_pairs_leave_one_current_fact_and_one_history(self):
        for old, new, said in PAIRS:
            with self.subTest(new=new):
                db.execute("DELETE FROM agent_memories")
                before = self.old(old)
                self.review(model(idea(new, "update", "OLD"), old=old), message=said)
                self.assertEqual(self.current(), [new])
                after = self.row(new)
                self.assertEqual(self.row(old)["superseded_by"], after["id"])
                self.assertEqual(after["origin"], "owner_said")
                self.assertEqual([r["id"] for r in agent_memory.history(after["id"])], [after["id"], before])

    def test_candidates_are_same_scope_current_and_at_most_eight(self):
        db.execute("INSERT INTO bots (id, team_id, name, slug) VALUES ('b1', 'umum', 'Bot', 'bot')")
        db.execute("INSERT INTO conversations (id, title, bot_id) VALUES ('cb', 't', 'b1')")
        self.old("Pengguna rapat di Bot lain hari Rabu.", conversation="cb")
        for number in range(12):
            self.old(f"Pengguna punya proyek nomor {number}.")
        generate = model()
        self.review(generate)
        labels = re.findall(r"^m\d+: (.+)$", generate.seen["prompt"], re.M)
        self.assertEqual(len(labels), 8)
        self.assertNotIn("Pengguna rapat di Bot lain hari Rabu.", labels)

    def test_invalid_target_never_loses_a_fact(self):
        db.execute("INSERT INTO bots (id, team_id, name, slug) VALUES ('b1', 'umum', 'Bot', 'bot')")
        db.execute("INSERT INTO conversations (id, title, bot_id) VALUES ('cb', 't', 'b1')")
        foreign = self.old("Pengguna memakai nama panggung Rio.", conversation="cb")
        before = self.old()
        for target in ("m99", foreign, before, ""):
            for operation in ("update", "skip", "hapus"):
                if operation == "skip" and not target:
                    continue
                with self.subTest(target=target, operation=operation):
                    db.execute("DELETE FROM agent_memories WHERE content = ?", (NEW,))
                    self.review(model(idea(NEW, operation, target)))
                    self.assertEqual(self.current(), sorted([OLD, NEW, "Pengguna memakai nama panggung Rio."]))

    def test_skip_saves_nothing(self):
        self.old()
        self.review(model(idea(NEW, "skip", "OLD")))
        self.assertEqual(self.current(), [OLD])

    def test_owner_written_and_pinned_are_only_proposed(self):
        for how in ("written", "pinned"):
            with self.subTest(how=how):
                db.execute("DELETE FROM agent_memories")
                db.execute("DELETE FROM learning_proposals")
                before = self.old(source="user" if how == "written" else "agent")
                if how == "pinned":
                    agent_memory.pin("global", "", before)
                [proposal] = self.review(model(idea(NEW, "update", "OLD")))
                self.assertEqual(proposal["status"], "pending")
                self.assertEqual(proposal["payload"]["replaces"], before)
                self.assertEqual(self.current(), [OLD])
                memory_id = learning.approve(proposal["id"])["result"]["memory_id"]
                self.assertEqual(self.current(), [NEW])
                self.assertEqual(self.row(OLD)["superseded_by"], memory_id)
                self.assertEqual(self.row(NEW)["origin"], "owner_approved")
                if how == "pinned":
                    self.assertEqual(agent_memory.pinned_keys("global", ""), {memory_id})
                else:
                    self.assertEqual(self.row(NEW)["source"], "user")

    def test_outside_turn_never_replaces(self):
        self.old()
        [proposal] = self.review(model(idea(NEW, "update", "OLD")), trace=[("web_search", True)])
        self.assertEqual((proposal["status"], self.current()), ("pending", [OLD]))
        self.assertNotIn("replaces", proposal["payload"])
        db.execute("DELETE FROM learning_proposals")
        [weak] = self.review(model(idea(NEW, "update", "OLD")), external=True)
        self.assertEqual((weak["status"], self.current()), ("pending", [OLD]))

    def test_temporary_fact_keeps_the_permanent_one_and_expires(self):
        self.old()
        until = (datetime.now() + timedelta(days=3)).date().isoformat()
        self.review(model(idea(NEW, "update", "OLD", expires_at=until)))
        self.assertEqual(self.current(), sorted([OLD, NEW]))
        self.assertIsNotNone(self.row(NEW)["expires_at"])
        db.execute("UPDATE agent_memories SET expires_at = '2020-01-01T00:00:00.000000+00:00' WHERE content = ?", (NEW,))
        self.assertEqual(self.current(), [OLD])
        self.assertEqual([r["content"] for r in agent_memory.search("rapat tim Kamis", semantic=False)], [OLD])
        self.assertIsNone(agent_memory.find_duplicate(NEW, "c1")[0])
        self.assertNotIn("Kamis", agent_memory.profile()[0])

    def test_two_replacements_in_a_row_and_restore(self):
        first = self.old()
        second_text = "Pengguna rapat tim setiap hari Rabu."
        self.review(model(idea(second_text, "update", "OLD")), message="rapat tim pindah ke hari Rabu")
        self.review(model(idea(NEW, "update", "OLD"), old=second_text))
        self.assertEqual(self.current(), [NEW])
        third = self.row(NEW)["id"]
        self.assertEqual([r["content"] for r in agent_memory.history(first)], [NEW, second_text, OLD])
        self.assertEqual(agent_memory.restore(first)["id"], first)
        self.assertEqual(self.current(), [OLD])
        self.assertEqual(self.row(NEW)["superseded_by"], first)
        self.assertEqual(agent_memory.restore(third)["id"], third)
        self.assertEqual(self.current(), [NEW])

    def test_deleting_the_newest_brings_the_previous_back(self):
        before = self.old()
        self.review(model(idea(NEW, "update", "OLD")))
        self.assertTrue(agent_memory.delete(self.row(NEW)["id"]))
        self.assertEqual(self.current(), [OLD])
        self.assertEqual(agent_memory.get(before)["superseded_by"], None)

    def test_broken_model_answer_changes_nothing(self):
        self.old()
        for parsed in (None, "rusak", {"memories": [{"content": "x"}]}, {"memories": 3}):
            with self.subTest(parsed=parsed):
                self.assertEqual(self.review(lambda **_: SimpleNamespace(parsed=parsed)), [])
                self.assertEqual(self.current(), [OLD])

    def test_origin_needs_the_owner_words(self):
        self.review(model(idea("Pengguna tinggal di Surabaya bersama keluarga.", importance=4)), message="aku suka kerja malam")
        self.assertIsNone(self.row("Pengguna tinggal di Surabaya bersama keluarga.")["origin"])
        # negasi dan angka yang tidak diucapkan tidak boleh lolos
        self.review(model(idea("Pengguna tidak suka kerja malam.")), message="aku suka kerja malam")
        self.assertIsNone(self.row("Pengguna tidak suka kerja malam.")["origin"])
        self.review(model(idea("Pengguna suka kerja malam.")), message="aku suka kerja malam", trace=[("run_shell", True)])
        self.assertIsNone(self.row("Pengguna suka kerja malam.")["origin"])
        self.review(model(idea("Pengguna suka teh hijau.", importance=4)), message="aku suka teh hijau")
        self.assertEqual(self.row("Pengguna suka teh hijau.")["origin"], "owner_said")
        block = agent_memory.profile()[0]
        self.assertIn("teh hijau", block)
        self.assertNotIn("Surabaya", block)


class MemorySaveTests(Case):
    def setUp(self):
        super().setUp()
        tools_memory._saves.clear()
        tools_memory._seen.clear()
        self.context = run_context.RunContext(channel="chat", conversation_id="c1", task_id="t1")
        token = run_context.set_current(self.context)
        self.addCleanup(run_context._current.reset, token)
        db.execute("INSERT INTO messages (id, conversation_id, role, content, origin) VALUES ('u1', 'c1', 'user', ?, 'owner')", (f"ingat ini: {SAID}",))

    def call(self, name, **args):
        return tools_memory.dispatch_memory_tool_call(name, args)[0]

    def test_replaces_and_history_search(self):
        before = self.old()
        self.call("memory_search", query="rapat tim")
        saved = self.call("memory_save", content=NEW, replaces=before)
        self.assertEqual(saved["replaced"], before)
        self.assertEqual(self.current(), [NEW])
        self.assertEqual(self.row(NEW)["origin"], "owner_said")
        now = self.call("memory_search", query="rapat tim")["memories"]
        self.assertEqual([m["content"] for m in now], [NEW])
        past = self.call("memory_search", query="rapat tim", history=True)["memories"]
        self.assertEqual({m["content"]: m.get("replaced", False) for m in past}, {NEW: False, OLD: True})

    def test_replaces_needs_an_id_the_search_returned(self):
        before = self.old()
        saved = self.call("memory_save", content=NEW, replaces=before)
        self.assertTrue(saved["ok"])
        self.assertNotIn("replaced", saved)
        self.assertEqual(self.current(), sorted([OLD, NEW]))

    def test_owner_written_memory_is_kept_and_replacement_proposed(self):
        before = self.old(source="user")
        self.call("memory_search", query="rapat tim")
        saved = self.call("memory_save", content=NEW, replaces=before)
        self.assertTrue(saved["ok"])
        self.assertEqual(self.current(), sorted([OLD, NEW]))
        [proposal] = learning.list_proposals()
        self.assertEqual(proposal["payload"]["replaces"], before)
        learning.approve(proposal["id"])
        self.assertEqual(self.current(), [NEW])

    def test_weak_outside_turn_only_proposes(self):
        before = self.old()
        self.call("memory_search", query="rapat tim")
        run_context.mark_external("run_tool")
        self.call("memory_save", content=NEW, replaces=before)
        self.assertEqual(self.current(), sorted([OLD, NEW]))
        self.assertEqual(self.row(NEW)["origin"], "outside")
        self.assertEqual(len(learning.list_proposals()), 1)

    def test_expires_at(self):
        until = (datetime.now() + timedelta(days=2)).date().isoformat()
        self.assertTrue(self.call("memory_save", content=NEW, expires_at=until)["ok"])
        self.assertGreater(self.row(NEW)["expires_at"], db.now_iso())
        for bad in ("besok", "2020-01-01"):
            self.assertEqual(self.call("memory_save", content=OLD, expires_at=bad)["error"], "invalid_arguments")


class ApiTests(Case):
    def test_history_and_restore_routes(self):
        before = self.old()
        self.review(model(idea(NEW, "update", "OLD")))
        client = TestClient(main.app)
        listed = client.get("/api/memories")
        self.assertEqual(listed.status_code, 200, listed.text)
        self.assertEqual([m["content"] for m in listed.json()["memories"]], [NEW])
        self.assertEqual([m["content"] for m in client.get(f"/api/memories/{before}/history").json()["memories"]], [NEW, OLD])
        self.assertEqual(client.post(f"/api/memories/{before}/restore").json()["id"], before)
        self.assertEqual([m["content"] for m in client.get("/api/memories").json()["memories"]], [OLD])
        self.assertEqual(client.post("/api/memories/nope/restore").status_code, 404)
        created = client.post("/api/memories", json={"content": "Pengguna memakai Windows."}).json()
        self.assertEqual(created["origin"], "owner_said")


class MigrationTests(unittest.TestCase):
    def test_old_rows_keep_unknown_origin(self):
        conn = sqlite3.connect(":memory:", isolation_level=None)
        self.addCleanup(conn.close)
        with tempfile.TemporaryDirectory() as folder:
            older = Path(folder)
            for number, path in migrate.migration_files():
                if number < 94:
                    (older / path.name).write_text(path.read_text(encoding="utf-8-sig"), encoding="utf-8")
            migrate.migrate(conn, older)
        conn.execute("INSERT INTO agent_memories (id, kind, content, content_hash, source) VALUES ('a', 'fact', 'lama', 'h', 'agent')")
        migrate.migrate(conn)
        row = conn.execute("SELECT content, superseded_by, superseded_at, expires_at, origin FROM agent_memories").fetchone()
        self.assertEqual(tuple(row), ("lama", None, None, None, None))


if __name__ == "__main__":
    unittest.main()
