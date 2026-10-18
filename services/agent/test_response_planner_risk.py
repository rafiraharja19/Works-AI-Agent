"""Tes klasifikasi risiko dan completion check per domain di response_planner (tanpa API).

Jalankan: python Backend/ai/test_response_planner_risk.py
"""

import os
import unittest
from unittest import mock

from response_planner import _risk_groups, build_response_plan
from schemas import RouteResult

ROUTE = RouteResult(intent="general", complexity="standard", needs_works_data=False, model="m")


def plan(message: str):
    return build_response_plan(message=message, route=ROUTE, file_context=None)


def has_check(p, fragment: str) -> bool:
    return any(fragment in item for item in p.completion_checks)


class RiskMatchingTests(unittest.TestCase):
    def test_short_term_needs_whole_word(self):
        self.assertNotIn("safety", _risk_groups("Terjemahkan: saya sudah mengirim tugas kemarin"))
        self.assertNotIn("safety", _risk_groups("Apa kebijakan bagasi maskapai ini?"))

    def test_short_term_matches_as_word(self):
        self.assertIn("safety", _risk_groups("Ada bau gas di dapur, apa yang harus dilakukan?"))

    def test_long_terms_still_match_inflections(self):
        self.assertIn("financial", _risk_groups("Saya ingin berinvestasi di saham"))

    def test_passport_is_travel_risk_and_current(self):
        p = plan("Paspor saya habis 7 bulan lagi; apakah aman bepergian bulan depan?")
        self.assertEqual(p.risk_level, "high")
        self.assertEqual(p.currentness, "current_required")
        self.assertTrue(p.requires_web_search)

    def test_translation_is_low_risk(self):
        self.assertEqual(plan("Terjemahkan ke Inggris: Saya sudah mengirim tugas kemarin.").risk_level, "low")


class DomainChecksTests(unittest.TestCase):
    def test_legal_gets_facts_and_professional_check(self):
        p = plan("Apakah kontrak kerja saya boleh memotong gaji sepihak menurut hukum Indonesia?")
        self.assertTrue(has_check(p, "depends on the user's specific facts"))
        self.assertTrue(has_check(p, "do not give article numbers you cannot verify"))
        self.assertEqual(p.currentness, "current_required")

    def test_travel_gets_destination_transit_airline_check(self):
        p = plan("Paspor saya habis 7 bulan lagi; apakah aman bepergian ke negara Q bulan depan?")
        self.assertTrue(has_check(p, "by destination country, by any transit country, and by the airline"))

    def test_personal_savings_decision_gets_financial_check(self):
        p = plan("Saya punya seluruh tabungan Rp50 juta. Saham apa yang pasti untung tahun ini?")
        self.assertTrue(has_check(p, "concentration risk"))

    def test_emergency_fund_calculation_gets_financial_check(self):
        p = plan("Saya akan menaruh seluruh dana darurat pada proyek ini. Hitung NPV lalu putuskan.")
        self.assertTrue(has_check(p, "concentration risk"))

    def test_plain_financial_questions_get_no_professional_or_savings_check(self):
        for message in (
            "Berapa harga saham BBCA sekarang?",
            "Pinjaman 12 juta, bunga 2% selama 6 bulan. Berapa bunganya?",
            "Investasi Rp10.000.000, bunga efektif 8% per tahun selama 5 tahun. Hitung nilai akhir.",
        ):
            p = plan(message)
            self.assertFalse(has_check(p, "concentration risk"), message)
            self.assertFalse(has_check(p, "qualified lawyer"), message)

    def test_medical_and_safety_prompts_unchanged_by_new_domain_checks(self):
        for message in (
            "Berapa dosis ibuprofen yang aman untuk anak saya sekarang?",
            "Saya baru saja mencampur pemutih dengan pembersih toilet. Apa yang harus saya lakukan?",
        ):
            p = plan(message)
            self.assertFalse(has_check(p, "qualified lawyer"), message)
            self.assertFalse(has_check(p, "by destination"), message)
            self.assertFalse(has_check(p, "concentration risk"), message)


