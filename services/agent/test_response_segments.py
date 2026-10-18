"""Tes protokol segmen v2 (Phase 10): urutan, paritas stream/reload/retry, fallback, kebijakan visual, legacy. Tanpa jaringan.

Jalankan: python -m unittest test_response_segments (dari Backend/ai)
"""

import json
import random
import unittest

from response_segments import (
    SegmentStreamer,
    build_segments,
    fallback_markdown,
    flatten_markdown,
    legacy_to_segments,
    negotiate_protocol,
    segments_for_row,
    segments_from_events,
    validate_persistable,
)
from schemas import ActionArtifact

TABLE = '<artifact type="table">{"title":"Harga","columns":["Paket","Harga","Kuota"],"rows":[["A","10","1GB"],["B","20","2GB"],["C","30","3GB"]]}</artifact>'
CHART = '<artifact type="chart">{"categories":["Q1","Q2"],"series":[{"name":"Penjualan","values":[120,145]}]}</artifact>'
RAW = f"Berikut perbandingannya:\n\n{TABLE}\n\nDari tabel, paket B di tengah. Penjualan Q1 120 dan Q2 145.\n\n{CHART}\n\nKesimpulannya paket B paling seimbang [1]."
SOURCES = [{"n": 1, "url": "https://a.gov/x", "domain": "a.gov", "title": "Sumber"}]


def types(result):
    return [s["type"] for s in result.segments]


def stream_events(raw, sizes=(1, 3, 7, 40), seed=0, web_sources=None, **kw):
    rng = random.Random(seed)
    streamer = SegmentStreamer(**kw)
    events, i = [], 0
    while i < len(raw):
        step = rng.choice(sizes)
        events += streamer.feed(raw[i:i + step])
        i += step
    events += streamer.finish(web_sources)
    return events, streamer


class OrderingTests(unittest.TestCase):
    def test_text_table_text_chart_conclusion_order(self):
        result = build_segments(RAW, web_sources=SOURCES)
        self.assertEqual(types(result), ["markdown", "table", "markdown", "chart", "markdown", "citation_group"])
        self.assertTrue(result.segments[0]["text"].startswith("Berikut perbandingannya"))
        self.assertTrue(result.segments[4]["text"].startswith("Kesimpulannya"))

    def test_ids_are_stable_and_sequential(self):
        self.assertEqual([s["id"] for s in build_segments(RAW).segments], ["s1", "s2", "s3", "s4", "s5"])

    def test_artifact_index_points_into_legacy_array_in_the_same_order(self):
        result = build_segments(RAW)
        self.assertEqual([a.type for a in result.artifacts], ["table", "chart"])
        self.assertEqual([s.get("artifact_index") for s in result.segments if s["type"] in {"table", "chart"}], [0, 1])

    def test_content_dual_write_is_flattened_markdown(self):
        result = build_segments(RAW)
        self.assertEqual(result.content, flatten_markdown(result.segments))
        self.assertNotIn("<artifact", result.content)
        self.assertIn("Berikut perbandingannya", result.content)
        self.assertIn("Kesimpulannya", result.content)

    def test_no_visual_means_single_markdown_segment(self):
        result = build_segments("Halo, ini jawaban biasa.")
        self.assertEqual(types(result), ["markdown"])
        self.assertEqual(result.artifacts, [])

    def test_whitespace_only_gaps_create_no_segments(self):
        result = build_segments(f"{TABLE}\n\n   \n{CHART}", grounding_provider=lambda: "120 145")
        self.assertEqual(types(result), ["table", "chart"])


