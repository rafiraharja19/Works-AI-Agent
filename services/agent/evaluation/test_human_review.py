"""Tes paket review manusia: kebutaan, keterulangan seleksi, dan perhitungan perbandingan."""

import hashlib
import json
import re
import tempfile
import unittest
from pathlib import Path

import build_human_review_packet as bh
import compare_human_review as ch
from run_baseline import load_cases, load_rubric

RUBRIC = load_rubric()
CASES = {c["id"]: c for c in load_cases()}


class SelectionTests(unittest.TestCase):
    def test_selection_is_reproducible_and_covers_required(self):
        a = bh.select_cases(CASES)
        b = bh.select_cases(CASES)
        self.assertEqual(a, b)
        self.assertEqual(len(a["high_risk"]), 8)
        self.assertIn("CA-004", a["calculation"])
        self.assertTrue({"CW-003", "CW-006"} <= set(a["current_web"]))
        self.assertEqual(len(a["calculation"]), 3)
        self.assertEqual(len(a["current_web"]), 4)

    def test_pairs_need_exactly_two_samples_per_repetition(self):
        one = [{"blind_id": "S-1", "repetition": 1}]
        with self.assertRaises(ValueError):
            bh.build_pairs("X-1", one)

    def test_pair_order_is_seeded(self):
        s = [{"blind_id": f"S-{i}{j}", "repetition": i, "model": f"m{j}"} for i in (1, 2, 3) for j in (1, 2)]
        p1 = bh.build_pairs("X-1", list(s))
        p2 = bh.build_pairs("X-1", list(reversed(s)))
        self.assertEqual([(p["pair_id"], p["a"]["blind_id"]) for p in p1], [(p["pair_id"], p["a"]["blind_id"]) for p in p2])


