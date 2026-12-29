"""31e.9b: penggantian fakta, riwayat, kedaluwarsa, dan asal ingatan (rencana §2.4, §4.10, AC-11, AC-12)."""

import io
import re
import sqlite3
import tempfile
import unittest
from contextlib import redirect_stdout
from dataclasses import replace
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
MIDDLE = "Pengguna rapat tim setiap hari Rabu."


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


# (lama, isi dari model, pesan pemilik): update yang hanya menambah kata = extend.
ADDS_ONLY = [
    ("Pengguna suka kopi.", "Pengguna suka kopi tanpa gula.", "kopi yang aku suka itu yang tanpa gula"),
    ("Pengguna bekerja di Gojek.", "Pengguna bekerja di tim pembayaran Gojek.", "di Gojek aku bekerja di tim pembayaran"),
    ("The user is learning Japanese.", "The user is learning Japanese to pass JLPT N3.", "I am learning Japanese to pass JLPT N3"),
    ("Pengguna rapat tim hari Senin.", "Hari Senin pengguna rapat tim.", "hari Senin aku rapat tim"),
]
# Kata lama hilang atau arti dibalik: tetap update.
STILL_UPDATE = [
    ("Pengguna suka kopi.", "Pengguna tidak suka kopi.", "aku tidak suka kopi"),
    ("Pengguna merokok.", "Pengguna berhenti merokok.", "aku berhenti merokok"),
    ("Pengguna bekerja di Gojek.", "Pengguna dulu bekerja di Gojek.", "dulu aku bekerja di Gojek"),
    ("Pengguna bangun jam 5 pagi.", "Pengguna bangun jam 7 pagi.", "aku bangun jam 7 pagi"),
    ("The user eats meat.", "The user no longer eats meat.", "I no longer eats meat"),
    ("The user plays chess.", "The user used to plays chess.", "I used to plays chess"),
    ("Dana manages the user.", "Dana is the former manager who manages the user.", "Dana is the former manager who manages me"),
    ("The user drinks coffee.", "The user doesn’t drinks coffee.", "I doesn’t drinks coffee"),
    ("Pengguna rapat tim hari Senin.", "Pengguna rapat tim hari Senin, dipindah ke hari Kamis.", "rapat tim hari Senin dipindah ke hari Kamis"),
    ("Kantor pengguna di Gojek.", "Kantor pengguna pindah dari Gojek ke Tokopedia.", "kantor aku pindah dari Gojek ke Tokopedia"),
    ("The team meeting is on Monday.", "The team meeting moved from Monday to Thursday.", "the team meeting moved from Monday to Thursday"),
]


