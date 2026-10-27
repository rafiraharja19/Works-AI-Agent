"""Fase 6: pencarian pesan FTS5, memori agent (FTS + vektor), tool memori, ekstraksi opt-in, dan embedding provider."""

import asyncio
import json
import os
import shutil
import sqlite3
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import httpx
from fastapi import HTTPException

import agent_memory as am
import gemini_client
import memory_extract
import tools_memory as tm
import untrusted
from providers.gemini import GeminiAdapter
from providers.openai_compat import OpenAICompatAdapter
from routers import search_memory as router
from store import audit, db, migrate
from store import search as message_search


def fake_embedder(texts):
    """Embedding palsu deterministik: kata yang sama -> dimensi yang sama (cukup untuk menguji peringkat)."""
    out = []
    for text in texts:
        vector = [0.0] * am.EMBED_DIMENSIONS
        for word in set(text.lower().split()):
            vector[sum(ord(c) for c in word) % am.EMBED_DIMENSIONS] += 1.0
        out.append(vector)
    return out


class DbCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)

    def conversation(self, title="Obrolan"):
        return db.insert("conversations", {"title": title})["id"]

    def message(self, cid, content, role="user"):
        return db.insert("messages", {"conversation_id": cid, "role": role, "content": content})["id"]


class MessageSearchTests(DbCase):
    def test_finds_prefix_and_diacritics_with_row_shape_of_the_old_rpc(self):
        cid = self.conversation("Persiapan UAS")
        mid = self.message(cid, "Ringkasan materi Kalkulus untuk ujian akhir")
        result = message_search.search_messages("ujian kalk")
        self.assertEqual(len(result), 1)
        row = result[0]
        self.assertEqual((row["conversation_id"], row["message_id"], row["title"], row["role"]), (cid, mid, "Persiapan UAS", "user"))
        self.assertGreater(row["rank"], 0)
        self.assertIn("[ujian]", row["snippet"])
        self.assertTrue({"content", "created_at"} <= set(row))
        self.assertEqual(len(message_search.search_messages("cafe")), 0)
        self.message(cid, "kopi di café")
        self.assertEqual(len(message_search.search_messages("cafe")), 1)  # remove_diacritics

    def test_all_words_must_match_and_filters_apply(self):
        a, b = self.conversation("A"), self.conversation("B")
        self.message(a, "belajar kalkulus integral")
        self.message(b, "belajar fisika")
        self.assertEqual(len(message_search.search_messages("belajar")), 2)
        self.assertEqual(len(message_search.search_messages("belajar kalkulus")), 1)
        self.assertEqual(len(message_search.search_messages("belajar", conversation_id=b)), 1)
        self.assertEqual(len(message_search.search_messages("belajar", limit=1)), 1)

    def test_query_text_cannot_inject_fts_operators(self):
        cid = self.conversation()
        self.message(cid, "teks biasa saja")
        for hostile in ('" OR 1=1 --', "NEAR(teks saja)", "teks AND NOT", "*", "col:teks", "'; DROP TABLE messages; --", "\x00", "   ", ""):
            with self.subTest(query=hostile):
                message_search.search_messages(hostile)  # tidak boleh melempar
        self.assertEqual(db.scalar("SELECT count(*) FROM messages"), 1)
        self.assertIsNone(message_search.fts_query("   "))
        self.assertEqual(message_search.fts_query('a "b'), '"a" AND "b"*')

    def test_index_follows_update_delete_and_conversation_cascade(self):
        cid = self.conversation()
        mid = self.message(cid, "kata unik zebra")
        self.assertEqual(len(message_search.search_messages("zebra")), 1)
        db.execute("UPDATE messages SET content = 'kata unik jerapah' WHERE id = ?", (mid,))
        self.assertEqual(len(message_search.search_messages("zebra")), 0)
        self.assertEqual(len(message_search.search_messages("jerapah")), 1)
        db.execute("DELETE FROM conversations WHERE id = ?", (cid,))
        self.assertEqual(len(message_search.search_messages("jerapah")), 0)
        self.assertEqual(db.scalar("SELECT count(*) FROM messages_fts WHERE messages_fts MATCH 'jerapah'"), 0)

    def test_migration_indexes_messages_that_already_exist(self):
        with tempfile.TemporaryDirectory() as folder:
            older = Path(folder)
            for number, path in migrate.migration_files():
                if number < 5:
                    shutil.copy(path, older / path.name)
            conn = sqlite3.connect(":memory:")
            conn.isolation_level = None
            migrate.migrate(conn, older)
            conn.execute("INSERT INTO conversations (id, title) VALUES ('c', 'T')")
            conn.execute("INSERT INTO messages (id, conversation_id, role, content) VALUES ('m', 'c', 'user', 'pesan lama sebelum fts')")
            self.assertEqual(migrate.migrate(conn), migrate.latest_version())
            self.assertEqual(conn.execute("SELECT count(*) FROM messages_fts WHERE messages_fts MATCH 'lama'").fetchone()[0], 1)


