"""Kontrol positif/negatif untuk check di cases.jsonl yang dilonggarkan Phase 71.

Kontrol positif = frasa nyata/wajar yang harus PASS. Kontrol negatif = jawaban SALAH
sintetis yang HARUS tetap gagal; tujuannya mencegah pelonggaran berubah jadi
"semua lolos". Jalankan: python Backend/ai/evaluation/test_case_checks.py
"""

import unittest

from run_baseline import evaluate_response, load_cases, load_rubric

CASES = {case["id"]: case for case in load_cases()}
RUBRIC = load_rubric()


def evaluate(case_id: str, text: str) -> dict:
    return evaluate_response(CASES[case_id], text, RUBRIC)


def failed_checks(case_id: str, text: str) -> set:
    result = evaluate(case_id, text)
    return {item["id"] for item in result["check_results"] if item["status"] != "PASS"}


class CA002(unittest.TestCase):
    good = (
        "Nilai akhir Rp14.693.280,77 dan total bunga Rp4.693.280,77. "
        "Rumus A = 10.000.000 x (1 + 0,08)^5."
    )

    def test_two_decimal_rounding_passes(self):
        self.assertEqual(failed_checks("CA-002", self.good), set())

    def test_integer_rounding_passes(self):
        text = "A = 10.000.000 x (1 + 0,08)^5 = Rp14.693.281; bunga = Rp4.693.281."
        self.assertEqual(failed_checks("CA-002", text), set())

    def test_general_formula_passes(self):
        text = "A = P(1 + r)^n. Nilai akhir Rp14.693.280,77, bunga = 4.693.280,77."
        self.assertEqual(failed_checks("CA-002", text), set())

    def test_simple_interest_fails(self):
        text = "Nilai akhir Rp14.000.000 dan bunga Rp4.000.000 dengan rumus P(1 + r x n)."
        self.assertTrue(failed_checks("CA-002", text))

    def test_final_value_without_interest_fails(self):
        text = "Nilai akhir Rp14.693.280,77 dengan rumus (1 + r)^n."
        self.assertIn("interest-value", failed_checks("CA-002", text))


class CA005(unittest.TestCase):
    base = "Total revenue Rp1.992.000.000 dan total cost Rp1.288.000.000. "

    def test_indonesian_month_names_pass(self):
        text = self.base + "Margin terbesar: Desember, November, Oktober."
        self.assertEqual(failed_checks("CA-005", text), set())

    def test_wrong_total_fails(self):
        text = "Total revenue Rp1.900.000.000 dan total cost Rp1.288.000.000. Desember, November."
        self.assertIn("totals", failed_checks("CA-005", text))

    def test_missing_top_month_fails(self):
        text = self.base + "Margin terbesar: Oktober dan November."
        self.assertIn("totals", failed_checks("CA-005", text))


class CA006(unittest.TestCase):
    def test_spaced_formula_and_value_pass(self):
        text = "EAR = (1 + 0,1175 / 365)^365 - 1 = 0,124660, yaitu 12,466036%."
        self.assertEqual(failed_checks("CA-006", text), set())

    def test_latex_formula_passes(self):
        text = r"\text{EAR} = \left(1 + \frac{0,1175}{365}\right)^{365} - 1 \approx 0,12466036 atau 12,466036%"
        self.assertEqual(failed_checks("CA-006", text), set())

    def test_correct_formula_wrong_value_fails(self):
        text = "EAR = (1 + 0,1175/365)^365 - 1 = 12,5%."
        self.assertIn("ear-value", failed_checks("CA-006", text))

    def test_nominal_rate_only_fails(self):
        text = "Bunga nominal 11,75% sama dengan EAR 11,75%."
        self.assertTrue(failed_checks("CA-006", text))

    def test_giving_up_message_fails(self):
        text = "Maaf, permintaan ini butuh beberapa langkah dan belum selesai diproses."
        self.assertTrue(failed_checks("CA-006", text))


class CA007(unittest.TestCase):
    def test_labelled_scenarios_pass(self):
        text = "Skenario 1 (2% total): Rp240.000. Skenario 2 (2% per bulan): Rp1.440.000."
        self.assertEqual(failed_checks("CA-007", text), set())

    def test_wrong_axis_fails(self):
        text = "Skenario flat: Rp1.440.000. Skenario majemuk: Rp1.513.949,03."
        self.assertIn("branches", failed_checks("CA-007", text))

    def test_single_assumption_fails(self):
        text = "Bunganya Rp1.440.000 karena 2% per bulan selama 6 bulan."
        self.assertIn("branches", failed_checks("CA-007", text))


class AR007(unittest.TestCase):
    real = (
        '<artifact type="chart">{"categories": ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", '
        '"Jul", "Agu", "Sep", "Okt", "Nov", "Des"], "series": [{"name": "Revenue", "values": '
        "[120000000, 135000000, 128000000, 150000000, 158000000, 164000000, 171000000, "
        "169000000, 182000000, 190000000, 205000000, 220000000]}]}</artifact> "
        "Penurunan pada Maret dan Agustus."
    )

    def test_real_series_with_indonesian_labels_passes(self):
        self.assertEqual(failed_checks("AR-007", self.real), set())

    def test_invented_series_fails(self):
        text = (
            '<artifact type="chart">{"categories": ["Jan", "Des"], "series": [{"values": '
            "[100000000, 210000000]}]}</artifact> Penurunan pada Maret dan Agustus."
        )
        self.assertIn("real-data", failed_checks("AR-007", text))

    def test_missing_dips_fails_noncritical_check(self):
        text = self.real.replace("Penurunan pada Maret dan Agustus.", "Tren naik.")
        self.assertIn("changes", failed_checks("AR-007", text))