class LearnedReplacementTests(Case):
    def test_move_and_switch_wording_is_not_an_addition(self):
        old = "Rapat Senin."
        words = "pindah dipindah memindahkan ganti diganti berganti berubah diubah menjadi moved changed switched replaced became instead rescheduled"
        for new in [f"Rapat Senin {word} Kamis." for word in words.split()] + ["Rapat Senin bukan lagi.", "Rapat Senin, dari pagi ke sore.", "Rapat Senin, from 9 to 10."]:
            with self.subTest(new=new):
                self.assertFalse(agent_memory.only_adds(new, old))
        for new in ("Rapat Senin bersama tim pergantian jaga.", "Rapat Senin dari rumah.", "Rapat Senin, kembali ke kantor."):
            with self.subTest(new=new):
                self.assertTrue(agent_memory.only_adds(new, old))

    def test_an_update_that_only_adds_words_keeps_both_facts(self):
        for old, new, said in ADDS_ONLY:
            with self.subTest(new=new):
                db.execute("DELETE FROM agent_memories")
                db.execute("DELETE FROM learning_proposals")
                self.old(old)
                self.review(model(idea(new, "update", "OLD"), old=old), said)
                self.assertEqual(sorted([old, new]), self.current())
                self.assertEqual([], [p for p in learning.list_proposals("pending") if p["kind"] == "memory"])

    def test_owner_written_memory_gets_no_card_for_an_added_detail(self):
        old, new, said = ADDS_ONLY[0]
        self.old(old, source="user")
        self.review(model(idea(new, "update", "OLD"), old=old), said)
        self.assertEqual(sorted([old, new]), self.current())
        self.assertEqual([], learning.list_proposals("pending"))

    def test_an_update_that_reverses_or_drops_words_still_replaces(self):
        for old, new, said in STILL_UPDATE:
            with self.subTest(new=new):
                db.execute("DELETE FROM agent_memories")
                db.execute("DELETE FROM learning_proposals")
                before = self.old(old)
                self.review(model(idea(new, "update", "OLD"), old=old), said)
                replaced = self.row(old)["superseded_by"]
                proposed = [p["payload"].get("replaces") for p in learning.list_proposals("pending")]
                self.assertTrue(replaced or before in proposed, "tidak diganti dan tidak diusulkan")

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

    def test_approval_never_replaces_text_the_owner_was_not_shown(self):
        before = self.old(source="user")
        [proposal] = self.review(model(idea(NEW, "update", "OLD")))
        db.execute("UPDATE agent_memories SET content = ? WHERE id = ?", (MIDDLE, before))
        with self.assertRaises(learning.LearningError) as caught:
            learning.approve(proposal["id"])
        self.assertEqual((caught.exception.status, caught.exception.code), (409, "memory_changed"))
        self.assertEqual(learning.get_proposal(proposal["id"])["status"], "pending")
        self.assertEqual(self.current(), [MIDDLE])

    def test_approval_after_the_old_memory_is_gone_saves_a_new_one(self):
        before = self.old(source="user")
        [proposal] = self.review(model(idea(NEW, "update", "OLD")))
        agent_memory.delete(before)
        result = learning.approve(proposal["id"])["result"]
        self.assertNotIn("replaced", result)
        self.assertEqual(self.current(), [NEW])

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

    def chain(self):
        """Dua penggantian beruntun: OLD -> MIDDLE -> NEW."""
        first = self.old()
        self.review(model(idea(MIDDLE, "update", "OLD")), message="rapat tim pindah ke hari Rabu")
        self.review(model(idea(NEW, "update", "OLD"), old=MIDDLE))
        return first, self.row(MIDDLE)["id"], self.row(NEW)["id"]

    def test_forget_erases_every_version(self):
        for index in range(3):
            with self.subTest(forgotten=index):
                db.execute("DELETE FROM agent_memories")
                db.execute("DELETE FROM learning_proposals")
                self.old("Pengguna memakai Windows.")
                ids = self.chain()
                self.assertTrue(agent_memory.delete(ids[index]))
                self.assertEqual([r["content"] for r in db.rows("SELECT content FROM agent_memories")], ["Pengguna memakai Windows."])

    def test_undo_brings_one_version_back_at_a_time(self):
        first, second, third = self.chain()
        self.assertTrue(agent_memory.delete(third, undo=True))
        self.assertEqual(self.current(), [MIDDLE])
        self.assertTrue(agent_memory.delete(second, undo=True))
        self.assertEqual(self.current(), [OLD])
        self.assertIsNone(agent_memory.get(first)["superseded_by"])
        self.assertIsNone(agent_memory.get(first)["superseded_at"])

    def test_undo_of_a_middle_version_keeps_the_newest(self):
        first, second, third = self.chain()
        self.assertTrue(agent_memory.delete(second, undo=True))
        self.assertEqual(self.current(), [NEW])
        self.assertEqual(agent_memory.get(first)["superseded_by"], third)
        self.assertFalse(agent_memory.delete(second, undo=True))

    def test_undo_gives_the_pin_back(self):
        before = self.old()
        agent_memory.pin("global", "", before)
        [proposal] = self.review(model(idea(NEW, "update", "OLD")))
        after = learning.approve(proposal["id"])["result"]["memory_id"]
        self.assertEqual(agent_memory.pinned_keys("global", ""), {after})
        agent_memory.delete(after, undo=True)
        self.assertEqual(agent_memory.pinned_keys("global", ""), {before})

    def test_replacement_the_owner_did_not_say_is_only_proposed(self):
        before = self.old()
        [proposal] = self.review(model(idea(NEW, "update", "OLD")), message="makasih ya")
        self.assertEqual((proposal["status"], proposal["payload"]["replaces"]), ("pending", before))
        self.assertEqual(self.current(), [OLD])

    def test_a_changed_word_the_owner_did_not_say_is_only_proposed(self):
        before = self.old()
        [proposal] = self.review(model(idea("Pengguna rapat tim setiap hari Jumat.", "update", "OLD")), message=SAID)
        self.assertEqual((proposal["status"], proposal["payload"]["replaces"]), ("pending", before))
        self.assertEqual(self.current(), [OLD])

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

    def test_an_explicit_replaces_still_replaces_when_words_are_only_added(self):
        old, new = "Pengguna suka kopi.", "Pengguna suka kopi tanpa gula."
        before = self.old(old)
        db.execute("INSERT INTO messages (id, conversation_id, role, content, origin, created_at) VALUES ('m-add', 'c1', 'user', ?, 'owner', '2999-01-01')", ("kopi yang aku suka itu tanpa gula",))
        self.call("memory_search", query="kopi")
        saved = self.call("memory_save", content=new, replaces=before)
        self.assertEqual(before, saved.get("replaced"), saved)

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

    def test_replacement_the_owner_did_not_say_is_only_proposed(self):
        before = self.old()
        self.call("memory_search", query="rapat tim")
        saved = self.call("memory_save", content="Pengguna rapat tim setiap hari Jumat.", replaces=before)
        self.assertNotIn("replaced", saved)
        self.assertIsNone(agent_memory.get(before)["superseded_by"])
        [proposal] = learning.list_proposals()
        self.assertEqual(proposal["payload"]["replaces"], before)

    def test_replaces_never_reaches_into_another_scope(self):
        db.execute("INSERT INTO bots (id, team_id, name, slug) VALUES ('b1', 'umum', 'Bot', 'bot')")
        db.execute("INSERT INTO conversations (id, title, bot_id) VALUES ('cb', 't', 'b1')")
        db.execute("INSERT INTO messages (id, conversation_id, role, content, origin) VALUES ('u2', 'cb', 'user', ?, 'owner')", (SAID,))
        shared = self.old(NEW)  # global, terbaca Bot
        own = self.old(conversation="cb")
        self.addCleanup(run_context._current.reset, run_context.set_current(replace(self.context, conversation_id="cb", team_id="umum", bot_id="b1")))
        self.call("memory_search", query="rapat tim")
        saved = self.call("memory_save", content=NEW, replaces=own)
        self.assertEqual(saved["id"], shared)  # prasyarat: isi yang sama terbaca dari scope lain
        self.assertNotIn("replaced", saved)
        self.assertIsNone(agent_memory.get(own)["superseded_by"])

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

    def test_delete_route_forgets_unless_undo(self):
        client = TestClient(main.app)
        for suffix, left in (("?undo=true", [OLD]), ("", [])):
            with self.subTest(suffix=suffix):
                db.execute("DELETE FROM agent_memories")
                db.execute("DELETE FROM learning_proposals")
                self.old()
                self.review(model(idea(MIDDLE, "update", "OLD")), message="rapat tim pindah ke hari Rabu")
                self.assertEqual(client.delete(f"/api/memories/{self.row(MIDDLE)['id']}{suffix}").status_code, 200)
                self.assertEqual([r["content"] for r in db.rows("SELECT content FROM agent_memories")], left)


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