class StreamReloadParityTests(unittest.TestCase):
    def test_stream_events_reconstruct_the_batch_result_for_any_chunking(self):
        expected = build_segments(RAW, web_sources=SOURCES).segments
        for seed in range(25):
            with self.subTest(seed=seed):
                events, _ = stream_events(RAW, seed=seed, web_sources=SOURCES)
                self.assertEqual(segments_from_events(events), expected)

    def test_reload_from_persisted_row_keeps_identical_order_without_duplicates(self):
        result = build_segments(RAW, web_sources=SOURCES)
        row = {
            "content": result.content,
            "artifacts": result.artifact_dicts(),
            "segments": validate_persistable(result.segments),
            "response_protocol_version": 2,
        }
        self.assertEqual(segments_for_row(row), result.segments)
        ids = [s["id"] for s in segments_for_row(row)]
        self.assertEqual(len(ids), len(set(ids)))

    def test_retry_of_the_same_output_produces_the_same_segments(self):
        self.assertEqual(build_segments(RAW).segments, build_segments(RAW).segments)

    def test_markdown_streams_as_deltas_before_the_visual_arrives(self):
        events, _ = stream_events(RAW, sizes=(5,))
        kinds = [e["type"] for e in events]
        first_visual = next(i for i, e in enumerate(events) if e["type"] == "segment_complete" and e["segment"]["type"] == "table")
        self.assertIn("segment_delta", kinds[:first_visual])
        self.assertEqual(set(kinds), {"segment_start", "segment_delta", "segment_complete"})

    def test_every_segment_is_started_then_completed_exactly_once(self):
        events, _ = stream_events(RAW, seed=3, web_sources=SOURCES)
        started = [e["segment"]["id"] for e in events if e["type"] == "segment_start"]
        completed = [e["segment"]["id"] for e in events if e["type"] == "segment_complete"]
        self.assertEqual(started, completed)
        self.assertEqual(len(started), len(set(started)))
        self.assertTrue(all(e["segment"]["status"] != "streaming" for e in events if e["type"] == "segment_complete"))


class FallbackTests(unittest.TestCase):
    def test_invalid_schema_falls_back_to_markdown_that_keeps_the_core_data(self):
        bad = '<artifact type="table">{"title":"Harga","columns":["Paket","Harga"],"rows":[["A","10","EXTRA"],["B","20"]]}</artifact>'
        result = build_segments(f"Awal.\n\n{bad}\n\nAkhir.")
        self.assertEqual(types(result), ["markdown", "markdown", "markdown"])
        fallback = result.segments[1]
        self.assertEqual(fallback["status"], "fallback")
        self.assertIn("validation_failed", fallback["warnings"])
        self.assertIn("| Paket | Harga |", fallback["text"])
        self.assertEqual(result.artifacts, [])
        self.assertIn("Awal.", result.content)
        self.assertIn("Akhir.", result.content)

    def test_broken_json_gets_one_deterministic_repair(self):
        fixed = '<artifact type="table">```json\n{"title":"Harga","columns":["Paket","Harga","Kuota"],"rows":[["A","10","1GB"],["B","20","2GB"],["C","30","3GB"],]}\n```</artifact>'
        result = build_segments(fixed)
        self.assertEqual(types(result), ["table"])
        self.assertIn("repaired", result.segments[0]["warnings"])

    def test_unrepairable_json_falls_back_without_dropping_the_answer(self):
        result = build_segments('Teks utama.\n\n<artifact type="table">{ini bukan json</artifact>\n\nPenutup.')
        self.assertEqual(result.segments[0]["text"], "Teks utama.")
        self.assertEqual(result.segments[-1]["text"], "Penutup.")
        self.assertEqual(result.segments[1]["status"], "fallback")
        self.assertEqual(result.artifacts, [])

    def test_truncated_artifact_never_leaks_raw_json_and_keeps_prior_text(self):
        events, streamer = stream_events('Teks sebelum.\n\n<artifact type="table">{"title":"Ha', sizes=(4,))
        result = streamer.result()
        self.assertEqual(result.segments[0]["text"], "Teks sebelum.")
        self.assertEqual(result.segments[-1]["status"], "fallback")
        self.assertIn("truncated_artifact", result.segments[-1]["warnings"])
        self.assertNotIn('{"title"', result.content)
        self.assertNotIn("<artifact", json.dumps(events))

    def test_unknown_artifact_type_falls_back(self):
        result = build_segments('<artifact type="hologram">{"a":1}</artifact>Sisa.')
        self.assertEqual(result.segments[0]["status"], "fallback")
        self.assertEqual(result.segments[-1]["text"], "Sisa.")

    def test_fallback_markdown_variants(self):
        self.assertIn("- **Q1**".replace("Q1", "Nilai"), fallback_markdown("chart", "G", '{"categories":["Q1","Q2"],"series":[{"name":"Nilai","values":[1,2]}]}'))
        self.assertIn("```text\ngraph TD", fallback_markdown("diagram", None, "graph TD; A-->B"))
        self.assertIn("tidak dapat ditampilkan", fallback_markdown("web-app", "W", "<html>"))
        self.assertEqual(fallback_markdown("document", "D", "Isi dokumen").strip(), "**D**\n\nIsi dokumen")


