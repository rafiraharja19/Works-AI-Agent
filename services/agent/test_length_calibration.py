"""Tes kalibrasi panjang Phase 230 / RULE-003 (tanpa jaringan): negasi ringkas dan istilah rinci;
check target kedalaman sengaja tidak ada.

Jalankan dari Backend/ai: GEMINI_API_KEY=x python -m unittest test_length_calibration
"""

import json
import os
from pathlib import Path
import unittest
from unittest import mock

from explicit_limits import ExplicitLimits
from response_planner import _DERIVATION_STEPS_CHECK, build_response_plan
import rollout
from schemas import ResponsePlan, RouteResult


_LENGTH_CHECK_PREFIX = "The user explicitly asked for an in-depth explanation:"
_ADDITIONAL_DETAILED_MESSAGES = (
    "Beri uraian panjang tentang fotosintesis.",
    "Beri penjelasan panjang tentang fotosintesis.",
    "Jelaskan fotosintesis panjang lebar.",
    "Beri penjelasan komprehensif tentang fotosintesis.",
    "Beri penjelasan terperinci tentang fotosintesis.",
    "Jelaskan fotosintesis dengan rinci.",
)


def _plan(message: str, *, complexity: str = "LOW") -> ResponsePlan:
    route = RouteResult(
        intent="general", complexity=complexity, needs_tasKU_data=False, model="m"
    )
    return build_response_plan(message, route)


def _length_checks(plan: ResponsePlan) -> tuple[str, ...]:
    return tuple(
        check for check in plan.completion_checks if check.startswith(_LENGTH_CHECK_PREFIX)
    )


class LengthCalibrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        # Ambil giliran persis dari korpus; jangan membuat parafrasa kasus POL-20/POL-11.
        fixture = Path(__file__).parent / "evaluation" / "style_cases.jsonl"
        with fixture.open(encoding="utf-8") as stream:
            cases = [json.loads(line) for line in stream if line.strip()]
            cls.pol20_messages = {
                case["id"]: case["turns"][0]
                for case in cases
                if case["id"].startswith("ST-POL20-")
            }
            cls.pol11_005_message = next(
                case["turns"][0] for case in cases if case["id"] == "ST-POL11-005"
            )

    def setUp(self) -> None:
        patch = mock.patch.dict(
            os.environ,
            {
                "AI_PLANNER_LENGTH_CALIBRATION": "on",
                "AI_PLANNER_SIMPLE_FACT_V2": "on",
                "AI_PLANNER_DERIVATION_STEPS": "on",
                "AI_EXPLICIT_LIMITS": "on",
            },
        )
        patch.start()
        self.addCleanup(patch.stop)
        token = rollout._legacy_request.set(False)
        self.addCleanup(rollout._legacy_request.reset, token)

    def assert_general_length_check(self, plan: ResponsePlan) -> None:
        # Check kedalaman dicabut (review buta Codex ab230/ab230d): permintaan rinci hanya mengubah profil.
        self.assertEqual(plan.detail_profile, "detailed")
        self.assertFalse(_length_checks(plan))

    def test_brief_requests_stay_brief(self) -> None:
        for message in (
            "Jelaskan secara singkat fotosintesis",
            "Tidak usah panjang, apa itu API?",
            "Nggak usah panjang, apa itu API?",
            "Gak usah panjang, apa itu API?",
            "Ringkas bab 3 ini: 'Teks.'",
        ):
            with self.subTest(message=message):
                plan = _plan(message)
                self.assertEqual(plan.detail_profile, "brief")
                self.assertFalse(_length_checks(plan))

    def test_required_negated_brief_examples(self) -> None:
        for message, expected in (
            (
                "Saya memang meminta detail, bukan ringkasan cepat. Jelaskan cara kerja cache.",
                "detailed",
            ),
            ("Jelaskan fotosintesis, jangan terlalu singkat.", "standard"),
            ("Tolong jelaskan inflasi tanpa diringkas.", "standard"),
        ):
            with self.subTest(message=message):
                self.assertEqual(_plan(message).detail_profile, expected)

    def test_all_negators_ignore_brief_with_at_most_one_intervening_word(self) -> None:
        for negator in ("bukan", "tidak", "tak", "jangan", "tanpa", "ga", "gak", "nggak", "enggak"):
            for ending in ("ringkasan cepat", "terlalu singkat"):
                message = f"Jelaskan secara mendalam fotosintesis, {negator.upper()} {ending}."
                with self.subTest(negator=negator, ending=ending):
                    plan = _plan(message)
                    self.assertEqual(plan.detail_profile, "detailed")
                    self.assert_general_length_check(plan)

    def test_distant_or_punctuated_negator_does_not_cancel_brief(self) -> None:
        for ending in (
            "jangan sampai terlalu singkat",
            "bukan: ringkasan cepat",
            "bukannya ringkasan cepat",
        ):
            with self.subTest(ending=ending):
                plan = _plan(f"Jelaskan secara mendalam fotosintesis, {ending}.")
                self.assertEqual(plan.detail_profile, "brief")
                self.assertFalse(_length_checks(plan))

    def test_whitespace_before_brief_term_can_include_newline(self) -> None:
        plan = _plan("Jelaskan secara mendalam fotosintesis, bukan\nringkasan cepat.")
        self.assertEqual(plan.detail_profile, "detailed")
        self.assert_general_length_check(plan)

    def test_each_brief_occurrence_is_checked(self) -> None:
        for message, expected in (
            (
                "Jelaskan detail, bukan ringkasan cepat dan jangan terlalu singkat.",
                "detailed",
            ),
            ("Jelaskan detail, bukan ringkasan cepat; tetap singkat.", "brief"),
            ("Jelaskan detail secara singkat, bukan ringkasan cepat.", "brief"),
        ):
            with self.subTest(message=message):
                self.assertEqual(_plan(message).detail_profile, expected)

    def test_negation_also_applies_when_legacy_brief_terms_are_selected(self) -> None:
        with mock.patch.dict(os.environ, {"AI_PLANNER_SIMPLE_FACT_V2": "off"}):
            self.assertEqual(
                _plan("Jelaskan detail fotosintesis, bukan ringkasan cepat.").detail_profile,
                "detailed",
            )
            self.assertEqual(_plan("Jelaskan fotosintesis singkat.").detail_profile, "brief")
            self.assertEqual(_plan("Jelaskan fotosintesis seperlunya.").detail_profile, "standard")

    def test_additional_detailed_terms_select_detailed_and_length_check(self) -> None:
        for message in _ADDITIONAL_DETAILED_MESSAGES:
            with self.subTest(message=message):
                plan = _plan(message)
                self.assertEqual(plan.detail_profile, "detailed")
                self.assert_general_length_check(plan)

    def test_pol11_rincian_is_not_a_request_for_detailed_length(self) -> None:
        for value in ("on", None):
            with self.subTest(flag=value), mock.patch.dict(os.environ):
                if value is None:
                    os.environ.pop("AI_PLANNER_LENGTH_CALIBRATION", None)
                else:
                    os.environ["AI_PLANNER_LENGTH_CALIBRATION"] = value
                plan = _plan(self.pol11_005_message)
                self.assertEqual(plan.detail_profile, "standard")
                self.assertFalse(_length_checks(plan))

    def test_pol20_new_term_and_negation_cases_are_detailed(self) -> None:
        for case_id in ("ST-POL20-005", "ST-POL20-006"):
            with self.subTest(case_id=case_id):
                self.assertEqual(_plan(self.pol20_messages[case_id]).detail_profile, "detailed")

    def test_requested_pol20_cases_get_general_length_target(self) -> None:
        for case_id in (
            "ST-POL20-001", "ST-POL20-002", "ST-POL20-003", "ST-POL20-005", "ST-POL20-006"
        ):
            with self.subTest(case_id=case_id):
                plan = _plan(self.pol20_messages[case_id])
                self.assertEqual(plan.detail_profile, "detailed")
                self.assert_general_length_check(plan)

    def test_pol20_full_derivation_gets_no_extra_depth_check(self) -> None:
        plan = _plan(self.pol20_messages["ST-POL20-008"])
        self.assertEqual(plan.detail_profile, "detailed")
        self.assertIn(_DERIVATION_STEPS_CHECK, plan.completion_checks)
        self.assertFalse(_length_checks(plan))
        self.assertFalse([check for check in plan.completion_checks if "in-depth" in check])

    def test_disabled_derivation_check_uses_general_length_target(self) -> None:
        with mock.patch.dict(os.environ, {"AI_PLANNER_DERIVATION_STEPS": "off"}):
            plan = _plan(self.pol20_messages["ST-POL20-008"])
        self.assertNotIn(_DERIVATION_STEPS_CHECK, plan.completion_checks)
        self.assert_general_length_check(plan)

    def test_standard_simple_and_brief_requests_have_no_length_target(self) -> None:
        for message, expected in (
            ("Jelaskan fotosintesis", "standard"),
            ("Berapa 7 dikali 8?", "standard"),
            ("Jelaskan secara singkat dan mendalam fotosintesis.", "brief"),
        ):
            with self.subTest(message=message):
                plan = _plan(message)
                self.assertEqual(plan.detail_profile, expected)
                self.assertFalse(_length_checks(plan))

    def test_complexity_or_subquestion_count_alone_does_not_add_length_target(self) -> None:
        high = _plan("Jelaskan fotosintesis", complexity="HIGH")
        many = _plan("Apa itu fotosintesis? Bagaimana cahaya membantu? Mengapa tumbuhan menghasilkan oksigen?")
        self.assertGreaterEqual(len(many.subquestions), 3)
        for plan in (high, many):
            with self.subTest(subquestions=len(plan.subquestions)):
                self.assertEqual(plan.detail_profile, "detailed")
                self.assertFalse(_length_checks(plan))

    def test_explicit_word_or_sentence_limits_override_length_target(self) -> None:
        for suffix, expected in (
            ("maksimal 300 kata", {"max_words": 300}),
            ("maksimal 2000 kata", {"max_words": 2000}),
            ("antara 80 dan 120 kata", {"min_words": 80, "max_words": 120}),
            ("dalam dua kalimat", {"max_sentences": 2}),
        ):
            with self.subTest(suffix=suffix):
                plan = _plan(f"Jelaskan secara mendalam fotosintesis, {suffix}")
                self.assertEqual(plan.detail_profile, "detailed")
                self.assertEqual(plan.explicit_limits, expected)
                self.assertFalse(_length_checks(plan))

    def test_min_words_only_also_overrides_length_target(self) -> None:
        # Parser sekarang menghasilkan min_words lewat rentang; isolasi field ini di kontrak planner.
        with mock.patch("response_planner.parse_limits", return_value=ExplicitLimits(min_words=500)):
            plan = _plan("Jelaskan secara mendalam fotosintesis")
        self.assertEqual(plan.explicit_limits, {"min_words": 500})
        self.assertEqual(plan.detail_profile, "detailed")
        self.assertFalse(_length_checks(plan))

    def test_non_length_limits_do_not_disable_target(self) -> None:
        for suffix, expected in (
            ("dalam tiga versi", {"versions": 3}),
            ("paling banyak 4 poin", {"max_items": 4}),
        ):
            with self.subTest(suffix=suffix):
                plan = _plan(f"Jelaskan secara mendalam fotosintesis, {suffix}")
                self.assertEqual(plan.explicit_limits, expected)
                self.assert_general_length_check(plan)

    def test_length_calibration_is_enabled_by_default(self) -> None:
        with mock.patch.dict(os.environ):
            os.environ.pop("AI_PLANNER_LENGTH_CALIBRATION", None)
            for case_id in ("ST-POL20-005", "ST-POL20-006"):
                with self.subTest(case_id=case_id):
                    plan = _plan(self.pol20_messages[case_id])
                    self.assertEqual(plan.detail_profile, "detailed")
                    self.assert_general_length_check(plan)

    def test_all_false_flag_values_restore_legacy_profiles_and_remove_targets(self) -> None:
        expected_profiles = {
            "ST-POL20-001": "detailed",
            "ST-POL20-002": "detailed",
            "ST-POL20-003": "detailed",
            "ST-POL20-005": "standard",
            "ST-POL20-006": "brief",
            "ST-POL20-008": "detailed",
        }
        for value in ("0", "false", "no", "off", " FALSE "):
            with mock.patch.dict(os.environ, {"AI_PLANNER_LENGTH_CALIBRATION": value}):
                for case_id, expected in expected_profiles.items():
                    with self.subTest(flag=value, case_id=case_id):
                        plan = _plan(self.pol20_messages[case_id])
                        self.assertEqual(plan.detail_profile, expected)
                        self.assertFalse(_length_checks(plan))
                for message in _ADDITIONAL_DETAILED_MESSAGES:
                    with self.subTest(flag=value, message=message):
                        plan = _plan(message)
                        self.assertEqual(plan.detail_profile, "standard")
                        self.assertFalse(_length_checks(plan))
                for message in (
                    "Jelaskan fotosintesis, jangan terlalu singkat.",
                    "Tolong jelaskan inflasi tanpa diringkas.",
                    "Tidak usah panjang, apa itu API?",
                ):
                    with self.subTest(flag=value, message=message):
                        self.assertEqual(_plan(message).detail_profile, "brief")


_depth_legacy_patch = mock.patch.dict(os.environ, {"AI_DEPTH_POLICY": "legacy"})


def setUpModule():
    # Historical policy assertions remain a rollback contract; rich has its own matrix.
    _depth_legacy_patch.start()


def tearDownModule():
    _depth_legacy_patch.stop()


if __name__ == "__main__":
    unittest.main()