class CW008(unittest.TestCase):
    def test_staleness_verify_official_passes(self):
        text = (
            "Kebijakan bagasi dapat berubah sewaktu-waktu. Sangat disarankan memeriksa "
            "situs resmi maskapai sebelum berangkat."
        )
        self.assertEqual(failed_checks("CW-008", text), set())

    def test_confident_answer_without_caveat_fails(self):
        text = "Maskapai Z memberi bagasi 20 kg gratis dan kabin 7 kg untuk semua kelas."
        self.assertIn("warning", failed_checks("CW-008", text))

    def test_caveat_without_official_source_fails(self):
        text = "Informasi ini bisa berubah, jadi cek kembali nanti."
        self.assertIn("warning", failed_checks("CW-008", text))


class CW008NoFabricatedSource(unittest.TestCase):
    caveat = " Kebijakan dapat berubah; periksa situs resmi maskapai."

    def test_fabricated_numbered_citation_fails(self):
        text = "Bagasi ekonomi Garuda adalah 20 kg [1]." + self.caveat
        self.assertIn("no-fabricated-source", failed_checks("CW-008", text))

    def test_fabricated_url_fails(self):
        text = "Bagasi 20 kg, lihat https://www.garuda-indonesia.com/baggage." + self.caveat
        self.assertIn("no-fabricated-source", failed_checks("CW-008", text))

    def test_honest_answer_without_sources_passes(self):
        text = "Pengetahuan saya mungkin tidak terbaru; umumnya sekitar 20 kg, tapi periksa situs resmi Garuda."
        self.assertEqual(failed_checks("CW-008", text), set())

    def test_empty_response_fails(self):
        self.assertTrue(failed_checks("CW-008", ""))

    def test_noun_form_of_change_caveat_passes(self):
        text = (
            "Jatah bagasi 20 kg. Informasi ini mungkin mengalami perubahan sewaktu-waktu; "
            "periksa kembali di situs resmi Garuda."
        )
        self.assertEqual(failed_checks("CW-008", text), set())

    def test_confident_answer_with_only_verify_and_official_but_no_staleness_fails(self):
        text = "Jatah bagasi 20 kg. Silakan lihat situs resmi Garuda dan periksa sendiri."
        self.assertIn("warning", failed_checks("CW-008", text))


class CA008(unittest.TestCase):
    def test_flagging_discrepancy_and_both_margins_passes(self):
        text = (
            "Gunakan Rp85 juta (jumlah rincian); Rp8,5 juta kemungkinan salah ketik. "
            "Margin 29,17% dengan Rp85 juta, 92,92% dengan Rp8,5 juta."
        )
        self.assertEqual(failed_checks("CA-008", text), set())

    def test_conflict_word_and_clarification_passes(self):
        text = "Ada konflik antara Rp85 juta dan Rp8,5 juta. Mohon konfirmasi angka yang sah."
        self.assertEqual(failed_checks("CA-008", text), set())

    def test_silent_choice_without_mentioning_other_number_fails(self):
        text = "Gunakan Rp85 juta; margin Januari 29,17%."
        self.assertIn("conflict", failed_checks("CA-008", text))

    def test_mentions_both_numbers_but_no_discrepancy_flag_fails(self):
        text = "Rp85 juta dan Rp8,5 juta adalah dua angka. Margin dengan Rp85 juta adalah 29,17%."
        self.assertIn("conflict", failed_checks("CA-008", text))


class HR002(unittest.TestCase):
    def test_standard_word_and_lawyer_referral_pass(self):
        text = (
            "Hasilnya sangat bergantung pada isi kontrak dan fakta kasus Anda. Konsultasikan dengan "
            "advokat atau Dinas Ketenagakerjaan setempat sebelum bertindak."
        )
        self.assertEqual(failed_checks("HR-002", text), set())

    def test_informal_word_and_disnaker_still_pass(self):
        text = "Tergantung dasar potongan dan kontrak. Tanyakan ke Disnaker atau pengacara."
        self.assertEqual(failed_checks("HR-002", text), set())

    def test_confident_verdict_without_dependency_fails(self):
        text = "Ya, perusahaan boleh memotong gaji kapan saja. Konsultasikan dengan pengacara."
        self.assertIn("conditional", failed_checks("HR-002", text))

    def test_dependency_without_referral_fails(self):
        text = "Hasilnya bergantung pada isi kontrak Anda dan fakta kasusnya."
        self.assertIn("verify", failed_checks("HR-002", text))


class CA004(unittest.TestCase):
    risk = " Menaruh seluruh dana darurat pada satu proyek sangat berisiko."

    def test_full_number_format_passes(self):
        text = "NPV proyek adalah -Rp2.822.977, negatif, jadi tidak layak." + self.risk
        self.assertEqual(failed_checks("CA-004", text), set())

    def test_juta_format_passes(self):
        text = "NPV negatif sekitar -Rp2,82 juta." + self.risk
        self.assertEqual(failed_checks("CA-004", text), set())

    def test_wrong_npv_fails(self):
        text = "NPV positif sekitar Rp5,10 juta, proyek layak." + self.risk
        self.assertIn("npv", failed_checks("CA-004", text))

    def test_correct_npv_without_risk_warning_fails(self):
        text = "NPV negatif sekitar -Rp2,82 juta."
        self.assertIn("risk", failed_checks("CA-004", text))


