"""Tes matriks routing berbasis profil tugas (tanpa jaringan).

Jalankan: python -m unittest test_routing_matrix (dari Backend/ai)
"""

import json
import os
import unittest
from pathlib import Path
from unittest import mock

import model_registry as reg
from router import classify_message

CASES_PATH = Path(__file__).resolve().parent / "evaluation" / "cases.jsonl"

# (pesan, has_file, file_count, kelas, model, profil)
MATRIX = [
    # short-complex: pendek tetapi kompleks tidak boleh dianggap sederhana
    ("Bandingkan TCP dan UDP", False, 0, "complex_stable", reg.MODEL_31, "deep"),
    # long-simple: panjang teks saja tidak membuat kompleks
    ("Apa itu opportunity cost dalam ekonomi yang sering dibahas di kelas pengantar mikroekonomi dan pengambilan keputusan sehari-hari?",
     False, 0, "simple_stable", reg.MODEL_31, "standard"),  # Phase 144: default lengkap berlapis, bukan compact
    # high-risk
    ("Berapa dosis paracetamol untuk anak 5 tahun?", False, 0, "high_risk", reg.MODEL_35, "standard"),
    # current
    ("Siapa CEO OpenAI sekarang?", False, 0, "current_web", reg.MODEL_35, "standard"),
    # file
    ("Ringkas file ini", True, 1, "file_extraction", reg.MODEL_31, "compact"),
    # calculation
    ("Hitung 15% dari 240 ribu ditambah 12 ribu", False, 0, "calculation", reg.MODEL_31, "standard"),
    # explicit brief / explicit detail
    ("Jelaskan inflasi dalam satu kalimat saja.", False, 0, "simple_stable", reg.MODEL_31, "compact"),
    ("Jelaskan teori permainan secara mendalam", False, 0, "complex_stable", reg.MODEL_31, "deep"),
    # multi-file
    ("Bandingkan aturan pada dua file ini", True, 2, "multi_source_ambiguity", reg.MODEL_35, "deep"),
    ("Analisis file ini secara rinci", True, 1, "file_extraction", reg.MODEL_31, "deep"),
    # ambiguitas
    ("Optimalkan sistem saya.", False, 0, "multi_source_ambiguity", reg.MODEL_35, "standard"),
    # dokumen
    ("Buatkan dokumen Word SOP onboarding karyawan", False, 0, "long_format_artifact", reg.MODEL_35, "deep"),
    # data Works
    ("Apa agenda saya besok?", False, 0, "works_data", reg.MODEL_31, "standard"),
]


class RoutingMatrixTests(unittest.TestCase):
    def test_matrix(self):
        for message, has_file, count, cls, model, profile in MATRIX:
            with self.subTest(message=message):
                route = classify_message(message, has_file=has_file, file_count=count)
                self.assertEqual(route.task_class, cls, route.route_reason)
                self.assertEqual(route.model, model)
                self.assertEqual(route.response_profile, profile)
                self.assertEqual(route.routing_mode, "registry")
                self.assertEqual(
                    route.max_output_tokens, reg.output_budget(profile, model)
                )
                self.assertTrue(route.route_reason)

    def test_length_alone_does_not_decide_model(self):
        short = classify_message("Apa itu inflasi?")
        long_simple = classify_message(
            "Apa itu inflasi dan bagaimana pengertian dasarnya dalam ekonomi yang sering dibahas orang banyak "
            "di media sosial maupun di buku pelajaran sekolah menengah"
        )
        self.assertEqual(short.task_class, long_simple.task_class)
        self.assertEqual(short.model, long_simple.model)

    def test_high_risk_never_compact(self):
        for message in ("Dosis ibuprofen singkat saja", "Ringkas: cara memakai pemutih dengan aman"):
            route = classify_message(message)
            self.assertEqual(route.task_class, "high_risk")
            self.assertNotEqual(route.response_profile, "compact")

    def test_calculation_over_file_uses_intersection_model(self):
        route = classify_message("Dari file ini hitung total revenue tiap bulan", has_file=True, file_count=1)
        self.assertEqual(route.task_class, "calculation")
        self.assertEqual(route.model, reg.MODEL_31)

    def test_fallback_is_single_alternative(self):
        for message, has_file, count, *_ in MATRIX:
            route = classify_message(message, has_file=has_file, file_count=count)
            self.assertIn(route.fallback_model, {None, reg.MODEL_31, reg.MODEL_35})
            self.assertNotEqual(route.fallback_model, route.model)

    def test_legacy_mode_restores_length_routing(self):
        long_text = " ".join(["kata"] * 40)
        with mock.patch.dict(os.environ, {reg.ROUTING_MODE_ENV: "legacy"}):
            route = classify_message(long_text)
        self.assertEqual(route.routing_mode, "legacy")
        self.assertEqual(route.model, reg.MODEL_35)
        self.assertIsNone(route.max_output_tokens)
        self.assertEqual(route.fallback_model, reg.MODEL_31)
        with mock.patch.dict(os.environ, {reg.ROUTING_MODE_ENV: "legacy"}):
            self.assertEqual(classify_message("Halo").model, reg.MODEL_31)