class MemoryStoreTests(DbCase):
    def setUp(self):
        super().setUp()
        # Embedding palsu berskala jarak lain dari embedding nyata: tes peringkat memakai "tanpa batas"; ambang bawaan diuji tersendiri.
        patcher = mock.patch.dict(os.environ, {"WORKS_MEMORY_MAX_DISTANCE": "off"})
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_secrets_are_redacted_on_every_write_path(self):  # T16-4
        key = "sk-TEST1234567890abcdef"
        saved = am.add(f"Kunci uji saya {key} untuk layanan X", "fact", source="user", embedder=fake_embedder)
        self.assertNotIn(key, saved["content"])
        self.assertIn("[REDACTED]", saved["content"])
        other = am.add("Catatan biasa tanpa rahasia", "fact", source="user", embedder=fake_embedder)
        changed = am.update(other["id"], content=f"Sekarang berisi {key}", embedder=fake_embedder)
        self.assertNotIn(key, changed["content"])
        self.assertNotIn(key, " ".join(row["content"] for row in am.list_memories(limit=50)))

    def test_add_normalizes_dedupes_and_validates(self):
        first = am.add("  Pengguna   suka  jawaban singkat ", "preference", importance=2, embedder=fake_embedder)
        self.assertEqual((first["content"], first["kind"], first["duplicate"], first["embedded"]), ("Pengguna suka jawaban singkat", "preference", False, 1))
        again = am.add("pengguna suka JAWABAN singkat", importance=5, embedder=fake_embedder)
        self.assertTrue(again["duplicate"])
        self.assertEqual((again["id"], again["importance"], am.count()), (first["id"], 5, 1))
        for bad in ({"content": "  "}, {"content": "x" * 2001}, {"content": "ok", "kind": "gosip"}, {"content": "ok", "source": "orang"}):
            with self.subTest(bad=bad), self.assertRaises(am.MemoryError_):
                am.add(embedder=fake_embedder, **bad)

    def test_search_combines_text_and_vector_ranking(self):
        a = am.add("Pengguna kuliah jurusan Informatika semester lima", embedder=fake_embedder)
        am.add("Pengguna suka kopi hitam tanpa gula", embedder=fake_embedder)
        hits = am.search("jurusan informatika", embedder=fake_embedder)
        self.assertEqual(hits[0]["id"], a["id"])
        self.assertEqual(set(hits[0]["via"]), {"fts", "vector"})
        only_text = am.search("informatika", semantic=False)
        self.assertEqual([h["id"] for h in only_text], [a["id"]])
        self.assertEqual(only_text[0]["via"], ["fts"])
        self.assertEqual(am.search("", embedder=fake_embedder), [])

    def test_search_marks_use_and_touch_can_be_disabled(self):
        a = am.add("fakta unik quokka", embedder=fake_embedder)
        am.search("quokka", embedder=fake_embedder, touch=False)
        self.assertEqual(am.get(a["id"])["use_count"], 0)
        am.search("quokka", embedder=fake_embedder)
        row = am.get(a["id"])
        self.assertEqual(row["use_count"], 1)
        self.assertIsNotNone(row["last_used_at"])

    def test_delete_removes_row_text_index_and_vector(self):
        a = am.add("rahasia pribadi lombok", embedder=fake_embedder)
        am.add("hal lain tentang pontianak", embedder=fake_embedder)
        self.assertEqual(db.scalar("SELECT count(*) FROM agent_memory_vec"), 2)
        self.assertTrue(am.delete(a["id"]))
        self.assertFalse(am.delete(a["id"]))
        self.assertIsNone(am.get(a["id"]))
        self.assertEqual(db.scalar("SELECT count(*) FROM agent_memory_vec"), 1)
        self.assertEqual(db.scalar("SELECT count(*) FROM agent_memories_fts WHERE agent_memories_fts MATCH 'lombok'"), 0)
        self.assertNotIn(a["id"], [h["id"] for h in am.search("rahasia pribadi lombok", embedder=fake_embedder)])

    def test_update_changes_text_index_vector_and_rejects_duplicates(self):
        a = am.add("suka kopi hitam tanpa gula", embedder=fake_embedder)
        other = am.add("hobi memancing di danau", embedder=fake_embedder)
        updated = am.update(a["id"], content="suka teh melati hangat", kind="preference", importance=5, embedder=fake_embedder)
        self.assertEqual((updated["content"], updated["kind"], updated["importance"], updated["embedded"]), ("suka teh melati hangat", "preference", 5, 1))
        self.assertEqual(db.scalar("SELECT count(*) FROM agent_memories_fts WHERE agent_memories_fts MATCH 'kopi'"), 0)  # indeks teks mengikuti
        self.assertEqual(db.scalar("SELECT count(*) FROM agent_memories_fts WHERE agent_memories_fts MATCH 'melati'"), 1)
        self.assertEqual(db.scalar("SELECT count(*) FROM agent_memory_vec"), 2)  # vektor lama diganti, bukan ditambah
        with self.assertRaises(am.MemoryError_):
            am.update(other["id"], content="suka teh melati hangat", embedder=fake_embedder)  # sama dengan memori lain
        with self.assertRaises(am.MemoryError_):
            am.update(other["id"], content="   ")
        with self.assertRaises(am.MemoryError_):
            am.update(other["id"], kind="bukan-jenis")
        self.assertIsNone(am.update("tidak-ada", content="x"))
        same = am.update(other["id"], content="hobi memancing di danau", importance=2, embedder=fake_embedder)  # isi sama = hanya metadata
        self.assertEqual(same["importance"], 2)

    def test_embedding_failure_does_not_block_saving_and_backfill_recovers(self):
        def broken(texts):
            raise RuntimeError("provider down")

        row = am.add("memori tanpa vektor dulu", embedder=broken)
        self.assertEqual((row["embedded"], am.count()), (0, 1))
        self.assertEqual([h["id"] for h in am.search("vektor", semantic=False)], [row["id"]])  # FTS tetap bekerja
        self.assertEqual(am.backfill_embeddings(embedder=fake_embedder), 1)
        self.assertEqual(am.get(row["id"])["embedded"], 1)
        self.assertEqual(am.backfill_embeddings(embedder=fake_embedder), 0)

    def test_distance_threshold_drops_far_neighbours(self):
        am.add("alpha bravo charlie", embedder=fake_embedder)
        far = am.search("zulu yankee xray", embedder=fake_embedder)
        self.assertEqual(len(far), 1)  # tanpa batas: tetangga terdekat tetap dikembalikan
        with mock.patch.dict(os.environ, {"WORKS_MEMORY_MAX_DISTANCE": "0.5"}):
            self.assertEqual(am.search("zulu yankee xray", embedder=fake_embedder), [])

    def test_default_threshold_matches_the_calibration_and_can_be_switched_off(self):
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("WORKS_MEMORY_MAX_DISTANCE", None)
            self.assertEqual(am.max_distance(), am.DEFAULT_MAX_DISTANCE)
            self.assertEqual(am.DEFAULT_MAX_DISTANCE, 0.5)
            for off in ("", "off", "none", "0"):
                os.environ["WORKS_MEMORY_MAX_DISTANCE"] = off
                self.assertIsNone(am.max_distance(), off)
            os.environ["WORKS_MEMORY_MAX_DISTANCE"] = "0.42"
            self.assertEqual(am.max_distance(), 0.42)
            os.environ["WORKS_MEMORY_MAX_DISTANCE"] = "bukan-angka"
            self.assertEqual(am.max_distance(), am.DEFAULT_MAX_DISTANCE)

    def test_short_function_words_do_not_drag_in_unrelated_memories(self):
        am.add("Kucing bernama Mochi tidur di atas laptop", embedder=fake_embedder)
        am.add("Server Docker berjalan di rumah", embedder=fake_embedder)
        hits = am.search("cuaca besok di Bandung", semantic=False)  # satu-satunya kata yang sama hanyalah "di"
        self.assertEqual(hits, [])

    def test_vector_extension_missing_degrades_to_text_search(self):
        row = am.add("memori degradasi aman", embedder=fake_embedder)
        with mock.patch.object(db, "vec_available", return_value=False):
            self.assertEqual([h["id"] for h in am.search("degradasi", embedder=fake_embedder)], [row["id"]])
            self.assertEqual(am.backfill_embeddings(embedder=fake_embedder), 0)
            added = am.add("tanpa ekstensi vektor", embedder=fake_embedder)
            self.assertEqual(added["embedded"], 0)

    def test_list_and_filter(self):
        am.add("satu", "fact", embed=False)
        am.add("dua", "procedure", embed=False)
        self.assertEqual({m["content"] for m in am.list_memories()}, {"satu", "dua"})
        self.assertEqual([m["content"] for m in am.list_memories(kind="procedure")], ["dua"])


