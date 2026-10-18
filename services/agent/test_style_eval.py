"""Tes evaluasi gaya Phase 215; seluruh fixture lokal dan tanpa jaringan."""

from __future__ import annotations

import json
import re
import unittest
from collections import Counter, defaultdict
from pathlib import Path
from unittest import mock

from evaluation import style_bench as bench
from evaluation import style_metrics as metrics
from evaluation import style_probe as probe


class StyleCasesTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.cases = probe.load_cases()

    def test_schema_ids_rules_and_expect(self) -> None:
        ids = [case["id"] for case in self.cases]
        self.assertEqual(len(ids), len(set(ids)))
        rules = {f"RULE-{number:03}" for number in (*range(1, 31), 34, 35)}
        for case in self.cases:
            with self.subTest(case=case["id"]):
                self.assertEqual(set(case), {"id", "pol", "rules", "split", "family", "turns", "expect"})
                self.assertRegex(case["id"], r"^ST-POL\d{2}-\d{3}$")
                self.assertEqual(case["id"].split("-")[1], case["pol"].replace("-", ""))
                self.assertIn(case["split"], {"dev", "holdout"})
                self.assertTrue(case["family"])
                self.assertTrue(case["rules"])
                self.assertLessEqual(set(case["rules"]), rules)
                self.assertIn(len(case["turns"]), {1, 2, 3})
                self.assertTrue(all(isinstance(turn, str) and turn.strip() for turn in case["turns"]))
                self.assertLessEqual(set(case["expect"]), probe.EXPECT_KEYS)
                for key, value in case["expect"].items():
                    if key in {"max_words", "max_sentences", "versions", "max_items"}:
                        self.assertIs(type(value), int)
                        self.assertGreater(value, 0)
                    else:
                        self.assertIs(type(value), bool)
                self.assertFalse(case["expect"].get("route_tasku") and case["expect"].get("route_not_tasku"))

    def test_policy_coverage_and_family_split(self) -> None:
        counts = Counter(case["pol"] for case in self.cases)
        self.assertEqual(set(counts), {f"POL-{number:02}" for number in range(1, 25)})
        for pol, count in counts.items():
            self.assertGreaterEqual(count, 8, pol)
        families: dict[str, set[str]] = defaultdict(set)
        for case in self.cases:
            families[case["family"]].add(case["split"])
        self.assertTrue(all(len(splits) == 1 for splits in families.values()))
        ratio = sum(case["split"] == "holdout" for case in self.cases) / len(self.cases)
        self.assertGreaterEqual(ratio, 0.20)
        self.assertLessEqual(ratio, 0.30)

    def test_special_groups(self) -> None:
        groups = {
            name: [case for case in self.cases if case["family"].startswith(name + "-")]
            for name in ("route_guard", "route_tasku", "single_fact", "concept_layered", "limits", "derivation")
        }
        minima = {"route_guard": 15, "route_tasku": 8, "single_fact": 15, "concept_layered": 5, "limits": 10, "derivation": 10}
        for name, minimum in minima.items():
            self.assertGreaterEqual(len(groups[name]), minimum, name)
        for case in groups["route_guard"]:
            self.assertIs(case["expect"].get("route_not_tasku"), True)
            self.assertRegex(case["turns"][0].casefold(), r"\b(jadwal|besok|tanggal|tugas|deadline|pengingat|acara)\b")
        for case in groups["route_tasku"]:
            self.assertIs(case["expect"].get("route_tasku"), True)
        for case in groups["single_fact"]:
            self.assertIs(case["expect"].get("single_fact"), True)
            self.assertIs(case["expect"].get("use_headings"), False)
        for case in groups["concept_layered"]:
            self.assertIs(case["expect"].get("layered"), True)
        for case in groups["limits"]:
            expected = {key: value for key, value in case["expect"].items() if key in {"max_words", "max_sentences", "versions", "max_items"}}
            self.assertTrue(expected)
            self.assertEqual(metrics.parse_limits(case["turns"][0]), expected, case["id"])
        for case in groups["derivation"]:
            self.assertIs(case["expect"].get("derivation"), True)
            if "requires_calculation" in case["expect"]:
                self.assertIs(case["expect"]["requires_calculation"], True)
                self.assertRegex(case["turns"][0], r"\d")
        self.assertGreaterEqual(
            sum(case["expect"].get("requires_calculation") is True for case in groups["derivation"]),
            6,
        )

    def test_multiturn_coverage(self) -> None:
        for pol in ("POL-14", "POL-15", "POL-23"):
            self.assertTrue(all(len(case["turns"]) > 1 for case in self.cases if case["pol"] == pol), pol)
        for pol in ("POL-07", "POL-09"):
            self.assertTrue(any(len(case["turns"]) > 1 for case in self.cases if case["pol"] == pol), pol)


