"""R4a (14b): posisi sisip item aktivitas, durasi berpikir, dan durasi giliran ada di frame live dan di riwayat yang dimuat ulang."""

import json
import unittest
from unittest import mock

import conversations
from chat_pipeline import stream_response
from chat_pipeline.finalize import ResponseFinalizer
from response_telemetry import ResponseTelemetry
from store import chat_data, db
from test_conversation_status import run_chat


class FakeClock:
    def __init__(self):
        self.now = 100.0

    def __call__(self):
        return self.now


def finalizer(v2=False, clock=None):
    kwargs = {"clock": clock} if clock else {}
    return ResponseFinalizer(protocol_version=2 if v2 else 1, telemetry=ResponseTelemetry(), **kwargs)


def activity_frame(frames):
    return [f for f in frames if f["type"] == "tool_activity"][0]


class OffsetTests(unittest.TestCase):
    def test_v1_item_carries_chars_of_text_sent_before_it_started(self):
        fin = finalizer()
        fin.accept_item("Aku cek dulu. ")  # 14 karakter terkirim
        call = activity_frame(fin.accept_item(("__tool_call__", "run_shell", {"command": "ls"}, "t1")))
        self.assertEqual(call["text_offset"], 14)
        result = fin.accept_item(("__tool_result__", "run_shell", {"exit_code": 0}, "t1", 5))[0]
        self.assertEqual(result["text_offset"], 14)  # frame hasil memperbarui kartu yang sama; posisi tidak bergeser
        fin.accept_item("Lalu hasilnya. ")
        second = activity_frame(fin.accept_item(("__tool_call__", "read_file", {"path": "a.txt"}, "t2")))
        self.assertEqual(second["text_offset"], 29)

    def test_v2_counts_markdown_deltas_not_segment_index(self):
        fin = finalizer(v2=True)
        frames = fin.accept_item("Satu dua tiga. ")
        sent = sum(len(f["text"]) for f in frames if f["type"] == "segment_delta")
        self.assertGreater(sent, 0)
        call = activity_frame(fin.accept_item(("__tool_call__", "run_shell", {"command": "ls"}, "t1")))
        self.assertEqual(call["text_offset"], sent)  # di tengah satu segmen markdown: indeks segmen tidak cukup, offset karakter cukup

    def test_offset_before_any_text_is_zero_and_final_clamps_to_content_length(self):
        fin = finalizer()
        call = activity_frame(fin.accept_item(("__tool_call__", "run_shell", {"command": "ls"}, "t1")))
        self.assertEqual(call["text_offset"], 0)
        fin.accept_item("Halo")
        fin.activity.items[0]["text_offset"] = 999
        fin.finalize()
        self.assertEqual(fin.activity.items[0]["text_offset"], 4)

    def test_resume_text_base_shifts_offsets_past_text_before_the_pause(self):
        fin = finalizer()
        fin.text_base = 20
        fin.accept_item("Lanjut. ")
        call = activity_frame(fin.accept_item(("__tool_call__", "run_shell", {"command": "ls"}, "t1")))
        self.assertEqual(call["text_offset"], 28)

    def test_tracker_without_position_has_no_offset(self):
        from tool_activity import ActivityTracker

        self.assertNotIn("text_offset", ActivityTracker().call("run_shell", {"command": "ls"}, "t1"))


class ReasoningDurationTests(unittest.TestCase):
    def test_duration_and_position_in_frames_and_closing_frame(self):
        clock = FakeClock()
        fin = finalizer(clock=clock)
        fin.accept_item("Pembuka. ")  # 9 karakter
        first = fin.accept_item(("__reasoning__", "Menimbang. "))[0]
        self.assertEqual((first["duration_ms"], first["text_offset"]), (0, 9))
        clock.now += 2.5
        second = fin.accept_item(("__reasoning__", "Memilih."))[0]
        self.assertEqual((second["duration_ms"], second["text_offset"]), (2500, 9))
        clock.now += 1.0
        frames = fin.accept_item(("__tool_call__", "run_shell", {"command": "ls"}, "t1"))
        self.assertEqual(frames[0], {"type": "reasoning", "text": "", "duration_ms": 3500, "text_offset": 9, "final": True})
        self.assertEqual(fin.reasoning_duration_ms, 3500)
        clock.now += 60  # waktu setelah berpikir tidak ikut terhitung
        self.assertEqual(fin.reasoning_duration_ms, 3500)

    def test_block_still_open_at_finalize_is_closed(self):
        clock = FakeClock()
        fin = finalizer(clock=clock)
        fin.accept_item(("__reasoning__", "Hmm."))
        clock.now += 4
        events, _ = fin.finalize()
        self.assertEqual(events[0]["duration_ms"], 4000)
        self.assertEqual(fin.reasoning_duration_ms, 4000)

    def test_no_reasoning_means_no_duration(self):
        self.assertIsNone(finalizer().reasoning_duration_ms)


class HistoryTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.cid = db.insert("conversations", {})["id"]

    def _load(self, message):
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (message["id"], self.cid))
        return chat_data.active_path(self.cid)[-1]

    def test_position_reasoning_and_turn_duration_survive_reload(self):
        clock = FakeClock()
        fin = finalizer(clock=clock)
        fin.accept_item("Aku cek. ")
        fin.accept_item(("__reasoning__", "Menimbang."))
        clock.now += 3
        fin.accept_item(("__tool_call__", "run_shell", {"command": "ls"}, "t1"))
        fin.accept_item(("__tool_result__", "run_shell", {"exit_code": 0}, "t1", 7))
        fin.accept_item("Selesai.")
        fin.finalize()
        saved = conversations.insert_message(
            self.cid, "assistant", "Aku cek. Selesai.", usage={"duration_ms": 4200, "final_status": "done"},
            tool_activity=fin.activity.items, reasoning=fin.reasoning,
            reasoning_duration_ms=fin.reasoning_duration_ms, reasoning_text_offset=fin.reasoning_offset,
        )
        loaded = self._load(saved)
        self.assertEqual(loaded["tool_activity"][0]["text_offset"], 9)
        self.assertEqual(loaded["reasoning"], "Menimbang.")  # kontrak lama: string polos
        self.assertEqual((loaded["reasoning_duration_ms"], loaded["reasoning_text_offset"]), (3000, 9))
        self.assertEqual(loaded["duration_ms"], 4200)
        self.assertNotIn("works_reasoning", json.dumps(loaded, ensure_ascii=False))

    def test_old_rows_without_position_or_duration_still_load(self):
        old = db.insert("messages", {
            "conversation_id": self.cid, "role": "assistant", "content": "lama", "reasoning": "Catatan lama.",
            "tool_activity": [{"id": "t1", "name": "run_shell", "kind": "shell", "status": "ok", "summary": "ls"}],
        })
        loaded = self._load(old)
        self.assertEqual(loaded["reasoning"], "Catatan lama.")
        self.assertNotIn("reasoning_duration_ms", loaded)
        self.assertNotIn("reasoning_text_offset", loaded)
        self.assertNotIn("text_offset", loaded["tool_activity"][0])
        self.assertIsNone(loaded.get("duration_ms"))

    def test_plain_reasoning_that_looks_like_json_is_not_misread(self):
        for text in ('{"a": 1}', "123", '{"works_reasoning":1,'):
            message = db.insert("messages", {"conversation_id": self.cid, "role": "assistant", "content": "x", "reasoning": text})
            self.assertEqual(self._load(message)["reasoning"], text)

    def test_duration_only_or_offset_only_round_trips(self):
        saved = conversations.insert_message(self.cid, "assistant", "x", reasoning="r", reasoning_duration_ms=1200)
        loaded = self._load(saved)
        self.assertEqual((loaded["reasoning"], loaded["reasoning_duration_ms"]), ("r", 1200))
        self.assertNotIn("reasoning_text_offset", loaded)
        saved = conversations.insert_message(self.cid, "assistant", "y", reasoning="s", reasoning_text_offset=0)
        loaded = self._load(saved)
        self.assertEqual((loaded["reasoning"], loaded["reasoning_text_offset"]), ("s", 0))


def _tool_stream(**kwargs):
    yield "Aku cek. "
    yield ("__reasoning__", "Menimbang.")
    yield ("__tool_call__", "run_shell", {"command": "ls"}, "t1")
    yield ("__tool_result__", "run_shell", {"exit_code": 0}, "t1", 9)
    yield "Selesai."


class LiveStreamTests(unittest.TestCase):
    def test_done_frame_and_persisted_message_carry_position_and_durations(self):
        saved = []
        with mock.patch.object(stream_response, "_message_usage", return_value={"duration_ms": 1234, "input_tokens": 100, "output_tokens": 20, "cost_usd": 0.5, "final_status": "done"}):
            frames, _ = run_chat(_tool_stream, insert=lambda **kw: saved.append(kw) or {"id": "m-9"})
        done = frames[-1]
        self.assertEqual((done["type"], done["duration_ms"]), ("done", 1234))
        self.assertEqual((done["input_tokens"], done["output_tokens"], done["cost_usd"]), (100, 20, 0.5))  # L5.1
        activity = [f for f in frames if f["type"] == "tool_activity"]
        self.assertTrue(activity and all(f["text_offset"] == 9 for f in activity))
        reasoning = [f for f in frames if f["type"] == "reasoning"]
        self.assertEqual(reasoning[0]["text_offset"], 9)
        self.assertTrue(reasoning[-1].get("final"))
        message = [kw for kw in saved if kw.get("role") == "assistant"][0]
        self.assertEqual(message["usage"]["duration_ms"], 1234)
        self.assertEqual(message["tool_activity"][0]["text_offset"], 9)
        self.assertEqual((message["reasoning"], message["reasoning_text_offset"]), ("Menimbang.", 9))
        self.assertIsNotNone(message["reasoning_duration_ms"])


    def test_done_frame_omits_cost_when_price_not_set(self):  # L5.1
        with mock.patch.object(stream_response, "_message_usage", return_value={"input_tokens": 5, "output_tokens": 1, "cost_usd": None, "final_status": "done"}):
            frames, _ = run_chat(_tool_stream, insert=lambda **kw: {"id": "m-9"})
        done = frames[-1]
        self.assertEqual((done["input_tokens"], done["output_tokens"]), (5, 1))
        self.assertNotIn("cost_usd", done)


if __name__ == "__main__":
    unittest.main()