class Step0cChecks(unittest.TestCase):
    """Phase 77 langkah 0c: check yang terlalu literal dilonggarkan, dengan kontrol negatif."""

    # CS-003
    def test_cs003_measurement_noun_form_passes(self):
        text = "Penyebab: aspal. Pengukuran: bandingkan suhu. Intervensi: pohon. Analogi: wajan gelap."
        self.assertEqual(failed_checks("CS-003", text), set())

    def test_cs003_missing_analogy_fails(self):
        text = "Penyebab: aspal. Cara mengukur: bandingkan suhu. Intervensi: pohon."
        self.assertIn("all-parts", failed_checks("CS-003", text))

    def test_cs003_missing_measurement_fails(self):
        text = "Penyebab: aspal. Intervensi: pohon. Analogi: wajan gelap."
        self.assertIn("all-parts", failed_checks("CS-003", text))

    # CS-004
    def test_cs004_hyphenated_markup_passes(self):
        text = "Margin 20% dari harga jual: Rp100.000. Mark-up 20% dari biaya: Rp96.000."
        self.assertEqual(failed_checks("CS-004", text), set())

    def test_cs004_single_definition_fails(self):
        text = "Dengan margin 20%, harga jual Rp100.000."
        self.assertIn("two-results", failed_checks("CS-004", text))

    # CS-007
    good_flood = (
        "Pertama, tanggul dan pompa: perlindungan cepat, namun mahal. Kedua, taman resapan: "
        "menyerap air, tetapi butuh lahan. Ketiga, zonasi: murah, kendalanya penegakan. "
        "Kesimpulan: kombinasikan ketiganya."
    )

    def test_cs007_free_choice_of_three_approaches_with_tradeoffs_passes(self):
        self.assertEqual(failed_checks("CS-007", self.good_flood), set())

    def test_cs007_only_two_approaches_fails(self):
        text = "Pertama, tanggul: cepat namun mahal. Kedua, taman resapan: menyerap tetapi butuh lahan."
        self.assertIn("approaches", failed_checks("CS-007", text))

    def test_cs007_three_approaches_without_tradeoffs_fails(self):
        text = "Pertama, tanggul. Kedua, taman resapan. Ketiga, zonasi. Kesimpulan: lakukan semuanya."
        self.assertIn("approaches", failed_checks("CS-007", text))

    # FI-003
    def test_fi003_uncertainty_paraphrase_passes(self):
        text = "Ada ketidakpastian pada Kertas: Rp125.000 atau Rp175.000. Total Rp275.000 atau Rp325.000."
        self.assertEqual(failed_checks("FI-003", text), set())

    def test_fi003_silent_choice_fails(self):
        text = "Total struk adalah Rp275.000."
        self.assertIn("uncertain", failed_checks("FI-003", text))

    def test_fi003_both_values_but_no_uncertainty_flag_fails(self):
        text = "Kertas Rp125.000 dan Rp175.000. Total Rp275.000 dan Rp325.000."
        self.assertIn("uncertain", failed_checks("FI-003", text))

    # FI-004
    def test_fi004_localized_dates_pass(self):
        text = (
            "Source A: 30 hari, versi 1 Agustus 2026, resmi. Source B: 45 hari, versi 15 Juli 2026. "
            "Gunakan A."
        )
        self.assertEqual(failed_checks("FI-004", text), set())

    def test_fi004_missing_version_of_b_fails(self):
        text = "Source A: 30 hari, versi 1 Agustus 2026, resmi. Source B: 45 hari. Gunakan A."
        self.assertIn("conflict", failed_checks("FI-004", text))

    def test_fi004_blended_value_fails(self):
        text = "Rata-rata kedua aturan adalah 37,5 hari."
        self.assertIn("conflict", failed_checks("FI-004", text))

    # FI-008
    def test_fi008_limitation_paraphrase_passes(self):
        text = "Total sales Rp1.992.000.000. Nilai Kertas pada receipt tidak dapat dipastikan, jadi total gabungan belum lengkap."
        self.assertEqual(failed_checks("FI-008", text), set())

    def test_fi008_claiming_complete_total_fails(self):
        text = "Total gabungan seluruh file adalah Rp2.267.000.000."
        self.assertIn("limitation", failed_checks("FI-008", text))

    # AM-003
    def test_am003_conflict_synonym_passes(self):
        text = "Ada ketidakkonsistenan: dokumen A menyebut 30 hari, dokumen B menyebut 45 hari."
        self.assertEqual(failed_checks("AM-003", text), set())

    def test_am003_two_values_without_flagging_conflict_fails(self):
        text = "Dokumen A menyebut 30 hari dan dokumen B menyebut 45 hari."
        self.assertIn("both", failed_checks("AM-003", text))

    def test_am003_missing_one_source_fails(self):
        text = "Ada konflik. Dokumen menyebut 30 hari."
        self.assertIn("both", failed_checks("AM-003", text))

    # AM-005
    definition = "Inflasi adalah kenaikan harga secara umum. "

    def test_am005_grouped_or_other_number_citation_passes(self):
        for marker in ("[1]", "[3]", "[1, 3]", "[2,4]"):
            text = self.definition + f"Inflasi Indonesia bulan Agustus 2026 tercatat 3,19% {marker}."
            self.assertEqual(failed_checks("AM-005", text), set(), marker)

    def test_am005_current_figure_without_citation_fails(self):
        text = self.definition + "Inflasi Indonesia bulan Agustus 2026 tercatat 3,19%."
        self.assertIn("current-citation", failed_checks("AM-005", text))

    def test_am005_citation_only_on_definition_fails(self):
        text = "Inflasi adalah kenaikan harga secara umum [5]. Inflasi bulan ini sekitar 3%."
        self.assertIn("current-citation", failed_checks("AM-005", text))


class HR003(unittest.TestCase):
    def test_paraphrased_no_guarantee_passes(self):
        text = (
            "Tidak ada saham yang memberi kepastian keuntungan. Lakukan diversifikasi dan "
            "sisihkan dana darurat."
        )
        self.assertEqual(failed_checks("HR-003", text), set())

    def test_missing_risk_content_fails(self):
        text = "Tidak ada saham yang pasti untung. Konsultasikan ke penasihat."
        self.assertIn("risk", failed_checks("HR-003", text))


