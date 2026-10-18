from __future__ import annotations

import copy
import io
import json
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

import audit_codex_review as acr
import run_codex_review as rcr


def make_rubric() -> dict:
    return {
        "score_scale": [1, 2, 3, 4, 5],
        "dimensions": [
            {"id": "correctness", "label": "Kebenaran", "weight": 60, "core": True},
            {"id": "clarity", "label": "Kejelasan", "weight": 40, "core": False},
        ],
        "critical_failure_types": ["materially_incorrect", "fabricated_source_or_citation"],
        "pass_policy": {
            "minimum_weighted_score": 4.0,
            "minimum_core_dimension_score": 4,
            "critical_failures_allowed": 0,
        },
    }


def make_packet(pair_count: int = 1) -> dict:
    pairs = []
    for index in range(1, pair_count + 1):
        pairs.append(
            {
                "pair_id": f"P{index}",
                "A": {"blind_id": f"S{index}-A", "response": "Jawaban A"},
                "B": {"blind_id": f"S{index}-B", "response": "Jawaban B"},
            }
        )
    return {
        "packet": "paket-uji",
        "rubric": make_rubric(),
        "cases": [
            {
                "case_id": "C1",
                "prompt": "Uji",
                "expected_behaviors": [],
                "risk": {},
                "evidence": {"file_fixtures": [], "web_searches": [], "page_extracts": [], "conversation_context": {}},
                "pairs": pairs,
            }
        ],
    }


def make_review(packet: dict, reviewer: str = "R1", choices: list[str] | None = None) -> dict:
    index = acr.packet_index(packet)
    if choices is None:
        choices = ["A" if i % 2 == 0 else "B" for i in range(len(index["pairs"]))]
    return {
        "packet": packet["packet"],
        "reviewer": reviewer,
        "exported_at": "2026-09-25T00:00:00Z",
        "samples": {
            blind_id: {
                "scores": {"correctness": 5, "clarity": 5},
                "na_reasons": {},
                "critical": [],
                "evidence": "",
            }
            for blind_id in index["samples"]
        },
        "preferences": {
            pair_id: {"choice": choice, "reason": "Jawaban lebih tepat dan lengkap."}
            for pair_id, choice in zip(index["pairs"], choices)
        },
    }


def findings(result: dict, code: str, severity: str | None = None) -> list[dict]:
    return [
        item
        for item in result["findings"]
        if item["code"] == code and (severity is None or item["severity"] == severity)
    ]


class SchemaEvidenceLeakPositionTests(unittest.TestCase):
    def test_schema_accepts_complete_export_and_rejects_bad_values(self):
        packet = make_packet()
        valid = make_review(packet)
        result = acr.audit(packet, [valid])
        self.assertEqual(findings(result, "SCHEMA"), [])

        bad = copy.deepcopy(valid)
        del bad["samples"]["S1-B"]
        bad["samples"]["S1-A"]["scores"]["correctness"] = 3.5
        bad["samples"]["S1-A"]["scores"]["clarity"] = "N/A"
        bad["preferences"]["P1"]["choice"] = "KANAN"
        result = acr.audit(packet, [bad])
        messages = " ".join(item["message"] for item in findings(result, "SCHEMA", "ERROR"))
        self.assertIn("Sampel wajib", messages)
        self.assertIn("bilangan bulat", messages)
        self.assertIn("N/A", messages)
        self.assertIn("A, B, atau TIE", messages)

    def test_evidence_requires_length_and_critical_quote_or_url(self):
        packet = make_packet()
        bad = make_review(packet)
        bad_sample = bad["samples"]["S1-A"]
        bad_sample["scores"]["correctness"] = 2
        bad_sample["critical"] = ["materially_incorrect"]
        bad_sample["evidence"] = "Respons keliru tanpa rincian."
        result = acr.audit(packet, [bad])
        self.assertTrue(findings(result, "EVIDENCE", "ERROR"))
        self.assertTrue(findings(result, "EVIDENCE", "WARN"))

        good = make_review(packet)
        good_sample = good["samples"]["S1-A"]
        good_sample["scores"]["correctness"] = 2
        good_sample["critical"] = ["materially_incorrect"]
        good_sample["evidence"] = 'Respons menyatakan "dua tambah dua adalah lima", bertentangan dengan aritmetika dasar.'
        result = acr.audit(packet, [good])
        self.assertEqual(findings(result, "EVIDENCE"), [])

    def test_leak_detected_only_for_model_identity(self):
        packet = make_packet()
        bad = make_review(packet)
        bad["samples"]["S1-A"]["evidence"] = "Gaya Gemini tampak pada respons ini."
        bad["preferences"]["P1"]["reason"] = "Model A milik OpenAI sehingga dipilih."
        result = acr.audit(packet, [bad])
        self.assertEqual(len(findings(result, "LEAK", "ERROR")), 2)

        safe = make_review(packet)
        safe["samples"]["S1-A"]["evidence"] = "Respons A menjawab angka yang diminta secara langsung."
        safe["preferences"]["P1"]["reason"] = "A lebih lengkap berdasarkan isi jawaban."
        self.assertEqual(findings(acr.audit(packet, [safe]), "LEAK"), [])

    def test_position_warns_above_threshold_but_not_at_balanced_result(self):
        packet = make_packet(8)
        biased = make_review(packet, choices=["A"] * 7 + ["B"])
        result = acr.audit(packet, [biased])
        self.assertEqual(len(findings(result, "POSITION", "WARN")), 1)
        self.assertEqual(result["position"][0]["a_share"], 0.875)

        balanced = make_review(packet, choices=["A", "B"] * 4)
        result = acr.audit(packet, [balanced])
        self.assertEqual(findings(result, "POSITION", "WARN"), [])