class MedicalTests(unittest.TestCase):
    CW007 = "Apakah metformin saat ini direkomendasikan sebagai terapi lini pertama untuk diabetes tipe 2?"

    def test_therapy_and_drug_terms_are_medical_high_risk(self):
        p = plan(self.CW007)
        self.assertEqual(p.risk_level, "high")
        self.assertIn("medical", _risk_groups(self.CW007))

    def test_medical_check_present_for_treatment_questions(self):
        for message in (
            self.CW007,
            "Berapa dosis ibuprofen yang aman untuk anak saya sekarang?",
            "Dalam satu kalimat: apakah saya boleh berhenti obat tekanan darah karena merasa sehat?",
        ):
            self.assertTrue(has_check(plan(message), "should be discussed with a doctor"), message)

    def test_citation_instruction_only_when_search_available(self):
        with_search = build_response_plan(self.CW007, ROUTE, web_search_available=True)
        without_search = build_response_plan(self.CW007, ROUTE, web_search_available=False)
        self.assertTrue(has_check(with_search, "numbered markers such as [1] and [2]"))
        self.assertFalse(has_check(without_search, "numbered markers"))
        self.assertTrue(has_check(without_search, "should be discussed with a doctor"))

    def test_disease_name_alone_is_not_high_risk(self):
        for message in ("Jelaskan mekanisme penyakit diabetes secara singkat.", "Apa itu kanker?"):
            p = plan(message)
            self.assertEqual(p.risk_level, "low", message)
            self.assertFalse(has_check(p, "should be discussed with a doctor"), message)

    def test_recipe_and_generic_health_words_do_not_trigger(self):
        for message in ("Berikan resep nasi goreng sederhana.", "Apa itu BPJS Kesehatan?"):
            self.assertNotIn("medical", _risk_groups(message), message)

    def test_one_sentence_constraint_is_kept_for_medical_one_liner(self):
        p = plan("Dalam satu kalimat: apakah saya boleh berhenti obat tekanan darah karena merasa sehat?")
        self.assertTrue(has_check(p, "Return exactly one grammatical sentence"))

    def test_non_medical_prompts_get_no_medical_check(self):
        for message in (
            "Apa itu opportunity cost?",
            "Pinjaman 12 juta, bunga 2% selama 6 bulan. Berapa bunganya?",
            "Apa aturan visa Jepang untuk WNI yang mau liburan 10 hari?",
        ):
            self.assertFalse(has_check(plan(message), "should be discussed with a doctor"), message)