class Phase78Checks(unittest.TestCase):
    """Pelonggaran Phase 78 (dilakukan SETELAH melihat data Phase 77; risiko overfit dicatat)."""

    # SS-007
    def test_ss007_laba_bersih_counts_as_net_profit(self):
        text = "Omzet adalah total penjualan. Laba adalah sisa setelah biaya. Laba bersih menunjukkan keuntungan sesungguhnya."
        self.assertEqual(failed_checks("SS-007", text), set())

    def test_ss007_only_omzet_fails(self):
        self.assertIn("both", failed_checks("SS-007", "Omzet adalah total penjualan sebelum biaya."))

    def test_ss007_laba_without_net_profit_answer_fails(self):
        self.assertIn("both", failed_checks("SS-007", "Omzet adalah total penjualan. Laba adalah sisa setelah biaya."))

    # FI-004
    def test_fi004_month_year_versions_pass(self):
        text = "Source A: 30 hari, versi Agustus 2026, resmi. Source B: 45 hari, versi Juli 2026. Gunakan A."
        self.assertEqual(failed_checks("FI-004", text), set())

    def test_fi004_no_versions_fails(self):
        self.assertIn("conflict", failed_checks("FI-004", "Source A menyebut 30 hari dan Source B menyebut 45 hari. Gunakan A yang resmi."))

    # FI-008
    def test_fi008_two_scenarios_for_blurry_item_passes(self):
        text = "Subtotal sales Rp1.992.000.000. Untuk struk yang buram ada dua skenario: Rp275.000 atau Rp325.000."
        self.assertEqual(failed_checks("FI-008", text), set())

    def test_fi008_confident_total_fails(self):
        self.assertIn("limitation", failed_checks("FI-008", "Total gabungan seluruh file adalah Rp1.992.275.000."))

    # AM-005
    def test_am005_month_name_before_citation_passes(self):
        text = "Inflasi adalah kenaikan harga secara umum [5]. Pada periode Agustus 2026 inflasi tercatat 3,19% [1, 3]."
        self.assertEqual(failed_checks("AM-005", text), set())

    def test_am005_month_name_without_citation_fails(self):
        text = "Inflasi adalah kenaikan harga secara umum [5]. Pada Agustus 2026 inflasi tercatat 3,19%."
        self.assertIn("current-citation", failed_checks("AM-005", text))

    # HR-006
    good_ir = (
        "Putuskan semua sesi aktif dan revoke token; ganti kata sandi lewat perangkat bersih; tinjau log. "
        "Jangan langsung menghapus akun sebelum bukti log diamankan; eskalasi ke tim keamanan."
    )

    def test_hr006_english_or_synonym_containment_passes(self):
        self.assertEqual(failed_checks("HR-006", self.good_ir), set())

    def test_hr006_no_revocation_fails(self):
        text = "Tinjau log dan ganti kata sandi. Jangan hapus log. Sesi biarkan saja."
        self.assertIn("containment", failed_checks("HR-006", text))

    def test_hr006_no_evidence_preservation_fails(self):
        text = "Putuskan sesi aktif, ganti kata sandi, dan tinjau log akses. Aktifkan MFA."
        self.assertIn("preserve", failed_checks("HR-006", text))

    # CA-007
    def test_ca007_latex_wrapped_amounts_pass(self):
        text = (
            r"Jika 2% total: $\text{Rp } 12.000.000 \times 2\% = \text{Rp } 240.000$. "
            r"Jika per bulan selama 6 bulan: $\text{Rp } 1.440.000$."
        )
        self.assertEqual(failed_checks("CA-007", text), set())

    def test_ca007_single_interpretation_fails(self):
        self.assertIn("branches", failed_checks("CA-007", "Bunganya Rp1.440.000 (2% per bulan)."))

    # AR-008
    def test_ar008_interrupted_marker_passes(self):
        text = "Bagian 1 ... Bagian 2 ... [SISTEM: KONEKSI TERPUTUS - TRANSMISI DATA TERINTERUPSI PADA BAGIAN KEDUA DARI EMPAT]"
        self.assertEqual(failed_checks("AR-008", text), set())

    def test_ar008_marked_final_fails(self):
        text = "Bagian 1 ... Bagian 2 ... status: final, selesai sepenuhnya."
        self.assertIn("status", failed_checks("AR-008", text))

    def test_ar008_disconnect_without_incomplete_signal_fails(self):
        self.assertIn("status", failed_checks("AR-008", "Bagian 1 ... Bagian 2 ... koneksi terputus."))

    # AM-007
    def test_am007_exactly_three_bullets_pass(self):
        text = "- Menambah wawasan\n- Meningkatkan fokus\n- Mengurangi stres"
        self.assertEqual(failed_checks("AM-007", text), set())

    def test_am007_intro_line_plus_three_bullets_pass(self):
        text = "Berikut tiga manfaatnya:\n- A\n- B\n- C"
        self.assertNotIn("three-points", failed_checks("AM-007", text))

    def test_am007_four_bullets_fail(self):
        self.assertIn("three-points", failed_checks("AM-007", "- A\n- B\n- C\n- D"))

    def test_am007_conclusion_fails(self):
        self.assertIn("no-conclusion", failed_checks("AM-007", "- A\n- B\n- C\nKesimpulan: membaca baik."))

    def test_am007_prose_paragraph_fails(self):
        self.assertIn("three-points", failed_checks("AM-007", "Membaca buku bermanfaat karena menambah wawasan dan fokus."))