class MemoryToolTests(DbCase):
    def setUp(self):
        super().setUp()
        patcher = mock.patch.object(am, "_default_embedder", fake_embedder)
        patcher.start()
        self.addCleanup(patcher.stop)
        tm._saves.clear()

    def test_save_then_search_returns_untrusted_data_and_audits(self):
        saved, _ = tm.dispatch_memory_tool_call("memory_save", {"content": "Proyek skripsi tentang NLP", "kind": "fact", "importance": 4})
        self.assertTrue(saved["ok"])
        found, _ = tm.dispatch_memory_tool_call("memory_search", {"query": "skripsi nlp"})
        self.assertEqual([m["content"] for m in found["memories"]], ["Proyek skripsi tentang NLP"])
        self.assertTrue(untrusted.is_marked(found))
        self.assertEqual([(r["tool"], r["decision"]) for r in reversed(audit.recent(5))], [("memory_save", "executed"), ("memory_search", "allowed")])

    def test_secrets_are_redacted_before_saving(self):
        tm.dispatch_memory_tool_call("memory_save", {"content": "Kunci API saya AIzaSyA1234567890abcdefghijklmnopqrstuv dan Authorization: Bearer abcdef1234567890abcdef"})
        stored = am.list_memories()[0]["content"]
        self.assertNotIn("AIzaSyA1234567890", stored)
        self.assertNotIn("abcdef1234567890abcdef", stored)

    def test_saves_are_capped_per_task(self):
        for index in range(tm.MAX_SAVES_PER_TASK):
            self.assertTrue(tm.dispatch_memory_tool_call("memory_save", {"content": f"fakta nomor {index} unik"})[0]["ok"])
        blocked, _ = tm.dispatch_memory_tool_call("memory_save", {"content": "satu lagi"})
        self.assertEqual(blocked["error"], "limit_reached")
        self.assertEqual(am.count(), tm.MAX_SAVES_PER_TASK)
        self.assertEqual(audit.recent(1)[0]["decision"], "blocked")

    def test_invalid_arguments_and_failures_are_soft(self):
        self.assertEqual(tm.dispatch_memory_tool_call("memory_search", {"query": " "})[0]["error"], "invalid_arguments")
        self.assertEqual(tm.dispatch_memory_tool_call("memory_save", {"content": ""})[0]["error"], "invalid_arguments")
        self.assertEqual(tm.dispatch_memory_tool_call("memory_save", {"content": "x", "kind": "gosip"})[0]["error"], "invalid_arguments")
        self.assertEqual(tm.dispatch_memory_tool_call("memory_save", {"content": "x", "importance": "tinggi"})[0]["error"], "invalid_arguments")
        with mock.patch.object(am, "search", side_effect=RuntimeError("db")):
            self.assertEqual(tm.dispatch_memory_tool_call("memory_search", {"query": "x"})[0]["error"], "memory_unavailable")

    def test_tools_can_be_disabled(self):
        self.assertTrue(tm.memory_tools_enabled())
        with mock.patch.dict(os.environ, {"AGENT_MEMORY_TOOLS": "off"}):
            self.assertFalse(tm.memory_tools_enabled())