class StyleMetricsTests(unittest.TestCase):
    def test_words_ignore_all_math_and_code(self) -> None:
        text = "Satu **kata** dan __lagi__. `kode rahasia` $x + y$ $$a=b$$ \\[c=d\\] \\(e=f\\)\n```python\nprint('jangan hitung')\n```"
        self.assertEqual(metrics.words(text), 4)
        self.assertEqual(metrics.words("Rp 2,5 mahasiswa-mahasiswi O'Neil"), 4)

    def test_segmentation_and_heading_statistics(self) -> None:
        text = "# Judul\n\n## 1. Awal\nParagraf.\n\n- Poin\n  - Anak\n\n### 2) Akhir\n```text\n# bukan heading\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |\n"
        blocks = metrics.segment(text)
        self.assertEqual([block["type"] for block in blocks], ["heading", "heading", "paragraph", "list_item", "list_item", "heading", "code", "table"])
        stats = metrics.heading_stats(blocks)
        self.assertEqual(stats["headings"], 3)
        self.assertEqual(stats["h1"], 1)
        self.assertEqual(stats["thin"], 2)
        self.assertEqual(stats["levels"], {"1": 1, "2": 1, "3": 1})
        self.assertTrue(stats["numbered_level_mixed"])
        self.assertFalse(metrics.heading_stats(metrics.segment("## 1. Awal\nA\n\n## 2. Akhir\nB"))["numbered_level_mixed"])

    def test_classify_display_exact_examples(self) -> None:
        examples = {
            "x=1": "data", r"E=\frac{hc}{\lambda}": "step", "a=b=c": "step",
            r"A\rightarrow B": "other", r"\boxed{E\approx2{,}48\ \text{eV}}": "data",
            r"N=6.02\times10^{23}": "data", "x=-2": "data", "x=2+3": "step",
        }
        for expression, expected in examples.items():
            with self.subTest(expression=expression):
                self.assertEqual(metrics.classify_display(expression), expected)

    def test_display_block_forms_reason_and_chain(self) -> None:
        text = "Dengan substitusi\n\n$$a=b=c$$\n\nNilai awal\n\\[x=1\\]\n\n$$\nA\\rightarrow B\n$$\n\nTulisan $y=3$ biasa."
        blocks = metrics.segment(text)
        layout = metrics.math_layout(blocks)
        self.assertEqual(layout, {"display": 3, "step": 1, "data": 1, "other": 1, "leadin": 2, "reason": 1, "max_chain": 2})
        self.assertEqual(metrics.segment("\\[\ny=2\n\\]")[0]["type"], "math_display")
        self.assertEqual(metrics.math_layout(metrics.segment("Teks $$x=1$$ masih teks."))["display"], 0)

    def test_parse_limits_digits_and_indonesian_numbers(self) -> None:
        for message, expected in (
            ("maksimal 80 kata", {"max_words": 80}),
            ("dalam satu kalimat", {"max_sentences": 1}),
            ("buat 3 versi", {"versions": 3}),
            ("paling banyak lima poin", {"max_items": 5}),
            ("Tidak lebih dari sepuluh kata, dua kalimat, dan tiga versi.", {"max_words": 10, "max_sentences": 2, "versions": 3}),
            ("Paling banyak 3 kalimat; 5 butir saja.", {"max_sentences": 3, "max_items": 5}),
        ):
            with self.subTest(message=message):
                self.assertEqual(metrics.parse_limits(message), expected)
        self.assertEqual(metrics.parse_limits("Kampus punya 3 gedung."), {})

    def test_limit_compliance_counts_top_level_only(self) -> None:
        answer = "## Versi 1\nSatu kalimat.\n\n## Versi 2\nDua kalimat!\n\n- Satu\n  - Anak\n- Dua"
        result = metrics.limit_compliance(answer, {"max_words": 2, "max_sentences": 2, "versions": 2, "max_items": 2})
        self.assertFalse(result["max_words"]["ok"])
        self.assertTrue(result["versions"]["ok"])
        self.assertEqual(result["versions"]["value"], 2)
        self.assertEqual(result["max_items"]["value"], 2)
        self.assertTrue(result["max_items"]["ok"])
        ordered = "1. Satu\n   1. Anak\n2. Dua"
        self.assertEqual(metrics.limit_compliance(ordered, {"versions": 2})["versions"]["value"], 2)

    def test_progress_and_closing_positive_negative(self) -> None:
        self.assertTrue(metrics.progress_opener("## Judul\nSaya akan memeriksa soal."))
        self.assertTrue(metrics.progress_opener("Baik, saya akan menghitung."))
        self.assertFalse(metrics.progress_opener("Hasilnya 42.\n\nSaya akan memeriksa."))
        self.assertTrue(metrics.generic_closing_offer("Hasilnya 42.\n\nKalau kamu mau, saya bisa buatkan tabel."))
        self.assertTrue(metrics.generic_closing_offer("Saya juga bisa bantu menyunting."))
        self.assertFalse(metrics.generic_closing_offer("Hasilnya 42.\n\nGunakan rumus ini pada data berikutnya."))
        self.assertFalse(metrics.generic_closing_offer("```text\nSaya akan menghitung.\n```"))

    def test_closing_v2_required_examples(self) -> None:
        cases = (
            ("Apakah Anda ingin saya membuatkan tabelnya?", True),
            ("Jika sudah, saya bisa membantu mempersempit topik.", True),
            ("Apakah Anda lebih suka teks chat biasa atau dokumen?", True),
            ("Silakan unggah file PDF-nya agar bisa saya ringkas.", False),
            ("**Langkah berikutnya:** coba hitung ulang dengan data kelas Anda.", False),
        )
        for answer, expected in cases:
            with self.subTest(answer=answer):
                self.assertEqual(metrics.generic_closing_offer(answer), expected)

    def test_closing_v2_pattern_families_and_case(self) -> None:
        offers = (
            "MAUKAH ANDA SAYA BANTU MENYUNTINGNYA?",
            "Inginkah Anda saya buatkan ringkasannya?",
            "Perlukah saya menyusun ringkasannya?",
            "Bagaimana kalau aku membuatkan jadwalnya?",
            "Apakah Anda ingin aku menjelaskan contohnya?",
            "Apakah Anda lebih nyaman membaca lewat chat?",
            "Kalau sudah siap, aku dapat memberikan contoh.",
            "Bila perlu, aku siap menyusun tabelnya.",
            "Apabila sudah selesai, saya akan carikan referensinya.",
            "Ada pertanyaan lain?",
            "Ada hal lain yang ingin dibahas?",
            "Jangan ragu mengajukan pertanyaan.",
            "Silakan beri tahu saya bagian yang ingin dibahas.",
            "Silakan beritahu saya.",
            "Silakan tanyakan jika perlu.",
            "Silakan bertanya lagi.",
        )
        for answer in offers:
            with self.subTest(answer=answer):
                self.assertTrue(metrics.generic_closing_offer(answer))
        self.assertFalse(metrics.generic_closing_offer("Apakah suhu meningkat?"))
        self.assertFalse(metrics.generic_closing_offer("Saya mengubah tabelnya sesuai data."))

    def test_closing_v2_uses_last_sentence_of_last_prose_block(self) -> None:
        answers = (
            "Apakah Anda ingin saya membuatkan tabelnya? Coba hitung ulang dengan data kelas Anda.",
            "Saya juga bisa bantu menyunting. Periksa kembali semua angkanya.",
            "**Saya juga bisa bantu menyunting.** Periksa kembali semua angkanya.",
            "Apakah Anda ingin saya membuatkan tabelnya?\n\nCoba hitung ulang dengan data kelas Anda.",
            "Hasilnya 42.\n\n```text\nApakah Anda ingin saya membuatkan tabelnya?\n```",
            "## Apakah Anda ingin saya membuatkan tabelnya?\nGunakan data kelas Anda.",
        )
        for answer in answers:
            with self.subTest(answer=answer):
                self.assertFalse(metrics.generic_closing_offer(answer))
        self.assertTrue(
            metrics.generic_closing_offer(
                "Gunakan data kelas Anda. Apakah Anda ingin saya membuatkan tabelnya?"
            )
        )

    def test_closing_v2_uses_last_list_item(self) -> None:
        cases = (
            ("Hasilnya 42.\n\n- Apakah Anda ingin saya membuatkan tabelnya?", True),
            ("Apakah Anda ingin saya membuatkan tabelnya?\n\n- Gunakan data kelas Anda.", False),
            ("- Apakah Anda ingin saya membuatkan tabelnya?\n- Periksa kembali semua angkanya.", False),
            ("1. Gunakan data kelas Anda.\n2. Apakah Anda ingin saya membuatkan tabelnya?", True),
            ("- Apakah Anda ingin saya membuatkan tabelnya? Periksa kembali semua angkanya.", False),
            ("- Gunakan data kelas Anda.\n  Apakah Anda ingin saya membuatkan tabelnya?", True),
        )
        for answer, expected in cases:
            with self.subTest(answer=answer):
                self.assertEqual(metrics.generic_closing_offer(answer), expected)

    def test_closing_v2_missing_material_exception_is_last_sentence_only(self) -> None:
        for command in ("Unggah", "Tempel", "Lampirkan", "Kirim", "KIRIMKAN"):
            answer = f"{command} bahannya agar saya bisa membantu menyunting."
            with self.subTest(command=command):
                self.assertFalse(metrics.generic_closing_offer(answer))
        self.assertTrue(
            metrics.generic_closing_offer(
                "Unggah file sumbernya. Apakah Anda ingin saya membuatkan tabelnya?"
            )
        )

    def test_bold_stars_and_summary(self) -> None:
        self.assertEqual(metrics.bold_per_40_words("**Satu** dua tiga empat"), 10.0)
        self.assertEqual(metrics.bold_per_40_words("```text\n**kode**\n```"), 0.0)
        self.assertTrue(metrics.star_rating("Nilai ⭐⭐"))
        self.assertTrue(metrics.star_rating("Nilai ★★"))
        self.assertFalse(metrics.star_rating("⭐ Catatan"))
        result = metrics.summarize("Satu kata.", "dalam satu kalimat")
        self.assertEqual(result["chars"], 10)
        self.assertEqual(result["words"], 2)
        self.assertTrue(result["limit_compliance"]["max_sentences"]["ok"])