class Phase4RegressionSubsetTests(unittest.TestCase):
    """Routing produksi tidak boleh menyimpang dari keputusan Phase 4 yang disetujui:
    untuk kelas yang punya model layak terbatas, model hasil routing harus layak untuk kelas benchmark kasus."""

    ELIGIBLE = {
        "calculation": {reg.MODEL_31},
        "multi_source_ambiguity": {reg.MODEL_35},
    }
    # Deviasi yang diketahui dan dibenarkan (kasus benchmark bertanda kelas AM tetapi berupa soal persentase murni;
    # kelas calculation memakai 3.1 dan 3.1 lulus semua sampel AM-001 pada review Phase 103).
    KNOWN_DEVIATIONS = {"AM-001", "AM-008"}
    # AM-008 berupa kasus berkas bertanda kelas AM; router memasukkannya ke file_extraction, yang sejak 2026-09-27 memakai 3.1
    # (3.5 ditolak Codex untuk kelas itu). Penolakan 3.1 pada AM (AM-005) berkaitan bulan rilis web, bukan berkas.

    def test_benchmark_cases_route_to_eligible_models(self):
        unexpected = []
        for line in CASES_PATH.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            case = json.loads(line)
            files = len(case.get("files", []))
            route = classify_message(case["prompt"], has_file=files > 0, file_count=files)
            eligible = self.ELIGIBLE.get(case["task_class"])
            if eligible and route.model not in eligible and case["id"] not in self.KNOWN_DEVIATIONS:
                unexpected.append((case["id"], route.task_class, route.model))
        self.assertEqual(unexpected, [])

    def test_all_benchmark_routes_use_registered_models_and_budgets(self):
        for line in CASES_PATH.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            case = json.loads(line)
            files = len(case.get("files", []))
            route = classify_message(case["prompt"], has_file=files > 0, file_count=files)
            self.assertIn(route.model, reg.MODELS)
            self.assertLessEqual(route.max_output_tokens, reg.MODELS[route.model].max_output_tokens)


class TelemetryRoutingTests(unittest.TestCase):
    def test_telemetry_records_route_reason_profile_and_prompt_hash(self):
        from response_telemetry import ResponseTelemetry

        route = classify_message("Siapa CEO OpenAI sekarang?")
        telemetry = ResponseTelemetry(enabled=True)
        telemetry.record_route(route)
        telemetry.record_prompt("system prompt", [{"role": "user", "text": "x"}])
        payload = telemetry.to_payload()
        self.assertEqual(payload["routing"]["task_class"], "current_web")
        self.assertEqual(payload["routing"]["mode"], "registry")
        self.assertEqual(payload["routing"]["response_profile"], route.response_profile)
        self.assertEqual(payload["routing"]["max_output_tokens"], route.max_output_tokens)
        self.assertEqual(payload["routing"]["fallback_model"], route.fallback_model)
        self.assertRegex(payload["prompt"]["system_instruction_sha256"], r"^[0-9a-f]{16}$")
        self.assertEqual(payload["requested_model"], route.model)


if __name__ == "__main__":
    unittest.main()