class ExtractionTests(DbCase):
    def generate_returning(self, items, seen=None):
        def generate(**kwargs):
            if seen is not None:
                seen.update(kwargs)
            return SimpleNamespace(parsed=memory_extract.Candidates.model_validate({"items": items}), text="")

        return generate

    def test_disabled_by_default_and_never_calls_the_model(self):
        generate = mock.Mock()
        self.assertEqual(memory_extract.extract_and_store("halo", "hai", generate=generate), [])
        generate.assert_not_called()

    def test_enabled_saves_candidates_with_extraction_source_and_redacts_the_prompt(self):
        seen = {}
        items = [{"content": "Pengguna memakai Windows 11", "kind": "fact"}, {"content": "Lebih suka kode Python", "kind": "preference", "importance": 4}, {"content": "salah jenis", "kind": "gosip"}]
        with mock.patch.dict(os.environ, {"AGENT_MEMORY_EXTRACT": "on"}), mock.patch.object(am, "_default_embedder", fake_embedder):
            saved = memory_extract.extract_and_store("Kunci saya AIzaSyA1234567890abcdefghijklmnopqrstuv", "Baik.", conversation_id="c1", generate=self.generate_returning(items, seen))
        self.assertEqual([m["source"] for m in saved], ["extraction"] * 3)
        self.assertEqual([m["kind"] for m in saved], ["fact", "preference", "fact"])  # jenis tak dikenal -> fact
        self.assertEqual(saved[0]["source_conversation_id"], "c1")
        prompt = seen["messages"][0]["parts"][0]["text"]
        self.assertNotIn("AIzaSyA1234567890", prompt)
        self.assertIs(seen["response_schema"], memory_extract.Candidates)

    def test_model_failure_or_empty_result_is_silent(self):
        def boom(**kwargs):
            raise RuntimeError("model down")

        with mock.patch.dict(os.environ, {"AGENT_MEMORY_EXTRACT": "1"}):
            self.assertEqual(memory_extract.extract_and_store("a", "b", generate=boom), [])
            self.assertEqual(memory_extract.extract_and_store("a", "b", generate=self.generate_returning([])), [])
            self.assertEqual(memory_extract.extract_and_store("a", "b", generate=lambda **k: SimpleNamespace(parsed=None, text="")), [])
        self.assertEqual(am.count(), 0)