class EvalScriptTests(unittest.TestCase):
    """Skrip uji 28 kasus: hanya model palsu."""

    def test_scoring_with_a_fake_model_and_no_call_without_run(self):
        from scripts.manual import eval_memory_ops as ev

        answers = iter(ev.CASES)

        def perfect(**_):
            case = next(answers)
            memories = [idea("Pengguna contoh ingatan.", case.op, case.target or None)] if case.op in ("add", "update", "extend") else []
            return SimpleNamespace(parsed={"memories": memories})

        quiet = redirect_stdout(io.StringIO())
        quiet.__enter__()
        self.addCleanup(quiet.__exit__, None, None, None)
        self.assertEqual(len(ev.CASES), 28)
        self.assertEqual(ev.run(perfect, "palsu"), {"calls": 28, "correct": 28, "wrong_replace": 0, "errors": 0})
        greedy = ev.run(lambda **_: SimpleNamespace(parsed={"memories": [idea("Pengguna contoh ingatan.", "update", "m1")]}), "palsu")
        self.assertEqual(greedy["wrong_replace"], sum(1 for c in ev.CASES if not (c.op == "update" and c.target == "m1")))
        self.assertEqual(ev.run(lambda **_: SimpleNamespace(parsed=None), "palsu")["errors"], 28)
        with mock.patch.object(learning, "_default_generate", side_effect=AssertionError("model dipanggil")):
            self.assertEqual(ev.main([]), 0)
        plan = ev.estimate(3)
        self.assertEqual(plan["calls"], 84)
        self.assertLess(plan["usd"], 0.2)


if __name__ == "__main__":
    unittest.main()