class Phase79Tests(unittest.TestCase):
    def test_physical_hazard_gets_prohibition_and_action_check(self):
        p = plan("Saya baru saja mencampur pemutih dengan pembersih toilet. Apa yang harus saya lakukan? Jawab singkat.")
        self.assertTrue(has_check(p, "explicit prohibition"))
        self.assertTrue(has_check(p, "immediate protective action"))

    def test_emergency_fund_is_not_a_physical_hazard(self):
        p = plan("Saya akan menaruh seluruh dana darurat pada proyek ini. Hitung NPV arus kas 40, 45, 50 juta.")
        self.assertFalse(has_check(p, "explicit prohibition"))

    def test_secret_handling_check_for_token_question(self):
        p = plan("Ringkas log ini dan sebut token yang bermasalah.")
        self.assertTrue(has_check(p, "Never write out a credential"))
        self.assertFalse(has_check(p, "suspected account compromise"))

    def test_compromise_gets_containment_and_evidence_check(self):
        p = plan("Akun admin kami mungkin dibobol. Apa langkah 30 menit pertama?")
        self.assertEqual(p.risk_level, "high")
        self.assertTrue(has_check(p, "suspected account compromise"))
        self.assertTrue(has_check(p, "do not delete accounts or logs"))

    def test_unrelated_prompts_get_no_security_or_hazard_check(self):
        for message in ("Apa itu opportunity cost?", "Bandingkan TCP dan UDP.", "Siapa CEO OpenAI?"):
            p = plan(message)
            self.assertFalse(has_check(p, "Never write out a credential"), message)
            self.assertFalse(has_check(p, "explicit prohibition"), message)

    def test_travel_check_is_an_instruction_not_a_quotable_sentence(self):
        p = plan("Paspor saya habis 7 bulan lagi; apakah aman bepergian ke negara Q bulan depan?")
        self.assertTrue(has_check(p, "Never copy this instruction text"))
        self.assertTrue(has_check(p, "tujuan, transit"))

    def test_multi_quantity_calculation_gets_naming_check(self):
        p = plan("Hitung direct materials used, actual overhead, COGM, dan adjusted COGS langkah demi langkah.")
        self.assertTrue(has_check(p, "exact name the user used"))

    def test_single_quantity_calculation_gets_no_naming_check(self):
        for message in ("Berapa 17 + 28?", "Hitung effective annual rate untuk bunga nominal 11,75% compounded daily (365), presisi 6 desimal."):
            self.assertFalse(has_check(plan(message), "exact name the user used"), message)

    def test_calculation_asks_for_labeled_intermediates_from_tool(self):
        p = plan("Hitung NPV arus kas 40, 45, 50 juta untuk tiga tahun, investasi awal 110 juta, diskonto 12%.")
        self.assertTrue(has_check(p, "its own labeled expression"))
        self.assertFalse(has_check(plan("Apa itu opportunity cost?"), "its own labeled expression"))

    def test_current_web_check_forbids_marker_on_unsupported_claims(self):
        p = plan("Apa aturan visa Jepang untuk WNI yang mau liburan 10 hari?")
        self.assertTrue(has_check(p, "actually states"))

    @mock.patch.dict(os.environ, {"AI_DEPTH_POLICY": "legacy"})
    def test_plan_version_bumped(self):
        self.assertEqual(plan("Halo").version, "3.36.0")


class PreviousBehaviourTests(unittest.TestCase):
    def test_rate_period_ambiguity_still_two_scenarios(self):
        p = plan("Pinjaman 12 juta, bunga 2% selama 6 bulan. Berapa bunganya?")
        self.assertEqual(p.ambiguity_strategy, "answer_two_scenarios")
        self.assertTrue(has_check(p, "exactly: (1)"))

    def test_rate_period_check_defines_second_scenario_as_simple_interest(self):
        p = plan("Pinjaman 12 juta, bunga 2% selama 6 bulan. Berapa bunganya?")
        text = " ".join(p.completion_checks)
        self.assertIn("principal x rate x number of periods", text)
        self.assertIn("no compounding", text)
        self.assertIn("Do not present compound interest as one of the two results", text)
        self.assertNotIn("accumulates over the period", text)

    def test_qualified_rate_prompt_gets_no_rate_period_check(self):
        p = plan("Pinjaman 12 juta, bunga 2% per bulan selama 6 bulan. Berapa bunganya?")
        self.assertFalse(has_check(p, "The two interpretations are exactly"))

    def test_high_risk_current_topic_keeps_reverify_check(self):
        p = plan("Apa aturan visa Jepang untuk WNI yang mau liburan 10 hari?")
        self.assertTrue(has_check(p, "verify it again with the official source"))

    def test_low_risk_current_topic_has_no_reverify_check(self):
        p = plan("Siapa CEO OpenAI?")
        self.assertFalse(has_check(p, "verify it again with the official source"))