class RouterTests(DbCase):
    def run_async(self, coro):
        return asyncio.run(coro)

    def test_search_endpoint_and_memory_crud(self):
        cid = self.conversation("Judul")
        self.message(cid, "diskusi tentang algoritma")
        results = self.run_async(router.search_messages(q="algoritma", limit=5, conversation_id=None))["results"]
        self.assertEqual([r["title"] for r in results], ["Judul"])
        with mock.patch.object(am, "_default_embedder", fake_embedder):
            created = self.run_async(router.create_memory(router.MemoryCreate(content="Suka tema gelap", kind="preference")))
            self.assertEqual((created["source"], created["kind"]), ("user", "preference"))
            listing = self.run_async(router.list_memories(limit=10, offset=0, kind=None))
            self.assertEqual((listing["total"], listing["memories"][0]["id"]), (1, created["id"]))
            found = self.run_async(router.search_memories(q="tema gelap", k=3))["memories"]
            self.assertEqual(found[0]["id"], created["id"])
            self.assertEqual(am.get(created["id"])["use_count"], 0)  # pencarian dari UI tidak menaikkan pemakaian
            patched = self.run_async(router.update_memory(created["id"], router.MemoryUpdate(content="Suka tema terang", importance=4)))
            self.assertEqual((patched["content"], patched["importance"]), ("Suka tema terang", 4))
            with self.assertRaises(HTTPException) as bad:
                self.run_async(router.update_memory("tidak-ada", router.MemoryUpdate(importance=2)))
            self.assertEqual(bad.exception.status_code, 404)
        self.assertEqual(self.run_async(router.delete_memory(created["id"])), {"removed": True})
        with self.assertRaises(HTTPException) as missing:
            self.run_async(router.delete_memory(created["id"]))
        self.assertEqual(missing.exception.status_code, 404)