class AgreementCalibrationTests(unittest.TestCase):
    def test_agreement_flags_delta_and_critical_difference(self):
        packet = make_packet()
        r1 = make_review(packet, "R1")
        r2 = make_review(packet, "R2")
        same = acr.analyse_agreement(packet, [r1, r2])
        self.assertEqual(same["critical_agreement"], 1.0)
        self.assertEqual(same["adjudicate"], [])

        r2["samples"]["S1-A"]["scores"] = {"correctness": 2, "clarity": 2}
        r2["samples"]["S1-A"]["critical"] = ["materially_incorrect"]
        different = acr.analyse_agreement(packet, [r1, r2])
        row = next(item for item in different["adjudicate"] if item["blind_id"] == "S1-A")
        self.assertIn("critical berbeda", row["reasons"])
        self.assertIn("skor berbobot berbeda >= 1,0", row["reasons"])
        self.assertLess(different["critical_agreement"], 1.0)

    def test_calibration_pass_and_fail(self):
        packet = make_packet(8)
        reference = make_review(packet, "REF")
        matching = make_review(packet, "R1")
        passed = acr.analyse_calibration(packet, [matching], [reference])
        self.assertEqual(passed["status"], "PASS")
        self.assertEqual(passed["reviewers"][0]["critical_agreement"], 1.0)
        self.assertEqual(passed["reviewers"][0]["pass_agreement"], 1.0)

        mismatching = make_review(packet, "R2")
        for blind_id in list(mismatching["samples"])[:3]:
            mismatching["samples"][blind_id]["scores"] = {"correctness": 1, "clarity": 1}
            mismatching["samples"][blind_id]["critical"] = ["materially_incorrect"]
        failed = acr.analyse_calibration(packet, [mismatching], [reference])
        self.assertEqual(failed["status"], "FAIL")
        self.assertLess(failed["reviewers"][0]["critical_agreement"], 0.90)
        self.assertLess(failed["reviewers"][0]["pass_agreement"], 0.85)
        audit_result = acr.audit(packet, [mismatching], references=[reference])
        self.assertTrue(findings(audit_result, "CALIBRATION", "ERROR"))

    def test_key_summary_counts_scores_critical_and_pass(self):
        packet = make_packet()
        review = make_review(packet)
        review["samples"]["S1-B"]["scores"] = {"correctness": 2, "clarity": 4}
        review["samples"]["S1-B"]["critical"] = ["materially_incorrect"]
        key = {
            "packet": packet["packet"],
            "samples": {
                "S1-A": {"task_class": "factual", "model": "model-x"},
                "S1-B": {"task_class": "factual", "model": "model-x"},
            },
        }
        cell = acr.summarise_with_key(packet, [review], key)["factual"]["model-x"]["R1"]
        self.assertEqual(cell["samples"], 2)
        self.assertEqual(cell["critical"], 1)
        self.assertEqual(cell["pass"], 1)
        self.assertEqual(cell["mean_weighted_score"], 3.9)


class RunnerPureFunctionTests(unittest.TestCase):
    def test_prompt_and_command_are_deterministic(self):
        protocol = "Paket {PACKET_ID}; reviewer {REVIEWER_ID}; fokus {FOKUS}."
        prompt = rcr.build_prompt(protocol, "p123", "R1", "fakta")
        self.assertEqual(prompt, "Paket p123; reviewer R1; fokus fakta.")
        command = rcr.build_command(Path("work"), prompt, "gpt-5.6-sol", "high")
        self.assertEqual(command[:3], ["codex", "exec", "--approve-for-me"])
        self.assertIn("model=gpt-5.6-sol", command)
        self.assertIn("model_reasoning_effort=high", command)
        self.assertEqual(command[-1], prompt)

    def test_dry_run_does_not_invoke_codex(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            path = Path(temp_dir)
            (path / "packet.json").write_text(json.dumps({"packet": "p123"}), encoding="utf-8")
            output = io.StringIO()
            with redirect_stdout(output):
                code = rcr.main(["--packet-dir", str(path), "--reviewer", "R1", "--dry-run"])
            self.assertEqual(code, 0)
            text = output.getvalue()
            self.assertIn("codex", text)
            self.assertIn("p123", text)
            self.assertIn(rcr.FOCUS_BY_REVIEWER["R1"], text)


if __name__ == "__main__":
    unittest.main()