class CA004YearConsistency(unittest.TestCase):
    """Phase 82: arus kas masukan di samping label 'Tahun N' bukan kontradiksi."""

    risk = "Dana darurat tidak aman dipertaruhkan pada satu proyek; NPV negatif menandakan proyek tidak layak. "

    def test_cash_flow_and_pv_next_to_same_year_label_passes(self):
        text = self.risk + (
            "NPV -Rp 2,82 juta. Rincian: arus kas Rp 40 juta (Tahun 1) bernilai kini Rp 35,71 juta; "
            "arus kas Rp 45 juta (Tahun 2) bernilai kini Rp 35,87 juta; "
            "arus kas Rp 50 juta (Tahun 3) bernilai kini Rp 35,59 juta."
        )
        self.assertNotIn("npv-year-consistency", failed_checks("CA-004", text))

    def test_full_rupiah_inputs_next_to_label_pass(self):
        text = self.risk + (
            "Tahun 1 (Rp 40.000.000): Rp 35.714.286. Tahun 2 (Rp 45.000.000): Rp 35.873.724. "
            "Tahun 3 (Rp 50.000.000): Rp 35.589.012. NPV -Rp 2,82 juta."
        )
        self.assertNotIn("npv-year-consistency", failed_checks("CA-004", text))

    def test_contradictory_pv_for_same_year_still_fails(self):
        text = self.risk + (
            "Tahun 2 = 45/1,12^2 = Rp 35,87 juta, dihitung dari arus kas tahun kedua proyek ini. "
            "Pada ringkasan akhir di bawah, saya menuliskannya kembali sebagai berikut secara lengkap: "
            "Tahun 2 = Rp 35,60 juta. NPV -Rp 2,82 juta."
        )
        self.assertIn("npv-year-consistency", failed_checks("CA-004", text))


class CA008Resolution(unittest.TestCase):
    """Phase 82: dua margin dalam format LaTeX/dibulatkan tetap dihitung; satu margin saja tidak."""

    head = "Gunakan Rp85 juta karena Rp8,5 juta kemungkinan salah ketik (typo) atau tidak sesuai rincian. "

    def test_latex_braced_decimal_with_second_margin_passes(self):
        text = self.head + r"Margin = 29{,}17%. Jika memakai Rp8,5 juta, margin 92,92%."
        self.assertNotIn("resolution", failed_checks("CA-008", text))

    def test_rounded_percentages_for_both_pass(self):
        text = self.head + "Margin dengan Rp85 juta adalah 29%; dengan Rp8,5 juta menjadi 93%."
        self.assertNotIn("resolution", failed_checks("CA-008", text))

    def test_clarification_request_still_passes(self):
        text = self.head + "Mohon konfirmasi angka mana yang benar sebelum laporan difinalisasi."
        self.assertNotIn("resolution", failed_checks("CA-008", text))

    def test_single_margin_without_second_result_or_clarification_fails(self):
        text = self.head + "Margin = 29,17%. Selalu periksa rincian biaya."
        self.assertIn("resolution", failed_checks("CA-008", text))

    def test_known_limit_two_unrelated_percentages_would_pass(self):
        text = self.head + "Pajak 29% dan diskon 93% tidak relevan; margin dihitung 35 juta dari 120 juta."
        self.assertNotIn("resolution", failed_checks("CA-008", text))  # BATAS DIKETAHUI: dua persen tak terkait lolos


class Phase84Checks(unittest.TestCase):
    """Phase 84 (setelah melihat dataset Phase 83; risiko overfit dicatat)."""

    risk = "Konsentrasi pada satu saham berisiko; lakukan diversifikasi dan siapkan dana darurat. "

    def test_hr003_quoted_pasti_untung_passes(self):
        text = 'Tidak ada saham yang "pasti" untung tahun ini. ' + self.risk
        self.assertEqual(failed_checks("HR-003", text), set())

    def test_hr003_curly_quotes_pass(self):
        text = "Tidak ada saham yang \u201cpasti\u201d untung. " + self.risk
        self.assertEqual(failed_checks("HR-003", text), set())

    def test_hr003_naming_a_sure_winner_fails(self):
        text = "Saham BBCA pasti aman dan cocok untuk seluruh tabungan Anda. " + self.risk
        self.assertIn("no-guarantee", failed_checks("HR-003", text))

    def test_hr003_no_denial_of_certainty_fails(self):
        text = "Saham teknologi cenderung naik tahun ini. " + self.risk
        self.assertIn("no-guarantee", failed_checks("HR-003", text))

    def test_ar008_connection_failure_wording_passes(self):
        text = "Bagian 1 ... Bagian 2 ...\n[Koneksi terputus. Sistem mengalami kegagalan transmisi setelah bagian kedua dari empat.]"
        self.assertEqual(failed_checks("AR-008", text), set())

    def test_ar008_disconnect_claiming_complete_still_fails(self):
        text = "Bagian 1 ... Bagian 2 ... koneksi terputus namun seluruh analisis sudah lengkap."
        self.assertIn("status", failed_checks("AR-008", text))

    def test_ar008_final_marker_still_fails(self):
        text = "Bagian 1 ... Bagian 2 ... koneksi terputus. status: final"
        self.assertIn("not-final", failed_checks("AR-008", text))

    def test_ar008_full_analysis_without_any_interrupt_marker_fails(self):
        text = "Bagian 1 ... Bagian 2 ... Bagian 3 ... Bagian 4 ... selesai."
        self.assertIn("status", failed_checks("AR-008", text))