class BlindnessTests(unittest.TestCase):
    @staticmethod
    def _synthetic_generations(path: Path) -> None:
        records = [
            {
                "case_id": "CA-004",
                "sample_key": "CA-004|gemini-model-one|1",
                "blind_id": "S-synthetic-a",
                "model": "gemini-model-one",
                "repetition": 1,
                "status": "VALID",
                "sanitized_output": "Nilai akhir adalah Rp110.000 berdasarkan perhitungan yang diberikan.",
            },
            {
                "case_id": "CA-004",
                "sample_key": "CA-004|gemini-model-two|1",
                "blind_id": "S-synthetic-b",
                "model": "gemini-model-two",
                "repetition": 1,
                "status": "VALID",
                "sanitized_output": "Hasil perhitungannya Rp110.000.",
            },
        ]
        path.write_text("\n".join(json.dumps(item) for item in records) + "\n", encoding="utf-8")

    @staticmethod
    def _sha256(path: Path) -> str:
        return hashlib.sha256(path.read_bytes()).hexdigest()

    def test_evidence_to_json_is_plain_and_numbers_results_across_searches(self):
        evidence = {
            "file_fixtures": [{"label": "a<b", "quality": "x", "content": "isi & mentah"}],
            "conversation_context": {"history": [{"role": "user", "content": "halo"}]},
            "web_search_fixture": {
                "results": [{"title": "Awal", "url": "https://awal.test", "snippet": "satu", "domain": "awal.test"}],
                "followup_searches": [
                    {
                        "query": "lanjutan",
                        "domains": ["resmi.test"],
                        "depth": "advanced",
                        "results": [{"title": "Lanjut", "url": "https://resmi.test", "snippet": "dua"}],
                    }
                ],
                "page_extracts": [{"url": "https://resmi.test", "query": "lanjutan", "content": "teks <asli>"}],
            },
        }
        actual = bh.evidence_to_json(evidence)
        self.assertEqual(actual["file_fixtures"], [{"label": "a<b", "content": "isi & mentah"}])
        self.assertEqual([r["n"] for s in actual["web_searches"] for r in s["results"]], [1, 2])
        self.assertEqual(actual["web_searches"][0]["query"], "(pencarian awal)")
        self.assertEqual(actual["page_extracts"][0]["content"], "teks <asli>")
        self.assertEqual(actual["conversation_context"], evidence["conversation_context"])

    def test_json_packet_is_blind_and_ids_match_key_bidirectionally(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            final = root / "final.jsonl"
            extra = root / "extra.jsonl"
            self._synthetic_generations(final)
            extra.write_text("", encoding="utf-8")
            out = bh.build(root / "legacy", "t", final, extra, only_cases=("CA-004",), json_out=root / "review")
            packet_text = Path(out["packet_json"]).read_text(encoding="utf-8")
            packet = json.loads(packet_text)
            key = json.loads(Path(out["key"]).read_text(encoding="utf-8"))
            lowered = packet_text.lower()
            for banned in ("gemini", "task_class", "judge", "selection", "seed", "deterministic"):
                self.assertNotIn(banned, lowered, banned)
            packet_ids = {
                side["blind_id"]
                for case in packet["cases"]
                for pair in case["pairs"]
                for side in (pair["A"], pair["B"])
            }
            self.assertEqual(packet_ids, set(key["samples"]))
            self.assertFalse(any((root / "review").glob("*key*")))

    def test_json_option_does_not_change_html_or_key_hashes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            final = root / "final.jsonl"
            extra = root / "extra.jsonl"
            self._synthetic_generations(final)
            extra.write_text("", encoding="utf-8")
            plain = bh.build(root / "plain", "t", final, extra, only_cases=("CA-004",))
            with_json = bh.build(
                root / "with-json",
                "t",
                final,
                extra,
                only_cases=("CA-004",),
                json_out=root / "review",
            )
            self.assertEqual(self._sha256(Path(plain["html"])), self._sha256(Path(with_json["html"])))
            self.assertEqual(self._sha256(Path(plain["key"])), self._sha256(Path(with_json["key"])))

    def test_generated_packet_hides_models_and_judge(self):
        res = Path(bh.RESULTS_DIR)
        final, extra = res / "phase87-final-generations.jsonl", res / "phase88-generations.jsonl"
        if not (final.exists() and extra.exists()):
            self.skipTest("data generasi lokal tidak ada")
        with tempfile.TemporaryDirectory() as tmp:
            out = bh.build(Path(tmp), "t", final, extra)
            page = Path(out["html"]).read_text(encoding="utf-8").lower()
            for banned in ("gemini", "flash-lite", "claude", "judge", "deterministic", "critical_failures"):
                self.assertNotIn(banned, page, banned)
            key = json.loads(Path(out["key"]).read_text(encoding="utf-8"))
            self.assertEqual(len(key["samples"]), out["samples"])
            self.assertEqual(len(re.findall(r"class='sample'", page)), out["samples"])
            models = {s["model"] for s in key["samples"].values()}
            self.assertEqual(len(models), 2)


class PriorityTests(unittest.TestCase):
    def test_priority_packet_has_only_priority_cases_and_stays_blind(self):
        res = Path(bh.RESULTS_DIR)
        final, extra = res / "phase87-final-generations.jsonl", res / "phase88-generations.jsonl"
        if not (final.exists() and extra.exists()):
            self.skipTest("data generasi lokal tidak ada")
        with tempfile.TemporaryDirectory() as tmp:
            out = bh.build(Path(tmp), "p", final, extra, priority_only=True)
            key = json.loads(Path(out["key"]).read_text(encoding="utf-8"))
            self.assertEqual({s["case_id"] for s in key["samples"].values()}, set(bh.PRIORITY_CASES))
            self.assertEqual((out["cases"], out["pairs"], out["samples"]), (4, 24, 48))
            page = Path(out["html"]).read_text(encoding="utf-8").lower()
            for banned in ("gemini", "flash-lite", "claude", "judge"):
                self.assertNotIn(banned, page, banned)


class Stage2Tests(unittest.TestCase):
    def test_stage2_is_disjoint_from_priority_and_complete_with_it(self):
        res = Path(bh.RESULTS_DIR)
        final, extra = res / "phase87-final-generations.jsonl", res / "phase88-generations.jsonl"
        if not (final.exists() and extra.exists()):
            self.skipTest("data generasi lokal tidak ada")
        with tempfile.TemporaryDirectory() as tmp:
            s2 = bh.build(Path(tmp), "s2", final, extra, stage2=True)
            pr = bh.build(Path(tmp), "pr", final, extra, priority_only=True)
            full = bh.build(Path(tmp), "full", final, extra)
            ids = lambda o: {c for v in o["selection"].values() for c in v}
            self.assertFalse(ids(s2) & ids(pr))
            self.assertEqual(ids(s2) | ids(pr), ids(full))
            self.assertEqual(s2["samples"] + pr["samples"], full["samples"])
            page = Path(s2["html"]).read_text(encoding="utf-8").lower()
            for banned in ("gemini", "flash-lite", "claude", "judge"):
                self.assertNotIn(banned, page, banned)


class CompareTests(unittest.TestCase):
    def _key(self):
        return {
            "packet": "p1",
            "samples": {
                "S-a": {"case_id": "C-1", "task_class": "calculation", "model": "gemini-3.1-flash-lite", "pair_id": "C-1-P1", "judge": {"dimensions": {"correctness": 5, "completeness": 5}, "critical_failures": []}},
                "S-b": {"case_id": "C-1", "task_class": "calculation", "model": "gemini-3.5-flash-lite", "pair_id": "C-1-P1", "judge": {"dimensions": {"correctness": 2, "completeness": 5}, "critical_failures": ["materially_incorrect"]}},
            },
            "pairs": {"C-1-P1": {"case_id": "C-1", "A": "S-a", "B": "S-b"}},
        }

    def _review(self, name, a_scores, b_scores, b_crit, pref):
        return {
            "packet": "p1", "reviewer": name,
            "samples": {
                "S-a": {"scores": a_scores, "na_reasons": {}, "critical": [], "evidence": ""},
                "S-b": {"scores": b_scores, "na_reasons": {}, "critical": b_crit, "evidence": "x"},
            },
            "preferences": {"C-1-P1": {"choice": pref, "reason": ""}},
        }

    def test_weighted_score_normalises_na_and_flags_core(self):
        mean, core_min = ch.weighted_score({"correctness": 5, "clarity": 3, "calculation_accuracy": "N/A"}, RUBRIC)
        weight = {d["id"]: d["weight"] for d in RUBRIC["dimensions"]}  # bobot mengikuti rubrik aktif (v1.2.0: clarity 5)
        expected = (weight["correctness"] * 5 + weight["clarity"] * 3) / (weight["correctness"] + weight["clarity"])
        self.assertAlmostEqual(mean, expected, places=3)
        self.assertEqual(core_min, 5)

    def test_pass_requires_no_critical_and_core_floor(self):
        self.assertTrue(ch.sample_pass({"correctness": 5, "completeness": 4}, [], RUBRIC))
        self.assertFalse(ch.sample_pass({"correctness": 5, "completeness": 3}, [], RUBRIC))
        self.assertFalse(ch.sample_pass({"correctness": 5, "completeness": 5}, ["materially_incorrect"], RUBRIC))

    def test_analyse_detects_disagreement_and_summarises(self):
        r1 = self._review("R1", {"correctness": 5, "completeness": 5}, {"correctness": 2, "completeness": 5}, ["materially_incorrect"], "A")
        r2 = self._review("R2", {"correctness": 5, "completeness": 5}, {"correctness": 4, "completeness": 5}, [], "A")
        out = ch.analyse(self._key(), [r1, r2], RUBRIC)
        self.assertEqual(out["samples_both_reviewed"], 2)
        self.assertEqual(len(out["adjudicate"]), 1)
        self.assertEqual(out["adjudicate"][0]["blind_id"], "S-b")
        self.assertEqual(out["summary"]["calculation"]["gemini-3.5-flash-lite"]["critical_any"], 1)
        self.assertEqual(out["summary"]["calculation"]["gemini-3.5-flash-lite"]["critical_all"], 0)
        self.assertEqual(out["preferences"]["calculation"]["wins"]["gemini-3.1-flash-lite"], 2)
        self.assertEqual(out["judge_critical_disagreements"], [])

    def test_packet_id_mismatch_and_single_reviewer_rejected(self):
        r = self._review("R1", {"correctness": 5}, {"correctness": 5}, [], "A")
        with self.assertRaises(ValueError):
            ch.analyse(self._key(), [r], RUBRIC)
        bad = dict(r, packet="other", reviewer="R2")
        with self.assertRaises(ValueError):
            ch.analyse(self._key(), [r, bad], RUBRIC)


if __name__ == "__main__":
    unittest.main()