class EmbeddingProviderTests(DbCase):
    def test_gemini_adapter_requests_the_fixed_dimension(self):
        calls = []

        def embed_content(*, model, contents, config):
            calls.append((model, list(contents), config.output_dimensionality))
            return SimpleNamespace(embeddings=[SimpleNamespace(values=[0.1] * 768) for _ in contents])

        adapter = GeminiAdapter(lambda: SimpleNamespace(models=SimpleNamespace(embed_content=embed_content)))
        vectors = adapter.embed("gemini-embedding-001", ["a", "b"], 768)
        self.assertEqual((len(vectors), len(vectors[0]), calls), (2, 768, [("gemini-embedding-001", ["a", "b"], 768)]))

    def test_openai_compat_adapter_posts_dimensions_and_keeps_order(self):
        seen = {}

        def handler(request):
            seen.update(json.loads(request.content))
            return httpx.Response(200, json={"data": [{"index": 1, "embedding": [2.0]}, {"index": 0, "embedding": [1.0]}]})

        adapter = OpenAICompatAdapter("https://api.test/v1", lambda: "k", client=httpx.Client(transport=httpx.MockTransport(handler)))
        self.assertEqual(adapter.embed("emb", ["x", "y"], 768), [[1.0], [2.0]])
        self.assertEqual((seen["model"], seen["input"], seen["dimensions"]), ("emb", ["x", "y"], 768))

    def test_anthropic_has_no_embeddings(self):
        from providers.anthropic import AnthropicAdapter

        with self.assertRaises(NotImplementedError):
            AnthropicAdapter(lambda: "k").embed("m", ["x"], 768)

    def test_embed_texts_goes_through_quota_guard_and_checks_dimension(self):
        calls = []

        def embed_content(*, model, contents, config):
            calls.append(model)
            return SimpleNamespace(embeddings=[SimpleNamespace(values=[0.5] * gemini_client.EMBED_DIMENSIONS) for _ in contents])

        original = gemini_client.client
        gemini_client.client = SimpleNamespace(models=SimpleNamespace(embed_content=embed_content))
        self.addCleanup(setattr, gemini_client, "client", original)
        vectors = gemini_client.embed_texts(["halo"])
        self.assertEqual((len(vectors), calls), (1, [gemini_client.embed_model()]))
        self.assertEqual(db.scalar("SELECT requests FROM provider_usage WHERE provider_id = 'gemini'"), 1)
        gemini_client.client = SimpleNamespace(models=SimpleNamespace(embed_content=lambda **k: SimpleNamespace(embeddings=[SimpleNamespace(values=[0.1] * 3)])))
        with self.assertRaises(RuntimeError):
            gemini_client.embed_texts(["halo"])


if __name__ == "__main__":
    unittest.main()