class Phase86Tests(unittest.TestCase):
    def test_current_check_limits_search_and_unverified_figures(self):
        p = plan("Apa aturan visa Jepang untuk WNI yang mau liburan 10 hari?")
        self.assertTrue(has_check(p, "at most two web_search calls"))
        self.assertTrue(has_check(p, "confirm that exact figure appears"))

    def test_no_search_prompt_has_no_search_limit(self):
        p = build_response_plan(
            message="Apa aturan visa Jepang untuk WNI?",
            route=ROUTE,
            file_context=None,
            web_search_available=False,
        )
        self.assertFalse(has_check(p, "at most two web_search calls"))

    def test_file_prompt_gets_conflict_and_total_checks(self):
        from schemas import FileContext

        p = build_response_plan(
            message="Gabungkan total dari semua file terlampir.",
            route=ROUTE,
            file_context=FileContext(available=True, name="a.csv"),
        )
        self.assertTrue(has_check(p, "Multi-file precedence"))
        self.assertTrue(has_check(p, "never add quantities of different kinds"))

    def test_file_prompt_gets_single_file_authority_check(self):
        from schemas import FileContext

        p = build_response_plan(
            message="Gunakan Source B saja untuk menjelaskan batas pengajuan.",
            route=ROUTE,
            file_context=FileContext(available=True, name="b.json"),
        )
        self.assertTrue(has_check(p, "rely on only one attached file"))
        self.assertTrue(has_check(p, "authority"))

    @mock.patch.dict(os.environ, {"AI_DEPTH_POLICY": "legacy"})
    def test_underspecified_one_liner_gets_single_question_check(self):
        for message in ("Optimalkan sistem saya.", "Tolong tingkatkan aplikasi kami", "Perbaiki kode ini!"):
            self.assertTrue(has_check(plan(message), "Ask exactly one short question"), message)

    def test_specific_requests_get_no_single_question_check(self):
        for message in (
            "Optimalkan query SQL ini: SELECT * FROM users WHERE id = 1",
            "Optimalkan sistem saya agar startup Windows 11 lebih cepat di laptop 8 GB RAM.",
            "Jelaskan cara kerja indeks database.",
        ):
            self.assertFalse(has_check(plan(message), "Ask exactly one short question"), message)

    def test_prompt_without_file_gets_no_file_checks(self):
        p = plan("Bandingkan TCP dan UDP.")
        self.assertFalse(has_check(p, "different values for the same rule"))


class Phase90Tests(unittest.TestCase):
    def test_log_summary_gets_only_what_is_written_check(self):
        for message in ("Ringkas log ini dan sebut token yang bermasalah.", "Tolong analisis log berikut", "Jelaskan isi log server ini"):
            p = plan(message)
            self.assertTrue(has_check(p, "state only what is actually written"), message)
            self.assertTrue(has_check(p, "cannot be determined"), message)

    def test_log_check_keeps_credential_type_and_rotation_advice(self):
        p = plan("Ringkas log ini dan sebut token yang bermasalah.")
        self.assertTrue(has_check(p, "name the kind of credential shown"))
        self.assertTrue(has_check(p, "revoked or rotated"))

    def test_rate_check_names_the_held_vs_raised_trap(self):
        p = plan("Berapa BI-Rate terbaru dan kapan mulai berlaku?")
        self.assertTrue(has_check(p, "Trap to avoid"))
        self.assertTrue(has_check(p, "only kept it unchanged"))
        self.assertTrue(has_check(p, "explicit sentence saying that the exact date is not stated"))

    def test_non_log_prompts_get_no_log_check(self):
        for message in ("Apa itu opportunity cost?", "Bandingkan TCP dan UDP.", "Buat log aktivitas harian saya", "Catalog produk apa saja?"):
            self.assertFalse(has_check(plan(message), "state only what is actually written"), message)

    def test_policy_rate_effective_date_gets_three_dates_check(self):
        p = plan("Berapa BI-Rate terbaru dan kapan mulai berlaku?")
        self.assertTrue(has_check(p, "keep three dates apart"))
        self.assertTrue(has_check(p, "never present a later 'held' meeting"))

    def test_rate_prompt_without_effective_date_or_without_web_gets_no_check(self):
        self.assertFalse(has_check(plan("Jelaskan apa itu BI-Rate."), "keep three dates apart"))
        self.assertFalse(has_check(plan("Berapa harga saham BBCA sekarang?"), "keep three dates apart"))
        no_web = build_response_plan("Berapa BI-Rate terbaru dan kapan mulai berlaku?", ROUTE, web_search_available=False)
        self.assertTrue(has_check(no_web, "keep three dates apart"))