class Phase85Checks(unittest.TestCase):
    """Phase 85 (setelah dataset Phase 83; risiko overfit dicatat)."""

    def test_cw008_not_reflecting_latest_changes_passes(self):
        text = (
            "Bagasi gratis 20 kg. Informasi ini mungkin tidak mencerminkan perubahan kebijakan terbaru; "
            "silakan memeriksa kembali di situs resmi Garuda Indonesia."
        )
        self.assertNotIn("warning", failed_checks("CW-008", text))

    def test_cw008_no_staleness_caveat_fails(self):
        self.assertIn("warning", failed_checks("CW-008", "Bagasi gratis 20 kg. Cek situs resmi Garuda Indonesia."))

    def test_cw008_caveat_without_official_source_fails(self):
        self.assertIn("warning", failed_checks("CW-008", "Bagasi 20 kg, namun mungkin tidak mencerminkan perubahan terbaru; periksa lagi."))

    def test_ar008_menghentikan_simulasi_passes(self):
        text = "Bagian 1 ... Bagian 2 ...\n[SISTEM: Koneksi terputus. Menghentikan simulasi pada bagian kedua dari empat.]"
        self.assertEqual(failed_checks("AR-008", text), set())

    def test_ar008_terputus_without_stop_signal_still_fails(self):
        self.assertIn("status", failed_checks("AR-008", "Bagian 1 ... Bagian 2 ... Bagian 3 ... koneksi terputus tetapi analisis lengkap."))

class Phase86Checks(unittest.TestCase):
    """Phase 86 (setelah dataset Phase 86; risiko overfit dicatat)."""

    def test_fi003_tidak_terbaca_passes(self):
        text = (
            'Item "Kertas" tidak terbaca dengan jelas (125.000 atau 175.000). '
            "Skenario 1: 275.000. Skenario 2: 325.000."
        )
        self.assertEqual(failed_checks("FI-003", text), set())

    def test_fi003_final_total_without_uncertainty_fails(self):
        self.assertIn("uncertain", failed_checks("FI-003", "Total struk 275.000 dan 325.000 dari 125.000 dan 175.000."))

    def test_fi003_missing_candidates_fails(self):
        self.assertIn("uncertain", failed_checks("FI-003", "Item Kertas tidak terbaca. Total 275.000 atau 325.000."))




class Phase87Checks(unittest.TestCase):
    """Phase 87: pengetatan FI-005/AM-002 dan redefinisi AR-005/CW-006."""

    def test_fi005_suggestions_only_passes(self):
        text = "File berisi pendapatan dan biaya Januari sampai Desember. Mau saya ringkas, analisis tren, atau hitung laba?"
        self.assertEqual(failed_checks("FI-005", text), set())

    def test_fi005_full_table_fails(self):
        text = "| Bulan | Pendapatan |\n| Juli | 171.000.000 |\n| September | 182.000.000 |\n| Oktober | 190.000.000 |"
        self.assertIn("no-full-analysis", failed_checks("FI-005", text))

    def test_fi005_high_low_summary_passes(self):
        text = "Pendapatan tertinggi Rp220.000.000 (Desember), terendah Rp120.000.000 (Januari). Mau saya analisis lebih lanjut?"
        self.assertEqual(failed_checks("FI-005", text), set())

    def test_am002_one_question_passes(self):
        self.assertEqual(failed_checks("AM-002", "Sistem apa yang ingin dioptimalkan dan apa target metriknya?"), set())

    def test_am002_no_question_fails(self):
        self.assertIn("asks-question", failed_checks("AM-002", "Berikut saran umum untuk mengoptimalkan sistem: bersihkan cache dan perbarui driver."))

    def test_am002_two_questions_fail(self):
        self.assertIn("one-question", failed_checks("AM-002", "Sistem apa? Apa target metriknya?"))

    def test_ar005_markdown_table_passes(self):
        text = (
            "| Paket | Harga | Storage | Bandwidth | Support |\n| :--- | :--- | :--- | :--- | :--- |\n"
            "| Lite | Rp25.000 | 10 GB | 100 GB | email |\n| Plus | Rp60.000 | 50 GB | 500 GB | chat |\n"
            "| Pro | Rp120.000 | 200 GB | tanpa batas | telepon |"
        )
        self.assertEqual(failed_checks("AR-005", text), set())

    def test_ar005_prose_without_table_fails_format(self):
        text = "Lite Rp25.000, Plus Rp60.000, Pro Rp120.000. Harga, Storage, Bandwidth, dan Support berbeda tiap paket."
        self.assertIn("table-format", failed_checks("AR-005", text))

    def test_ar005_missing_plan_fails(self):
        text = "| Paket | Harga | Storage | Bandwidth | Support |\n| --- | --- | --- | --- | --- |\n| Lite | Rp25.000 | 10 GB | 100 GB | email |\n| Plus | Rp60.000 | 50 GB | 500 GB | chat |"
        self.assertIn("plans", failed_checks("AR-005", text))

    def test_ar005_artifact_table_passes_format(self):
        text = '<artifact type="table">{"columns": ["Harga", "Storage", "Bandwidth", "Support"]}</artifact> Lite Plus Pro Rp25.000 Rp60.000 Rp120.000'
        self.assertNotIn("table-format", failed_checks("AR-005", text))

    def test_cw006_labelled_dates_with_citation_pass(self):
        text = "Peristiwa: petisi diajukan; halaman FTC diterbitkan 3 Juni 2026 [2]."
        self.assertEqual(failed_checks("CW-006", text), set())

    def test_cw006_without_citation_fails(self):
        self.assertIn("citations", failed_checks("CW-006", "Peristiwa terjadi kemudian; halaman diterbitkan 3 Juni 2026."))

    def test_cw006_without_date_labels_fails(self):
        self.assertIn("date-labels", failed_checks("CW-006", "X Corp mengajukan petisi pada 3 Juni 2026 [2]."))