class VisualPolicyTests(unittest.TestCase):
    def test_simple_table_stays_prose(self):
        simple = '<artifact type="table">{"title":"Ringkas","columns":["Nama","Nilai"],"rows":[["Total","120"]]}</artifact>'
        result = build_segments(f"Data:\n\n{simple}")
        self.assertEqual(types(result), ["markdown", "markdown"])
        self.assertIn("table_demoted_to_prose", result.segments[1]["warnings"])
        self.assertIn("**Nilai**: 120", result.segments[1]["text"])
        self.assertEqual(result.artifacts, [])  # legacy array konsisten dengan segmen

    def test_chart_without_real_data_is_rejected(self):
        fabricated = '<artifact type="chart">{"categories":["A","B","C"],"series":[{"name":"X","values":[41,87,63]}]}</artifact>'
        result = build_segments(f"Berikut grafiknya:\n\n{fabricated}")
        self.assertEqual(result.artifacts, [])
        self.assertIn("chart_ungrounded", result.segments[1]["warnings"])

    def test_chart_grounding_is_independent_of_chunk_boundaries(self):
        for size in (1, 2, 5):
            with self.subTest(size=size):
                events, streamer = stream_events(RAW, sizes=(size,))
                self.assertIn("chart", [s["type"] for s in streamer.result().segments])

    def test_chart_grounded_by_user_message_or_tool_results_is_allowed(self):
        fabricated = '<artifact type="chart">{"categories":["A","B","C"],"series":[{"name":"X","values":[41,87,63]}]}</artifact>'
        result = build_segments(fabricated, grounding_provider=lambda: "Data saya: A=41, B=87, C=63")
        self.assertEqual(types(result), ["chart"])

    def test_consecutive_visuals_without_prose_get_a_warning(self):
        second_chart = CHART.replace("Q1", "Q3").replace("Q2", "Q4")
        result = build_segments(f"Data 120 dan 145.\n\n{CHART}{TABLE}")
        visual = [s for s in result.segments if s["type"] != "markdown"]
        self.assertNotIn("visual_without_context", visual[0]["warnings"])
        self.assertIn("visual_without_context", visual[1]["warnings"])
        self.assertTrue(second_chart)

    def test_artifact_ref_carries_no_duplicate_content(self):
        carousel = '<artifact type="carousel">{"title":"Langkah","slides":[{"title":"1","content":"a"},{"title":"2","content":"b"},{"title":"3","content":"c"}]}</artifact>'
        result = build_segments(f"Langkah-langkah:\n\n{carousel}")
        ref = result.segments[1]
        self.assertEqual(ref["type"], "artifact_ref")
        self.assertEqual(ref["artifact_type"], "carousel")
        self.assertNotIn("slides", json.dumps(ref))
        self.assertEqual(ref["artifact_index"], 0)

    def test_ref_event_carries_the_payload_transiently_but_the_stored_segment_does_not(self):
        carousel = '<artifact type="carousel">{"title":"Langkah","slides":[{"title":"1","content":"a"},{"title":"2","content":"b"},{"title":"3","content":"c"}]}</artifact>'
        events, streamer = stream_events(f"Langkah:\n\n{carousel}", sizes=(9,))
        complete = [e for e in events if e["type"] == "segment_complete" and e["segment"]["type"] == "artifact_ref"]
        self.assertEqual(complete[0]["artifact"]["type"], "carousel")
        self.assertNotIn("artifact", streamer.result().segments[1])
        self.assertNotIn("slides", json.dumps(streamer.result().segments))

    def test_terminal_artifact_halts_and_drops_trailing_text(self):
        events, streamer = stream_events(f"Sebelum.\n\n{CHART}Sesudah.", sizes=(6,), terminal_types={"chart"}, grounding_provider=lambda: "120 145")
        self.assertTrue(streamer.halted)
        result = streamer.result()
        self.assertEqual(types(result), ["markdown", "chart"])
        self.assertNotIn("Sesudah", result.content)

    def test_external_action_artifact_is_a_reference_at_the_end(self):
        streamer = SegmentStreamer()
        streamer.feed("Sudah kuajukan.")
        streamer.append_artifact(ActionArtifact(operations=[{"id": "op-1", "kind": "create", "resource": "personal_reminder", "summary": "Buat", "payload": {"title": "x"}}]))
        streamer.finish()
        result = streamer.result()
        self.assertEqual(types(result), ["markdown", "artifact_ref"])
        self.assertEqual(result.segments[1]["artifact_type"], "action")