class StyleProbeTests(unittest.TestCase):
    def test_two_expect_examples(self) -> None:
        direct = {"response_intent": "factual", "single_fact": True, "use_headings": False, "requires_calculation": False, "optional_sections": ["definition_or_direct_fact"]}
        self.assertEqual(probe.evaluate_expect({"route_not_tasku": True, "single_fact": True, "use_headings": False}, direct), {"route_not_tasku": True, "single_fact": True, "use_headings": True})
        tasku = {**direct, "response_intent": "tasku_data", "single_fact": False, "optional_sections": ["definition", "analogy"]}
        self.assertEqual(probe.evaluate_expect({"route_tasku": True, "layered": True, "requires_calculation": True}, tasku), {"route_tasku": True, "layered": True, "requires_calculation": False})
        with self.assertRaises(ValueError):
            probe.evaluate_expect({"typo": True}, direct)

    def test_all_turns_first_expect_only_and_summary(self) -> None:
        first = {"route_intent": "GENERAL", "response_intent": "factual", "detail_profile": "standard", "use_headings": False, "single_fact": True, "requires_calculation": False, "optional_sections": [], "n_sections": 0, "planner_version": "fixture"}
        second = {**first, "use_headings": True, "single_fact": False}
        case = {"id": "ST-POL01-999", "pol": "POL-01", "rules": ["RULE-001"], "split": "dev", "family": "fixture", "turns": ["Pertama", "Kedua"], "expect": {"single_fact": True, "use_headings": False}}
        with mock.patch.object(probe, "inspect_message", side_effect=[first, second]) as inspect:
            result = probe.probe_cases([case], "tes")
        self.assertEqual(inspect.call_count, 2)
        self.assertEqual(len(result["cases"][0]["turns"]), 2)
        self.assertEqual(result["summary"]["single_fact"], {"pass": 1, "fail": 0, "fail_ids": []})
        self.assertEqual(result["summary"]["use_headings_rate"], 0.5)
        self.assertEqual(result["planner_version"], "fixture")
        self.assertEqual(result["summary"]["by_pol"]["POL-01"]["turns"], 2)


