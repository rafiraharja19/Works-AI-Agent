"""Uji integrasi alur SSE protokol v2 vs v1 pada `_stream_chat_response` dengan model/DB dipalsukan (Phase 10).

Memastikan: v2 mengirim segmen berurutan + `response_done` (tanpa token/artifacts), segmen yang dipersist identik dengan yang
di-stream, dual-write (content/artifacts/segments/versi 2), dan klien v1 tetap menerima frame lama.
Jalankan: python -m unittest test_response_protocol_stream (dari Backend/ai)
"""

import asyncio
import json
import os
import unittest
from test_support_patching import patch_main
from unittest import mock

import main
import offline_stubs
from chat_pipeline import stream_response
from response_segments import segments_from_events

TABLE = '<artifact type="table">{"title":"Harga","columns":["Paket","Harga","Kuota"],"rows":[["A","10","1GB"],["B","20","2GB"],["C","30","3GB"]]}</artifact>'
CHART = '<artifact type="chart">{"categories":["Q1","Q2"],"series":[{"name":"P","values":[120,145]}]}</artifact>'
RAW = f"Berikut perbandingannya:\n\n{TABLE}\n\nPaket B di tengah. Q1 120 dan Q2 145.\n\n{CHART}\n\nKesimpulan."


class FakeMemory:
    def auto_save(self, *args, **kwargs):
        return []


def run_stream(raw, protocol, saved, chunk=11, canary="all", prelude=()):
    def fake_stream(**kwargs):
        yield from prelude
        for i in range(0, len(raw), chunk):
            yield raw[i:i + chunk]

    def fake_insert(**kwargs):
        saved.update(kwargs)
        return {"id": "m-1"}

    patches = [
        patch_main("generate_agentic_stream", fake_stream),
        patch_main("get_recent_messages", lambda **kw: []),
        patch_main("list_conversation_files", lambda *a, **k: []),
        patch_main("touch_conversation", lambda *a, **k: None),
        patch_main("schedule_summary_refresh", lambda *a, **k: None),
        patch_main("preferences_block_for", lambda *a, **k: ""),
        patch_main("AccountMemory", FakeMemory),
        patch_main("insert_message", fake_insert),
        patch_main("_maybe_generate_title", lambda **k: None),
        patch_main("set_ai_status", lambda *a, **k: True),
    ]

    async def collect():
        frames = []
        async for raw_frame in stream_response._stream_chat_response(
            message="bandingkan paket A B C dengan tabel dan grafik",
            conversation={"id": "c1", "running_summary": None},
            user_name="Uji",
            file_refs=[],
            file_context=None,
            temporary_file_paths=[],
            protocol_version=protocol,
        ):
            line = raw_frame.strip()
            if line.startswith("data:"):
                frames.append(json.loads(line[5:]))
        return frames

    # Kohort rollout: perilaku baru hanya untuk kohort canary; tes ini mengaktifkannya untuk semua (AI_CANARY_MODE=all).
    patches.append(mock.patch.dict(os.environ, {"AI_CANARY_MODE": canary}))
    for p in patches:
        p.start()
    try:
        return asyncio.run(collect())
    finally:
        for p in reversed(patches):
            p.stop()


class RetryWaitStreamTests(unittest.TestCase):
    def setUp(self):
        offline_stubs.block(self, "generate")

    def test_retry_wait_emits_retrying_status_then_resumes_generating_without_error(self):
        frames = run_stream("Halo dunia.", 1, {}, prelude=[("__retry_wait__", 0.01, 1), ("__retry_wait__", 0.01, 2)])
        statuses = [f["stage"] for f in frames if f["type"] == "status"]
        self.assertEqual(statuses.count("retrying"), 2)
        last = len(statuses) - 1 - statuses[::-1].index("retrying")
        self.assertEqual(statuses[last + 1], "generating")
        self.assertEqual(frames[-1]["type"], "done")
        self.assertNotIn("error", [f["type"] for f in frames])
        self.assertEqual(frames[-1]["message"], "Halo dunia.")


class ProtocolV2StreamTests(unittest.TestCase):
    def setUp(self):
        offline_stubs.block(self, "generate")

    def test_v2_streams_segments_in_semantic_order_and_persists_the_same(self):
        saved = {}
        frames = run_stream(RAW, 2, saved)
        kinds = [f["type"] for f in frames]
        self.assertNotIn("token", kinds)
        self.assertNotIn("artifacts", kinds)
        self.assertEqual(kinds[-1], "response_done")
        segments = segments_from_events(f for f in frames if f["type"].startswith("segment_"))
        self.assertEqual([s["type"] for s in segments], ["markdown", "table", "markdown", "chart", "markdown"])
        done = frames[-1]
        self.assertEqual(done["segments"], segments)
        self.assertEqual(done["protocol_version"], 2)
        self.assertEqual(saved["segments"], segments)
        self.assertEqual(saved["response_protocol_version"], 2)

    def test_v2_dual_writes_content_and_legacy_artifacts(self):
        saved = {}
        run_stream(RAW, 2, saved)
        self.assertNotIn("<artifact", saved["content"])
        self.assertIn("Berikut perbandingannya", saved["content"])
        self.assertIn("Kesimpulan.", saved["content"])
        self.assertEqual([a["type"] for a in saved["artifacts"]], ["table", "chart"])

    def test_response_done_is_last_and_all_segments_are_complete_before_it(self):
        frames = run_stream(RAW, 2, {})
        done_index = next(i for i, f in enumerate(frames) if f["type"] == "response_done")
        self.assertEqual(done_index, len(frames) - 1)
        started = [f["segment"]["id"] for f in frames if f["type"] == "segment_start"]
        completed = [f["segment"]["id"] for f in frames if f["type"] == "segment_complete"]
        self.assertEqual(started, completed)

    def test_chunk_size_does_not_change_the_result(self):
        results = []
        for chunk in (1, 7, 50, 5000):
            frames = run_stream(RAW, 2, {}, chunk=chunk)
            results.append(frames[-1]["segments"])
        self.assertTrue(all(r == results[0] for r in results))

    def test_broken_visual_never_fails_the_main_answer(self):
        saved = {}
        raw = 'Jawaban utama.\n\n<artifact type="table">{rusak</artifact>\n\nPenutup.'
        frames = run_stream(raw, 2, saved)
        self.assertEqual(frames[-1]["type"], "response_done")
        self.assertIn("Jawaban utama.", saved["content"])
        self.assertIn("Penutup.", saved["content"])
        self.assertEqual(saved["artifacts"] if saved.get("artifacts") else [], [])
        self.assertTrue(all(s["status"] in {"complete", "fallback"} for s in frames[-1]["segments"]))


class ProtocolV1CompatibilityTests(unittest.TestCase):
    def test_v1_client_keeps_legacy_frames_and_row_shape(self):
        saved = {}
        frames = run_stream(RAW, 1, saved)
        kinds = {f["type"] for f in frames}
        self.assertTrue({"token", "artifacts", "done"} <= kinds)
        self.assertFalse(any(k.startswith("segment_") or k in {"response_done", "response_error"} for k in kinds))
        self.assertIsNone(saved.get("segments"))
        self.assertIsNone(saved.get("response_protocol_version"))
        self.assertEqual(frames[-1]["type"], "done")


if __name__ == "__main__":
    unittest.main()