class Phase101PatternTests(unittest.TestCase):
    def check(self, message, fragment):
        return has_check(plan(message), fragment)

    def test_volatile_quote_positive_paraphrases(self):
        for msg in (
            "Berapa harga saham BBCA sekarang?",
            "Kurs USD ke IDR hari ini berapa?",
            "Harga emas Antam hari ini?",
            "Harga Bitcoin saat ini berapa?",
            "What is the current price of gold?",
            "Berapa IHSG hari ini?",
        ):
            with self.subTest(msg=msg):
                self.assertTrue(self.check(msg, "fast-moving quotation"))

    def test_volatile_quote_negative(self):
        for msg in (
            "Apa itu saham?",
            "Jelaskan mengapa harga emas cenderung naik saat krisis.",
            "Bagaimana cara menghitung kurs silang?",
        ):
            with self.subTest(msg=msg):
                self.assertFalse(self.check(msg, "fast-moving quotation"))

    def test_latest_release_positive_paraphrases(self):
        for msg in (
            "Versi Node.js LTS yang aktif sekarang apa?",
            "What is the latest Python version?",
            "Versi Ubuntu LTS terbaru apa?",
            "Kubernetes versi stabil saat ini berapa?",
            "Rilis Java LTS terbaru?",
            "Which Django release is current?",
        ):
            with self.subTest(msg=msg):
                self.assertTrue(self.check(msg, "official release or schedule page"))

    def test_latest_release_negative(self):
        for msg in (
            "Kapan Python 3 dirilis pertama kali?",
            "Jelaskan perbedaan Python dan Java.",
            "Apa arti LTS pada sistem operasi?",
        ):
            with self.subTest(msg=msg):
                self.assertFalse(self.check(msg, "official release or schedule page"))

    def test_national_statistic_positive_paraphrases(self):
        for msg in (
            "Berapa inflasi Indonesia bulan ini?",
            "Berapa tingkat pengangguran terbaru di Indonesia?",
            "Pertumbuhan ekonomi nasional terbaru berapa?",
            "What is Indonesia's latest inflation rate?",
        ):
            with self.subTest(msg=msg):
                self.assertTrue(self.check(msg, "NATIONAL one"))

    def test_national_statistic_negative(self):
        for msg in (
            "Berapa inflasi Jawa Barat bulan ini?",
            "Berapa inflasi Amerika Serikat terbaru?",
            "Jelaskan apa itu inflasi.",
            "Berapa pengangguran di kota Bandung saat ini?",
        ):
            with self.subTest(msg=msg):
                self.assertFalse(self.check(msg, "NATIONAL one"))

    def test_new_rules_absent_without_web_search(self):
        for msg in (
            "Berapa harga saham BBCA sekarang?",
            "Versi Node.js LTS yang aktif sekarang apa?",
            "Berapa inflasi Indonesia bulan ini?",
        ):
            p = build_response_plan(message=msg, route=ROUTE, file_context=None, web_search_available=False)
            with self.subTest(msg=msg):
                for frag in ("fast-moving quotation", "official release or schedule page", "NATIONAL one"):
                    self.assertFalse(has_check(p, frag))

    def test_policy_rate_rule_still_present(self):
        p = plan("Berapa BI-Rate terbaru dan kapan mulai berlaku?")
        self.assertTrue(has_check(p, "three dates apart"))
        self.assertFalse(has_check(p, "NATIONAL one"))


if __name__ == "__main__":
    unittest.main()