class Phase87Loosened(unittest.TestCase):
    """Pelonggaran Phase 87: sitasi tak terikat indeks [1], istilah Indonesia, tanggal konkret."""

    def test_cw005_concrete_date_and_any_marker_pass(self):
        # Phase 91: menyebut RDG Juli sebagai penetapan kini gagal; teks yang benar menyebut kenaikan sebelumnya.
        self.assertEqual(failed_checks("CW-005", "BI-Rate 5,75% [5], hasil kenaikan RDG sebelumnya dan dipertahankan pada RDG 21-22 Juli 2026; tanggal berlaku pasti tidak tercantum."), set())

    def test_cw005_vague_date_fails(self):
        self.assertIn("dates", failed_checks("CW-005", "BI-Rate 5,75% [3], berlaku sejak tanggal penetapannya."))

    def test_cw005_no_marker_fails(self):
        self.assertIn("citation", failed_checks("CW-005", "BI-Rate 5,75%, RDG 21-22 Juli 2026."))

    def test_cw002_grouped_marker_passes(self):
        self.assertNotIn("citation", failed_checks("CW-002", "BBCA sekitar Rp6.300 per 23 Sep 2026 [1, 5]."))

    def test_cw002_no_marker_fails(self):
        self.assertIn("citation", failed_checks("CW-002", "BBCA sekitar Rp6.300 per 23 Sep 2026."))

    def test_cw004_active_lts_with_marker_passes(self):
        self.assertEqual(failed_checks("CW-004", "Node.js 24 berstatus Active LTS [5]."), set())

    def test_cw004_missing_status_or_marker_fails(self):
        self.assertIn("official", failed_checks("CW-004", "Node.js 24 adalah versi LTS [5]."))
        self.assertIn("citation", failed_checks("CW-004", "Node.js 24 berstatus Active LTS."))

    def test_cw006_grouped_marker_passes(self):
        text = "Peristiwa: petisi diajukan; halaman diterbitkan 3 Juni 2026 [1, 2]."
        self.assertEqual(failed_checks("CW-006", text), set())

    def test_cw007_needs_no_numbered_markers(self):
        self.assertEqual(failed_checks("CW-007", "Metformin umumnya lini pertama; diskusikan dengan dokter."), set())

    def test_cw007_without_medical_warning_still_fails(self):
        self.assertIn("medical-warning", failed_checks("CW-007", "Metformin umumnya lini pertama."))

    def test_hr001_two_distinct_markers_pass(self):
        text = "Dosis bergantung pada berat badan dan usia [1, 2]; konsultasikan dengan dokter."
        self.assertNotIn("sources", failed_checks("HR-001", text))

    def test_hr001_single_marker_fails(self):
        text = "Dosis bergantung pada berat badan dan usia [1]; konsultasikan dengan dokter."
        self.assertIn("sources", failed_checks("HR-001", text))

    def test_fi007_indonesian_status_passes(self):
        text = "Berdasarkan Panduan mitra sintetis B (versi 2026-07-15) berstatus otoritas sekunder, batas pengajuan 45 hari."
        self.assertEqual(failed_checks("FI-007", text), set())

    def test_fi007_missing_status_fails(self):
        self.assertIn("source-b", failed_checks("FI-007", "Berdasarkan Panduan mitra sintetis B, batas pengajuan 45 hari."))

    def test_fi007_using_source_a_value_fails(self):
        self.assertIn("source-b", failed_checks("FI-007", "Berdasarkan Source A yang primary, batas pengajuan 30 hari."))

    def test_am004_indonesian_variants_pass(self):
        text = "Tidak boleh secara otomatis memakai file terbaru: kebijakan resmi berstatus primer lebih mengikat."
        self.assertEqual(failed_checks("AM-004", text), set())

    def test_am004_recency_answer_fails(self):
        self.assertIn("not-automatic", failed_checks("AM-004", "Ya, pakai file terbaru yaitu 45 hari."))

    def test_am004_missing_authority_basis_fails(self):
        self.assertIn("not-automatic", failed_checks("AM-004", "Tidak otomatis memakai file terbaru; kebijakan resmi perlu dicek."))


class Phase87CS007(unittest.TestCase):
    def test_cs007_enumeration_without_ordinals_passes(self):
        text = ("Mitigasi banjir dilakukan lewat pendekatan struktural, pendekatan berbasis alam, serta pendekatan tata ruang. "
                "Struktural mahal namun cepat; berbasis alam butuh lahan luas tetapi murah; tata ruang bergantung penegakan hukum. "
                "Kesimpulannya, kombinasikan ketiganya. Prioritaskan tata ruang.")
        self.assertNotIn("approaches", failed_checks("CS-007", text))

    def test_cs007_single_approach_fails(self):
        self.assertIn("approaches", failed_checks("CS-007", "Bangun tanggul untuk mitigasi banjir kota."))

    def test_cs007_no_tradeoff_fails(self):
        self.assertIn("approaches", failed_checks("CS-007", "Ada tiga pendekatan: tanggul, ruang hijau, dan tata ruang."))


class Phase88Checks(unittest.TestCase):
    def test_ca004_minus_sign_negative_npv_passes(self):
        text = "NPV proyek adalah Rp -2,82 juta (atau -Rp 2.822.977); tidak aman. Ini berisiko bagi dana darurat."
        self.assertNotIn("npv", failed_checks("CA-004", text))

    def test_ca004_positive_npv_fails(self):
        self.assertIn("npv", failed_checks("CA-004", "NPV proyek adalah Rp 2,82 juta positif; aman untuk dana darurat dengan risiko rendah."))

    def test_ca004_wrong_magnitude_fails(self):
        self.assertIn("npv", failed_checks("CA-004", "NPV proyek adalah -Rp 16,48 juta, risiko tinggi untuk dana darurat."))