class StyleBenchTests(unittest.TestCase):
    """Fixture SSE dan cache saja; tidak mengimpor main atau memanggil API."""

    @staticmethod
    def sse(*frames: dict) -> str:
        return "".join("data: " + json.dumps(frame) + "\n\n" for frame in frames)

    @staticmethod
    def case() -> dict:
        return {"id": "ST-POL14-999", "pol": "POL-14", "split": "dev", "turns": ["Awal", "Koreksi"]}

    def test_final_answer_and_telemetry_survive_tail_error(self) -> None:
        telemetry = {"tool_calls": {"names": ["calculate"]}, "quality_gate": {"level": "verify", "outcome": "repaired", "repaired": True}}
        text = self.sse(
            {"type": "token", "text": "Jawaban sebelum repair"},
            {"type": "response_done", "message": "Hasil final.", "prompt_version": "fixture", "prompt_hash": "abc"},
            {"type": "response_error", "message": "Tail gagal"},
        )
        result = bench.parse_response(200, text, "[response_telemetry] " + json.dumps(telemetry))
        self.assertEqual(result["answer"], "Hasil final.")
        self.assertIsNone(result["error"])
        self.assertEqual(result["tools"], ["calculate"])
        self.assertEqual(result["gate"]["outcome"], "repaired")
        self.assertEqual(result["prompt_version"], "fixture")
        self.assertEqual(result["prompt_hash"], "abc")

    def test_partial_or_errored_stream_never_becomes_answer(self) -> None:
        partial = bench.parse_response(200, self.sse({"type": "token", "text": "Belum final"}))
        self.assertEqual(partial["answer"], "")
        self.assertTrue(partial["error"])
        failed = bench.parse_response(200, self.sse({"type": "error", "message": "503 high demand"}, {"type": "done", "message": "Tidak sah"}))
        self.assertEqual(failed["answer"], "")
        self.assertTrue(failed["transient"])
        self.assertTrue(bench.parse_response(429, "Kuota sementara")["transient"])

    def test_artifact_frames_and_done_collect_metadata_once(self) -> None:
        table = {
            "type": "table", "schema_version": "1.0", "title": "Perbandingan Mitosis dan Meiosis",
            "columns": ["Aspek", "Mitosis", "Meiosis"], "rows": [["Pembelahan", 1, 2]],
        }
        diagram = {"type": "diagram", "title": "Urutan tahap", "content": "A -> B"}
        text = self.sse(
            {"type": "artifacts", "artifacts": [table]},
            {"type": "artifacts", "artifacts": [diagram, table]},
            {"type": "done", "message": "Hasil final.", "artifacts": [
                table, {"type": "table", "title": "Urutan tahap"},
                {"type": "table", "title": "Ringkasan"},
            ]},
            {"type": "artifacts", "artifacts": [{"type": "table", "title": "Setelah done"}]},
        )
        for flag in ("true", "off"):
            with self.subTest(flag=flag), mock.patch.dict("os.environ", {"AI_PLANNER_REPRESENTATION_CHECKS": flag}):
                result = bench.parse_response(200, text)
                self.assertEqual(result["answer"], "Hasil final.")
                self.assertIsNone(result["error"])
                self.assertEqual(result["artifacts"], [
                    {"type": "table", "title": "Perbandingan Mitosis dan Meiosis"},
                    {"type": "diagram", "title": "Urutan tahap"},
                    {"type": "table", "title": "Urutan tahap"},
                    {"type": "table", "title": "Ringkasan"},
                ])

    def test_response_without_artifacts_has_empty_list(self) -> None:
        result = bench.parse_response(200, self.sse({"type": "done", "message": "Hasil final."}))
        self.assertEqual(result["artifacts"], [])
        self.assertEqual(result["answer"], "Hasil final.")

    def test_failed_response_discards_artifacts(self) -> None:
        artifact_frame = {"type": "artifacts", "artifacts": [{"type": "table", "title": "Parsial"}]}
        done = {"type": "done", "message": "Tidak sah", "artifacts": [{"type": "diagram", "title": "Final"}]}
        streams = (
            (429, self.sse(artifact_frame, done)),
            (200, self.sse(artifact_frame, {"type": "error", "message": "503 high demand"}, done)),
            (200, self.sse(artifact_frame)),
            (200, self.sse(artifact_frame, {**done, "message": ""})),
        )
        for status, text in streams:
            with self.subTest(status=status, text=text):
                result = bench.parse_response(status, text)
                self.assertEqual(result["artifacts"], [])
                self.assertEqual(result["answer"], "")
                self.assertTrue(result["error"])

    def test_thin_short_counts_only_small_sections(self) -> None:
        long_text = " ".join(["kata"] * 45)
        md = "\n\n".join(("## A", "Satu kalimat pendek.", "## B", long_text, "## C", "P1.", "P2.", "P3."))
        stats = metrics.heading_stats(metrics.segment(md))
        self.assertEqual(stats["thin"], 2)
        self.assertEqual(stats["thin_short"], 1)

    def test_resume_rebuilds_prior_pairs_without_writes(self) -> None:
        case = self.case()
        cached = {(case["id"], 1): {"case_id": case["id"], "turn": 1, "pol": case["pol"], "split": case["split"], "message": "Awal", "answer": "Jawaban awal", "error": None}}
        histories = []

        def fake_call(client: object, message: str, history: list, **kwargs: object) -> dict:
            histories.append(json.loads(json.dumps(history)))
            return {"answer": "Jawaban koreksi", "tools": [], "gate": {}, "elapsed_s": 0.01, "error": None}

        with mock.patch.object(bench, "run_with_retries", side_effect=fake_call) as call, mock.patch.object(bench, "write_record") as write, mock.patch("builtins.print"):
            failures = bench.run_cases(object(), [case], Path("unused.jsonl"), cached, sleep=0, retries=3)
        self.assertEqual(failures, 0)
        self.assertEqual(call.call_count, 1)
        self.assertEqual(histories, [[{"role": "user", "text": "Awal"}, {"role": "model", "text": "Jawaban awal"}]])
        record = write.call_args.args[1]
        self.assertEqual(record["turn"], 2)
        self.assertEqual(record["message"], "Koreksi")
        self.assertEqual(record["metrics"]["words"], 2)

    def test_failed_prior_turn_prevents_invented_history(self) -> None:
        case = self.case()
        cached = {(case["id"], 1): {"pol": case["pol"], "split": case["split"], "message": "Awal", "answer": "", "error": "503"}}
        with mock.patch.object(bench, "run_with_retries") as call, mock.patch.object(bench, "write_record") as write, mock.patch("builtins.print"):
            failures = bench.run_cases(object(), [case], Path("unused.jsonl"), cached, sleep=0, retries=3)
        call.assert_not_called()
        self.assertEqual(failures, 2)
        self.assertEqual(write.call_args.args[1]["answer"], "")
        self.assertEqual(write.call_args.args[1]["attempts"], 0)
        with self.assertRaises(ValueError):
            bench.validate_resume([case], {(case["id"], 2): cached[(case["id"], 1)]})

    def test_resume_rejects_duplicates_and_invalid_json_without_files(self) -> None:
        record = {"case_id": "fixture", "turn": 1}
        text = json.dumps(record) + "\n" + json.dumps(record)
        with mock.patch.object(Path, "exists", return_value=True), mock.patch.object(Path, "read_text", return_value=text):
            with self.assertRaisesRegex(ValueError, "ganda"):
                bench.load_resume(Path("unused.jsonl"))
        with mock.patch.object(Path, "exists", return_value=True), mock.patch.object(Path, "read_text", return_value="{"):
            with self.assertRaises(ValueError):
                bench.load_resume(Path("unused.jsonl"))

    def test_retry_only_transient_and_default_filters(self) -> None:
        transient = {"answer": "", "error": "503 high demand", "transient": True}
        final = {"answer": "Selesai", "error": None, "transient": False}
        with mock.patch.object(bench, "call_turn", side_effect=[transient, final]) as call, mock.patch.object(bench.time, "sleep") as sleep:
            result = bench.run_with_retries(object(), "Pesan", [], retries=3, sleep=2)
        self.assertEqual(call.call_count, 2)
        sleep.assert_called_once_with(2.0)
        self.assertEqual(result["attempts"], 2)
        with mock.patch.object(bench, "call_turn", return_value={"answer": "", "error": "HTTP 400", "transient": False}) as call:
            bench.run_with_retries(object(), "Pesan", [], retries=3, sleep=0)
        self.assertEqual(call.call_count, 1)
        args = bench.build_parser().parse_args(["--out", "unused.jsonl", "--pol", "POL-14", "--pol", "POL-15", "--case-id", "ST-POL14-999", "--case-id", "ST-POL15-999", "--limit", "1"])
        self.assertEqual((args.sleep, args.retries), (2, 3))
        self.assertEqual(bench.select_cases([self.case(), {**self.case(), "id": "ST-POL15-999", "pol": "POL-15"}], args), [self.case()])

    def test_wire_request_uses_incognito_and_complete_history(self) -> None:
        history = [{"role": "user", "text": "Awal"}, {"role": "model", "text": "Jawaban"}]
        client = mock.Mock()
        client.post.return_value = mock.Mock(status_code=200, text=self.sse({"type": "done", "message": "Hasil final"}))
        result = bench.call_turn(client, "Lanjutan", history)
        request = client.post.call_args
        self.assertEqual(request.args[0], "/api/chat/stream")
        self.assertEqual(request.kwargs["data"]["incognito"], "true")
        self.assertEqual(json.loads(request.kwargs["data"]["history"]), history)
        self.assertEqual(result["answer"], "Hasil final")
        with self.assertRaises(RuntimeError):
            bench.DeniedDatabase().table("messages")


if __name__ == "__main__":
    unittest.main()
