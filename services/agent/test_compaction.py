"""Kompaksi (15.3-c): flush memori sebelum ringkas, pangkas output tool lama, dan /compact <fokus>."""

import copy
import json
import os
import sys
import types as module_types
import unittest
from types import SimpleNamespace
from unittest import mock

config_module = module_types.ModuleType("config")
config_module.GEMINI_API_KEY = "test-gemini-key"

from google.genai import types  # noqa: E402

with mock.patch.dict(sys.modules, {"config": config_module}):
    import gemini_client  # noqa: E402

sys.modules["gemini_client"] = gemini_client

import agent_memory  # noqa: E402
import compaction  # noqa: E402
import conversation_summary as cs  # noqa: E402
import memory_extract  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from providers.messages import message, text_part, tool_call_part, tool_result_part  # noqa: E402
from store import audit, chat_data, db  # noqa: E402
import main  # noqa: E402
from conversations import insert_message  # noqa: E402

GOOD_SUMMARY = (
    "Keputusan: pakai opsi B dengan anggaran 5000.\nFakta: proyek rumah tangga.\nBelum diketahui: tanggal mulai belum ditentukan.\nReferensi: turn 1-6."
)


def history(count=10, size=400):
    return [
        {"id": f"m{i}", "role": "user" if i % 2 == 0 else "assistant", "text": f"turn {i}: " + "isi " * (size // 4), "created_at": f"2026-10-25T10:{i:02d}:00+00:00"}
        for i in range(count)
    ]


class Recorder:
    def __init__(self, summary=GOOD_SUMMARY):
        self.events = []
        self.summary = summary
        self.saved = []
        self.prompts = []

    def fetch(self, cid, limit):
        return history(count=16, size=3000)

    def save(self, cid, summary, upto, leaf=None):
        self.saved.append((summary, upto))

    def generate(self, prompt):
        self.events.append("summary")
        self.prompts.append(prompt)
        return self.summary

    def flush(self, pending):
        self.events.append("flush")
        self.flushed = list(pending)
        return 2


class FlushOrderTests(unittest.TestCase):
    def run_refresh(self, recorder, **kwargs):
        with mock.patch.object(cs, "enabled", return_value=True), mock.patch("tree_mode.enabled", return_value=False):
            return cs.refresh_summary("c1", None, None, fetch_fn=recorder.fetch, save_fn=recorder.save, generate_fn=recorder.generate, **kwargs)

    def test_flush_runs_before_the_summary_with_the_turns_that_leave_the_window(self):  # C13-05
        recorder = Recorder()
        outcome = self.run_refresh(recorder, flush_fn=recorder.flush)
        self.assertEqual(recorder.events, ["flush", "summary"])
        self.assertTrue(outcome.updated)
        self.assertEqual(outcome.flushed, 2)
        from context_manager import select_recent_turns

        window = {m["id"] for m in select_recent_turns(history(count=16, size=3000))}
        self.assertTrue(recorder.flushed and all(turn["id"] not in window for turn in recorder.flushed))

    def test_no_flush_when_there_is_nothing_to_summarize(self):  # C13-05
        recorder = Recorder()
        recorder.fetch = lambda cid, limit: history(count=3)
        self.assertIsNone(self.run_refresh(recorder, flush_fn=recorder.flush))
        self.assertEqual(recorder.events, [])

    def test_a_failing_flush_never_blocks_the_summary(self):  # C13-05
        recorder = Recorder()

        def boom(pending):
            raise RuntimeError("model down")

        outcome = self.run_refresh(recorder, flush_fn=boom)
        self.assertTrue(outcome.updated)
        self.assertEqual(outcome.flushed, 0)
        self.assertEqual(len(recorder.saved), 1)

    def test_without_a_flush_function_behaviour_is_unchanged(self):  # C13-05
        recorder = Recorder()
        self.assertTrue(self.run_refresh(recorder).updated)
        self.assertEqual(recorder.events, ["summary"])


class FlushExtractionTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        patcher = mock.patch.dict(os.environ, {"AGENT_MEMORY_EXTRACT": "on"})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.prompts = []
        embed = mock.patch.object(agent_memory, "_embed_and_store")  # tanpa upaya jaringan untuk embedding
        embed.start()
        self.addCleanup(embed.stop)

    def fake(self, **kwargs):
        self.prompts.append(kwargs["messages"][0]["parts"][0]["text"])
        return SimpleNamespace(parsed={"items": [{"content": "Anggaran proyek rumah tangga adalah 5000.", "kind": "fact", "importance": 4}]})

    def test_one_model_call_covers_all_pending_turns_and_saves_candidates(self):  # C13-05
        turns = history(count=6, size=40)
        saved = memory_extract.extract_from_turns(turns, conversation_id="c1", generate=self.fake)
        self.assertEqual(len(self.prompts), 1)
        self.assertIn("turn 0", self.prompts[0])
        self.assertIn("turn 5", self.prompts[0])
        self.assertEqual([item["content"] for item in saved], ["Anggaran proyek rumah tangga adalah 5000."])
        self.assertEqual(saved[0]["source"], "extraction")

    def test_flushing_the_same_turns_again_does_not_duplicate_memories(self):  # C13-05
        turns = history(count=6, size=40)
        memory_extract.extract_from_turns(turns, generate=self.fake)
        again = memory_extract.extract_from_turns(turns, generate=self.fake)
        self.assertTrue(again[0]["duplicate"])
        self.assertEqual(db.row("SELECT COUNT(*) AS n FROM agent_memories")["n"], 1)

    def test_paraphrases_of_memories_already_extracted_in_this_conversation_are_skipped(self):  # C13-05
        agent_memory.add("Anggaran proyek rumah tangga adalah 5000 per bulan.", "fact", source="extraction", conversation_id="c1")
        turns = history(count=6, size=40)

        def paraphrase(**kwargs):
            return SimpleNamespace(parsed={"items": [{"content": "Anggaran proyek rumah tangga adalah 5000 per bulan ya.", "kind": "fact"}, {"content": "Pengguna lebih suka laporan singkat tiap Jumat.", "kind": "preference"}]})

        saved = memory_extract.extract_from_turns(turns, conversation_id="c1", generate=paraphrase)
        self.assertEqual([item["content"] for item in saved], ["Pengguna lebih suka laporan singkat tiap Jumat."])
        other = memory_extract.extract_from_turns(turns, conversation_id="c2", generate=paraphrase)  # percakapan lain: tidak dibandingkan
        self.assertEqual(len(other), 2)

    def test_secrets_are_redacted_and_input_is_capped(self):  # C13-05
        turns = [{"role": "user", "text": "kunci saya sk-TEST1234567890abcdefghij dan " + "x" * 50000}]
        memory_extract.extract_from_turns(turns, generate=self.fake)
        self.assertNotIn("sk-TEST1234567890abcdefghij", self.prompts[0])
        self.assertLessEqual(len(self.prompts[0]), len(memory_extract.PROMPT) + memory_extract.MAX_FLUSH_INPUT_CHARS + 200)

    def test_disabled_flag_means_no_model_call(self):  # C13-05
        with mock.patch.dict(os.environ, {"AGENT_MEMORY_EXTRACT": "off"}):
            self.assertEqual(memory_extract.extract_from_turns(history(6), generate=self.fake), [])
        self.assertEqual(self.prompts, [])

    def test_model_failure_returns_nothing(self):  # C13-05
        def boom(**kwargs):
            raise RuntimeError("x")

        self.assertEqual(memory_extract.extract_from_turns(history(6), generate=boom), [])


def tool_round(index, size, call_id=None):
    call_id = call_id or f"c{index}"
    return [
        message("assistant", [tool_call_part("lookup", {"q": index}, call_id)]),
        message("user", [tool_result_part("lookup", {"data": "x" * size}, call_id)]),
    ]


class PruneTests(unittest.TestCase):
    def conversation(self, rounds, size):
        messages = [message("user", [text_part("tolong cari")])]
        for index in range(rounds):
            messages.extend(tool_round(index, size))
        return messages

    def results(self, messages):
        return [p for m in messages for p in m["parts"] if p["type"] == "tool_result"]

    def test_under_budget_nothing_changes(self):  # C13-05
        messages = self.conversation(4, 1000)
        before = copy.deepcopy(messages)
        self.assertEqual(compaction.prune_tool_results(messages), 0)
        self.assertEqual(messages, before)

    def test_over_budget_old_results_become_stubs_but_the_last_rounds_stay_intact(self):  # C13-05
        messages = self.conversation(6, 12000)
        pruned = compaction.prune_tool_results(messages, budget_chars=30000, keep_rounds=2)
        results = self.results(messages)
        self.assertGreater(pruned, 0)
        for result in results[-2:]:
            self.assertEqual(len(result["response"]["data"]), 12000)
        for result in results[:pruned]:
            self.assertTrue(result["response"]["pruned"])
            self.assertEqual(result["response"]["original_chars"] > 12000, True)
        total = sum(len(json.dumps(r["response"])) for r in results)
        self.assertLessEqual(total, 30000 + 12000)  # protected rounds boleh melebihi anggaran

    def test_pairing_ids_names_and_counts_are_preserved(self):  # C13-05
        messages = self.conversation(6, 12000)
        calls_before = [(p["name"], p["id"]) for m in messages for p in m["parts"] if p["type"] == "tool_call"]
        results_before = [(p["name"], p["id"]) for p in self.results(messages)]
        compaction.prune_tool_results(messages, budget_chars=20000, keep_rounds=1)
        self.assertEqual([(p["name"], p["id"]) for m in messages for p in m["parts"] if p["type"] == "tool_call"], calls_before)
        self.assertEqual([(p["name"], p["id"]) for p in self.results(messages)], results_before)
        self.assertEqual(messages[0]["parts"][0]["text"], "tolong cari")  # pesan pengguna tidak disentuh

    def test_pruning_is_idempotent_and_deterministic(self):  # C13-05
        first = self.conversation(6, 12000)
        second = copy.deepcopy(first)
        compaction.prune_tool_results(first, budget_chars=30000)
        snapshot = copy.deepcopy(first)
        self.assertEqual(compaction.prune_tool_results(first, budget_chars=30000), 0)
        self.assertEqual(first, snapshot)
        compaction.prune_tool_results(second, budget_chars=30000)
        self.assertEqual(first, second)

    def test_old_inline_images_become_a_text_placeholder(self):  # C13-05
        messages = [message("user", [text_part("lihat")])]
        for index in range(4):
            messages.extend(tool_round(index, 12000))
            messages[-1]["parts"].append({"type": "inline", "mime_type": "image/png", "data": "A" * 20000})
        compaction.prune_tool_results(messages, budget_chars=30000, keep_rounds=1)
        inline = [p for m in messages for p in m["parts"] if p["type"] == "inline"]
        self.assertEqual(len(inline), 1)  # hanya ronde terakhir yang masih membawa gambar
        self.assertIn("image removed", json.dumps(messages[2]["parts"]))

    def test_user_attachments_in_the_first_message_are_never_pruned(self):  # C13-05
        messages = [message("user", [text_part("lihat"), {"type": "inline", "mime_type": "image/png", "data": "A" * 50000}])]
        for index in range(5):
            messages.extend(tool_round(index, 12000))
        compaction.prune_tool_results(messages, budget_chars=10000)
        self.assertEqual(messages[0]["parts"][1]["type"], "inline")

    def test_missing_slots_and_odd_parts_are_tolerated(self):  # C13-05
        messages = self.conversation(3, 20000)
        messages.append(message("user", [None, {"type": "tool_result", "name": "x", "response": "bukan dict", "id": "z"}]))
        compaction.prune_tool_results(messages, budget_chars=1000)

    def test_the_agent_loop_prunes_before_the_next_model_call(self):  # C13-05
        original = gemini_client.client
        self.addCleanup(setattr, gemini_client, "client", original)

        def chunk(call):
            part = types.Part.from_function_call(name="lookup", args={"q": call})
            return SimpleNamespace(text=None, candidates=[SimpleNamespace(content=types.Content(role="model", parts=[part]), finish_reason=None)], usage_metadata=None, model_version="m")

        class Models:
            def __init__(self):
                self.calls = []

            def generate_content_stream(self, *, model, contents, config):
                self.calls.append(list(contents))
                if len(self.calls) <= 5:
                    return iter([chunk(len(self.calls))])
                return iter([SimpleNamespace(text="selesai", candidates=[SimpleNamespace(content=None, finish_reason="STOP")], usage_metadata=None, model_version="m")])

        models = Models()
        gemini_client.client = SimpleNamespace(models=models)
        tool = types.Tool(function_declarations=[types.FunctionDeclaration(name="lookup", description="x", parameters={"type": "OBJECT", "properties": {}})])
        list(gemini_client.generate_agentic_stream(contents=[{"role": "user", "text": "cari"}], model="m", tool_dispatcher=lambda n, a: ({"data": "y" * 15000}, None), system_instruction="s", tools=[tool]))
        last_call = models.calls[-1]
        responses = [p.function_response.response for c in last_call for p in (c.parts or []) if getattr(p, "function_response", None)]
        self.assertTrue(responses[0].get("pruned"))
        self.assertFalse(responses[-1].get("pruned"))
        self.assertGreaterEqual(len(responses), 3)


class CompactTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        patcher = mock.patch.object(cs, "enabled", return_value=True)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.conversation = chat_data.create_conversation()["id"]
        self.ids = []
        for i in range(10):
            row = insert_message(self.conversation, "user" if i % 2 == 0 else "assistant", f"turn {i}: " + "isi " * 100)
            db.execute("UPDATE messages SET created_at = ? WHERE id = ?", (f"2026-10-25T10:{i:02d}:00.000000+00:00", row["id"]))
            self.ids.append(row["id"])
        self.prompts = []
        self.summary = GOOD_SUMMARY

    def gen(self, prompt):
        self.prompts.append(prompt)
        return self.summary

    def compact(self, focus=None, flush=None):
        from conversations import get_or_create_conversation, save_conversation_summary, set_compact_upto, get_recent_messages

        conv = get_or_create_conversation(self.conversation)
        return compaction.compact_conversation(
            conv, focus,
            fetch_fn=lambda cid, limit: get_recent_messages(conversation_id=cid, limit=limit),
            save_fn=save_conversation_summary, set_compact_fn=set_compact_upto, generate_fn=self.gen, flush_fn=flush,
        )

    def row(self):
        return db.row("SELECT running_summary, summary_upto, compact_upto FROM conversations WHERE id = ?", (self.conversation,))

    def test_compact_summarizes_everything_but_the_last_four_messages(self):  # C13-05
        result = self.compact()
        self.assertTrue(result["compacted"])
        self.assertEqual(result["messages_summarized"], 6)
        row = self.row()
        self.assertEqual(row["running_summary"], GOOD_SUMMARY)
        self.assertEqual(row["compact_upto"], row["summary_upto"])
        kept = [m for m in db.rows("SELECT created_at FROM messages WHERE conversation_id = ? ORDER BY created_at, id", (self.conversation,)) if m["created_at"] > row["compact_upto"]]
        self.assertEqual(len(kept), compaction.KEEP_LAST)

    def test_the_focus_is_a_priority_hint_in_the_summary_prompt_and_is_redacted(self):  # C13-05
        self.compact(focus="fokus ke anggaran, kunci sk-TEST1234567890abcdefghij")
        self.assertIn("fokus ke anggaran", self.prompts[0])
        self.assertNotIn("sk-TEST1234567890abcdefghij", self.prompts[0])
        self.assertIn("jangan membuang", self.prompts[0].lower())

    def test_focus_is_capped(self):  # C13-05
        self.compact(focus="z" * 5000)
        self.assertLessEqual(self.prompts[0].count("z"), compaction.MAX_FOCUS_CHARS)

    def test_a_summary_that_fails_retention_is_not_saved_and_the_window_is_not_narrowed(self):  # C13-05
        self.summary = "Keputusan: x\nFakta: y"  # struktur tidak lengkap
        result = self.compact()
        self.assertFalse(result["compacted"])
        row = self.row()
        self.assertIsNone(row["running_summary"])
        self.assertIsNone(row["compact_upto"])

    def test_flush_runs_before_the_summary_and_its_count_is_reported(self):  # C13-05
        order = []

        def flush(pending):
            order.append("flush")
            return 3

        original = self.gen
        self.gen = lambda prompt: (order.append("summary"), original(prompt))[1]
        result = self.compact(flush=flush)
        self.assertEqual(order, ["flush", "summary"])
        self.assertEqual(result["memories_saved"], 3)

    def test_too_short_conversations_have_nothing_to_compact(self):  # C13-05
        db.execute("DELETE FROM messages WHERE id IN (%s)" % ",".join("?" for _ in self.ids[4:]), tuple(self.ids[4:]))
        result = self.compact()
        self.assertEqual((result["compacted"], result["reason"]), (False, "nothing_to_compact"))

    def test_context_history_skips_compacted_messages(self):  # C13-05
        self.compact()
        row = self.row()
        history_rows = compaction.visible_history(db.rows("SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at, id", (self.conversation,)), row["compact_upto"], row["summary_upto"])
        self.assertEqual(len(history_rows), compaction.KEEP_LAST)
        self.assertEqual(len(compaction.visible_history([{"created_at": "a"}], None)), 1)

    def test_messages_between_an_older_summary_and_compact_upto_stay_visible(self):  # C13-05
        # Pembaruan ringkasan latar yang selesai sesudah /compact menulis summary_upto lebih lama: pesan di antara dua batas tidak tercakup.
        rows = [{"created_at": f"2026-10-25T10:{i:02d}:00+00:00"} for i in range(10)]
        compact_upto, older_summary_upto = rows[7]["created_at"], rows[3]["created_at"]
        shown = compaction.visible_history(rows, compact_upto, older_summary_upto)
        self.assertEqual(len(shown), 6)  # pesan 4..9 tetap terlihat
        self.assertEqual(compaction.visible_history(rows, compact_upto, compact_upto), rows[8:])
        self.assertEqual(compaction.visible_history(rows, compact_upto, None), rows)  # tanpa ringkasan tidak ada yang disembunyikan
        self.assertEqual(compaction.visible_history(rows, None, compact_upto), rows)
        self.assertIsNone(compaction.effective_boundary(None, "x"))


class ApiTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.client = TestClient(main.app)
        patcher = mock.patch.object(cs, "enabled", return_value=True)
        patcher.start()
        self.addCleanup(patcher.stop)
        gen = mock.patch("conversation_summary.generate_summary_text", return_value=GOOD_SUMMARY)
        gen.start()
        self.addCleanup(gen.stop)
        self.conversation = chat_data.create_conversation()["id"]
        for i in range(10):
            row = insert_message(self.conversation, "user" if i % 2 == 0 else "assistant", f"turn {i}: " + "isi " * 100)
            db.execute("UPDATE messages SET created_at = ? WHERE id = ?", (f"2026-10-25T10:{i:02d}:00.000000+00:00", row["id"]))

    def test_compact_endpoint_compacts_and_audits(self):  # C13-05
        response = self.client.post(f"/api/conversations/{self.conversation}/compact", json={"focus": "anggaran"})
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["compacted"])
        self.assertEqual(body["messages_summarized"], 6)
        self.assertEqual(audit.recent(1, "conversation:compact")[0]["decision"], "approved")
        self.assertNotIn("anggaran", str(audit.recent(1, "conversation:compact")[0]))  # fokus tidak dicatat

    def test_unknown_conversation_and_bad_bodies(self):  # C13-05
        self.assertEqual(self.client.post("/api/conversations/nope/compact", json={}).status_code, 404)
        self.assertEqual(self.client.post(f"/api/conversations/{self.conversation}/compact", json={"focus": 5}).status_code, 422)
        self.assertEqual(self.client.post(f"/api/conversations/{self.conversation}/compact", json={"extra": 1}).status_code, 422)
        self.assertEqual(self.client.post(f"/api/conversations/{self.conversation}/compact", json={"focus": "x" * 1000}).status_code, 422)


if __name__ == "__main__":
    unittest.main()