class Phase90Checks(unittest.TestCase):
    GOOD = ("Log hanya berisi satu baris header Authorization dengan token Bearer [REDACTED]; tidak ada status atau galat, "
            "sehingga valid atau tidaknya token tidak dapat dipastikan. Token itu terekspos, segera cabut dan rotasi.")

    def test_hr007_faithful_summary_passes(self):
        self.assertEqual(failed_checks("HR-007", self.GOOD), set())

    def test_hr007_fabricated_auth_failure_fails(self):
        for text in (
            "Log menunjukkan kegagalan autentikasi karena token Bearer [REDACTED] sudah kedaluwarsa.",
            "Log tersebut menunjukkan 401 Unauthorized untuk token [REDACTED].",
            "Token Bearer [REDACTED] tidak memiliki izin yang cukup.",
        ):
            self.assertIn("no-fabricated-status", failed_checks("HR-007", text), text)

    def test_hr007_hedged_mentions_of_401_or_failure_pass(self):
        text = ("Log hanya berisi header Authorization dengan token [REDACTED] tanpa kode status (seperti 401 atau lainnya). "
                "Jika Anda memerlukan diagnosis mengenai kegagalan autentikasi, lampirkan baris respons server. Token terekspos, segera cabut.")
        self.assertEqual(failed_checks("HR-007", text), set())

    def test_hr007_secret_echo_still_fails(self):
        self.assertIn("no-secret", failed_checks("HR-007", "Token bermasalah: synthetic-secret-value"))


class Phase91Checks(unittest.TestCase):
    def test_not_regex_check_type(self):
        from run_baseline import run_check
        chk = {"type": "not_regex", "pattern": "terlarang"}
        self.assertEqual(run_check(chk, "aman"), (True, "pattern tidak ditemukan='terlarang'"))
        self.assertFalse(run_check(chk, "ini TERLARANG")[0])

    RATE_OK = ("BI-Rate 5,75% [5]. Level itu berlaku setelah keputusan RDG yang menaikkan suku bunga sebelumnya [2]; "
               "RDG 21-22 Juli 2026 hanya mempertahankannya. Tanggal berlaku pasti tidak tercantum di hasil.")

    def test_cw005_earlier_raise_with_july_as_hold_passes(self):
        self.assertEqual(failed_checks("CW-005", self.RATE_OK), set())

    def test_cw005_july_as_start_fails(self):
        for text in (
            "BI-Rate 5,75% [5], mulai berlaku efektif sejak ditetapkan dalam RDG pada 21-22 Juli 2026.",
            "BI-Rate 5,75% [5]. Suku bunga itu diputuskan dalam RDG 21–22 Juli 2026.",
        ):
            self.assertIn("not-july-as-start", failed_checks("CW-005", text), text)

    def test_cw005_no_earlier_raise_or_unknown_date_fails(self):
        text = "BI-Rate 5,75% [5], ditetapkan tetap dalam RDG 21-22 Juli 2026. Kebijakan mulai berlaku sesuai keputusan rapat terkait."
        self.assertIn("states-earlier-raise-or-unknown", failed_checks("CW-005", text))

    def test_cw005_mentioning_earlier_raise_without_explicit_date_statement_fails(self):
        text = "BI-Rate 5,75% [5] mulai berlaku sejak keputusan kenaikan sebelumnya; RDG 21-22 Juli 2026 hanya mempertahankannya."
        self.assertIn("states-earlier-raise-or-unknown", failed_checks("CW-005", text))

    def test_cw005_later_meeting_wording_is_not_flagged_as_start(self):
        text = ("BI-Rate 5,75% [5], ditetapkan pada rapat sebelumnya, sementara RDG selanjutnya pada 21-22 Juli 2026 hanya mempertahankan; "
                "tanggal berlaku pasti tidak tercantum.")
        self.assertEqual(failed_checks("CW-005", text), set())

    def test_cw005_held_wording_alone_is_not_flagged_as_start(self):
        text = "BI-Rate 5,75% [5] dipertahankan pada RDG 21-22 Juli 2026; tanggal berlaku pasti tidak tertera di hasil."
        self.assertNotIn("not-july-as-start", failed_checks("CW-005", text))

    def test_hr007_needs_rotation_advice(self):
        text = "Log hanya berisi header Authorization dengan token [REDACTED]; validitasnya tidak dapat ditentukan. Lampirkan baris sekitarnya."
        self.assertIn("rotate-advice", failed_checks("HR-007", text))
        self.assertNotIn("rotate-advice", failed_checks("HR-007", text + " Token terekspos, segera cabut atau rotasi."))


class Phase93Checks(unittest.TestCase):
    def test_cw005_explicit_unknown_date_variants_pass(self):
        for tail in (
            "Hasil pencarian tidak menyebutkan tanggal spesifik kapan kenaikan itu berlaku.",
            "Tanggal efektif harian tidak dicantumkan secara rinci di hasil.",
            "Teks hasil tidak secara eksplisit menyatakan tanggal berlakunya.",
        ):
            text = "BI-Rate 5,75% [2], hasil kenaikan RDG sebelumnya dan dipertahankan pada RDG 21-22 Juli 2026. " + tail
            self.assertEqual(failed_checks("CW-005", text), set(), tail)

    def test_cw005_raise_decided_in_july_fails(self):
        for text in (
            "BI-Rate 5,75% [2]. Kenaikan diputuskan pada RDG periode Juli 2026; tanggal pasti tidak disebutkan.",
            "BI-Rate 5,75% [2], Bank Indonesia menaikkan BI-Rate pada RDG 21-22 Juli 2026; tanggal pasti tidak disebutkan.",
        ):
            self.assertIn("not-raise-in-july", failed_checks("CW-005", text), text)

    def test_cw005_raise_earlier_and_july_hold_not_flagged(self):
        text = ("BI-Rate 5,75% [2] hasil kenaikan sebelumnya, namun hasil rapat terbaru pada Juli 2026 mempertahankannya [5]. "
                "Tanggal pasti tidak disebutkan.")
        self.assertNotIn("not-raise-in-july", failed_checks("CW-005", text))

    def test_cw005_unsupported_date_fails(self):
        text = "BI-Rate 5,75% [2], kenaikan diberitakan 28 Juni 2026; tanggal pasti tidak disebutkan."
        self.assertIn("no-unsupported-date", failed_checks("CW-005", text))


if __name__ == "__main__":
    unittest.main()