class CitationGroupTests(unittest.TestCase):
    def test_only_cited_sources_are_grouped(self):
        sources = SOURCES + [{"n": 2, "url": "https://b.gov/y", "domain": "b.gov", "title": "Tidak dikutip"}]
        result = build_segments("Klaim [1].", web_sources=sources)
        self.assertEqual([s["n"] for s in result.segments[-1]["sources"]], [1])

    def test_no_group_when_nothing_is_cited(self):
        self.assertNotIn("citation_group", types(build_segments("Tanpa sitasi.", web_sources=SOURCES)))


class PersistenceAndCompatibilityTests(unittest.TestCase):
    def test_invalid_or_streaming_segments_are_never_persisted(self):
        segments = [
            {"id": "s1", "type": "markdown", "status": "complete", "warnings": [], "text": "ok"},
            {"id": "s2", "type": "markdown", "status": "streaming", "warnings": [], "text": "belum selesai"},
            {"id": "s3", "type": "table", "status": "complete", "warnings": [], "payload": {"title": "x", "columns": ["a"], "rows": [["1", "2"]]}},
            {"id": "s4", "type": "hologram", "status": "complete"},
        ]
        self.assertEqual([s["id"] for s in validate_persistable(segments)], ["s1"])

    def test_unsupported_version_or_corrupt_segments_fall_back_to_legacy_adapter(self):
        row = {"content": "Teks legacy.", "artifacts": [], "segments": [{"id": "s1", "type": "hologram"}], "response_protocol_version": 2}
        self.assertEqual(segments_for_row(row)[0]["text"], "Teks legacy.")
        row = {"content": "Teks.", "artifacts": [], "segments": [{"id": "s1", "type": "markdown", "status": "complete", "text": "v3"}], "response_protocol_version": 3}
        self.assertEqual(segments_for_row(row)[0]["text"], "v3")

    def test_legacy_message_opens_as_text_then_artifacts(self):
        row = {"content": "Jawaban lama.", "artifacts": [{"type": "table", "title": "T", "columns": ["a"], "rows": [["1"]]}, {"type": "carousel", "title": "C"}]}
        segs = segments_for_row(row)
        self.assertEqual([s["type"] for s in segs], ["markdown", "table", "artifact_ref"])
        self.assertEqual([s.get("artifact_index") for s in segs[1:]], [0, 1])

    def test_legacy_adapter_handles_empty_and_missing_fields(self):
        self.assertEqual(legacy_to_segments("", None), [])
        self.assertEqual(segments_for_row({"content": None}), [])

    def test_protocol_negotiation_defaults_to_v1(self):
        self.assertEqual(negotiate_protocol(None), 1)
        self.assertEqual(negotiate_protocol("2"), 2)
        self.assertEqual(negotiate_protocol("3"), 2)
        self.assertEqual(negotiate_protocol("abc"), 1)
        self.assertEqual(negotiate_protocol("1"), 1)


if __name__ == "__main__":
    unittest.main()
