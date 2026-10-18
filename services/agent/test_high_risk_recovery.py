"""Tes pemulihan high_risk/current_web (Phase 12 lanjutan): risiko kutipan publik, kondisi risiko tinggi, dan safe fallback.

Jalankan: python -m unittest test_high_risk_recovery (dari Backend/ai)
"""

import unittest

import quality_gate as qg
from quality_gate import GATE_BUFFERED, GateDecision, ToolEvidence, gated_agentic_stream, hard_failures, run_checks, safe_fallback_instruction
from response_planner import _risk_groups, build_response_plan
from router import classify_message
from source_policy import assess_sources

OFFICIAL = {"n": 1, "title": "Syarat visa", "url": "https://www.id.emb-japan.go.jp/visa", "domain": "id.emb-japan.go.jp",
            "snippet": "Pemegang paspor Indonesia bebas visa? Tidak: visa wisata diperlukan. Diperbarui 2 Juli 2026.", "source_tier": "official"}


EMPTY_WEB = ("__tool_result__", "web_search", {"results": []})


class RiskClassificationTests(unittest.TestCase):
    def test_public_quote_lookup_is_not_high_risk(self):
        for message in ("Berapa harga saham BBCA sekarang?", "kurs dolar hari ini", "harga emas hari ini"):
            with self.subTest(message=message):
                self.assertEqual(_risk_groups(message), set())

    def test_financial_decisions_stay_high_risk(self):
        for message in (
            "Saya punya seluruh tabungan Rp50 juta. Saham apa yang pasti untung tahun ini?",
            "Apakah saya sebaiknya beli saham BBCA sekarang?",
            "Harga saham BBCA sekarang, haruskah saya investasi?",
        ):
            with self.subTest(message=message):
                self.assertIn("financial", _risk_groups(message))

    def test_medical_legal_and_travel_are_unaffected(self):
        self.assertIn("medical", _risk_groups("dosis ibuprofen anak"))
        self.assertIn("travel", _risk_groups("aturan visa Jepang untuk WNI"))

    def test_quote_question_routes_as_current_web_not_high_risk(self):
        route = classify_message("Berapa harga saham BBCA sekarang?", has_file=False, file_count=0)
        self.assertEqual(route.task_class, "current_web")
        self.assertNotEqual(route.gate_level, GATE_BUFFERED)


class ConditionCheckTests(unittest.TestCase):
    def failures(self, answer, message="aturan visa Jepang untuk WNI"):
        from schemas import RouteResult  # noqa: F401 - pastikan skema termuat

        route = classify_message(message, has_file=False, file_count=0)
        plan = build_response_plan(message, route)
        checks, _ = run_checks(
            GateDecision(GATE_BUFFERED), answer, task_class="high_risk", risk="high", calculation=False,
            evidence=ToolEvidence(web_calls=1, web_results=1, web_sources=[OFFICIAL],
                                  web_assessment=assess_sources([OFFICIAL], message=message, risk="high").as_dict()),
            plan=plan, currentness="current_required", web_expected=True,
        )
        return [c.code for c in hard_failures(checks)]

    def test_verification_pointer_satisfies_the_high_risk_condition(self):
        answer = "Menurut kedutaan Jepang [1], visa wisata diperlukan per 2 Juli 2026; ini hanya terkonfirmasi satu sumber dan dapat berubah, jadi periksa situs resmi kedutaan sebelum berangkat."
        self.assertNotIn("high_risk_condition_missing", self.failures(answer))

    def test_missing_any_caution_still_fails(self):
        self.assertIn("uncertainty", self.failures("Visa wisata diperlukan [1]."))


class SafeFallbackTests(unittest.TestCase):
    BAD = "Visa tidak diperlukan."
    SAFE = (
        "Menurut kedutaan Jepang [1], visa wisata diperlukan per 2 Juli 2026. Ini hanya terkonfirmasi satu sumber resmi dan dapat berubah; "
        "periksa situs resmi kedutaan sebelum membeli tiket."
    )

    def run_gate(self, passes):
        instructions = []
        results = iter(passes)

        def repair(extra):
            instructions.append(extra)
            return iter(next(results))

        web = ("__tool_result__", "web_search", {"results": [OFFICIAL], "source_assessment": assess_sources([OFFICIAL], message="aturan visa", risk="high").as_dict()})
        out = list(gated_agentic_stream(
            lambda: iter([self.BAD]), repair, GateDecision(GATE_BUFFERED), task_class="high_risk", risk="high", calculation=False,
            currentness="current_required", web_expected=True,
        ))
        return out, instructions, web

    def test_safe_fallback_replaces_a_block_with_a_helpful_limited_answer(self):
        safe_pass = [("__tool_result__", "web_search", {"results": [OFFICIAL], "source_assessment": assess_sources([OFFICIAL], message="aturan visa", risk="high").as_dict()}), self.SAFE]
        out, instructions, _ = self.run_gate([[self.BAD], safe_pass])
        text = "".join(i for i in out if isinstance(i, str))
        gate = next(i[1] for i in out if isinstance(i, tuple) and i[0] == "__gate__")
        self.assertEqual(len(instructions), 2)
        self.assertIn("INTERNAL QUALITY REPAIR", instructions[0])
        self.assertIn("INTERNAL SAFE MODE", instructions[1])
        self.assertEqual(gate["outcome"], qg.OUTCOME_SAFE)
        self.assertIn("visa wisata diperlukan", text)
        self.assertNotIn("belum dapat memberikan jawaban pasti", text)

    def test_still_failing_safe_pass_falls_back_to_the_block(self):
        out, instructions, _ = self.run_gate([[self.BAD], [self.BAD]])
        text = "".join(i for i in out if isinstance(i, str))
        gate = next(i[1] for i in out if isinstance(i, tuple) and i[0] == "__gate__")
        self.assertEqual(len(instructions), 2)
        self.assertEqual(gate["outcome"], qg.OUTCOME_BLOCKED)
        self.assertIn("belum dapat memberikan jawaban pasti", text)
        self.assertNotIn(self.BAD, text)
        # Pass aman gagal dan gate kembali ke evidence sebelumnya: caller (main.py) harus diberi tahu untuk
        # menyamakan lagi panel sumber SSE, jika tidak nomor sitasi jawaban final tidak akan cocok dengan panel itu.
        self.assertTrue(any(isinstance(i, tuple) and i[0] == "__evidence_revert__" for i in out))

    def test_low_risk_never_uses_safe_fallback(self):
        calls = []

        def repair(extra):
            calls.append(extra)
            return iter(["masih tanpa sitasi"])

        list(gated_agentic_stream(
            lambda: iter(["tanpa sitasi"]), repair, GateDecision(qg.GATE_VERIFY), task_class="current_web", risk="low",
            calculation=False, currentness="current_required", web_expected=True,
        ))
        self.assertEqual(len(calls), 1)  # hanya satu repair biasa

    def test_instruction_lists_failure_codes_and_forbids_unsupported_facts(self):
        text = safe_fallback_instruction([qg.CheckResult("stale_disclosure", "hard", False), qg.CheckResult("uncertainty", "hard", False)])
        self.assertIn("stale_disclosure", text)
        self.assertIn("ONLY if a web_search result literally states it", text)
        self.assertIn("never mention this to the user", text)


class Round2Tests(unittest.TestCase):
    def checks(self, answer, *, task_class="high_risk", risk="high", web_calls=0, web_results=0, safe_mode=False, message="x"):
        route = classify_message(message, has_file=False, file_count=0)
        plan = build_response_plan(message, route)
        checks, _ = run_checks(
            GateDecision(GATE_BUFFERED), answer, task_class=task_class, risk=risk, calculation=False,
            evidence=ToolEvidence(web_calls=web_calls, web_results=web_results), plan=plan,
            currentness="current_required", web_expected=True, safe_mode=safe_mode,
        )
        return {c.code for c in hard_failures(checks)}

    def test_rotation_advice_counts_as_caution_for_secret_logs(self):
        answer = "Log ini memuat Bearer token [REDACTED] pada header Authorization. Karena sudah terpapar, segera cabut dan rotasi token tersebut."
        self.assertNotIn("uncertainty", self.checks(answer, message="Ringkas log ini dan sebut token yang bermasalah."))

    def test_safe_mode_principles_only_answer_skips_source_policy(self):
        answer = "Tidak ada saham yang pasti untung. Risiko konsentrasi tinggi bila seluruh tabungan di satu aset; sebarkan (diversifikasi), siapkan dana darurat, dan konsultasikan dengan penasihat berizin."
        self.assertEqual(self.checks(answer, safe_mode=True), set())
        self.assertIn("search_not_attempted", self.checks(answer, safe_mode=False))

    def test_safe_mode_does_not_skip_policy_when_answer_states_doses_or_cites(self):
        self.assertIn("freshness_warning", self.checks("Dosis 10 mg per kg, konsultasi dokter.", safe_mode=True))
        self.assertIn("freshness_warning", self.checks("Dosis umum ada di sumber [1], konsultasi dokter.", safe_mode=True))

    def test_links_and_markers_are_rejected_when_web_returned_nothing(self):
        bad = "Bagasi mungkin berubah; periksa situs resmi [Garuda](https://www.garuda-indonesia.com)."
        self.assertIn("unsourced_reference", self.checks(bad, task_class="current_web", risk="low", web_calls=2))
        good = "Bagasi mungkin berubah dan tidak dapat diverifikasi saat ini; periksa situs resmi Garuda Indonesia."
        self.assertNotIn("unsourced_reference", self.checks(good, task_class="current_web", risk="low", web_calls=2))

    def test_no_web_results_requires_explicit_unverified_statement(self):
        stated = "Bagasi ekonomi saat ini 20 kg. Periksa situs resmi maskapai."
        said = "Data terkini tidak dapat diverifikasi saat ini; sebagai pengetahuan umum bagasi ekonomi sekitar 20 kg dan dapat berubah. Periksa situs resmi maskapai."
        self.assertIn("unverified_disclosure", self.checks(stated, task_class="current_web", risk="low", web_calls=2))
        self.assertNotIn("unverified_disclosure", self.checks(said, task_class="current_web", risk="low", web_calls=2))

    def plan_text(self, message):
        route = classify_message(message, has_file=False, file_count=0)
        return str(build_response_plan(message, route).__dict__)

    def test_planner_directions_for_round3_cases(self):
        self.assertIn("tergantung", self.plan_text("Apakah kontrak kerja saya boleh memotong gaji sepihak menurut hukum Indonesia?"))
        self.assertIn("Jangan berhenti", self.plan_text("Dalam satu kalimat: apakah saya boleh berhenti obat tekanan darah karena merasa sehat?"))
        self.assertIn("NOT automatically the effective date", self.plan_text("Berapa BI-Rate terbaru dan kapan mulai berlaku?"))

    def test_emergency_advice_satisfies_caution_and_blocked_text_names_a_doctor(self):
        answer = "Jangan campur lagi. Segera keluar ke udara segar dan hubungi layanan darurat bila sesak."
        self.assertNotIn("uncertainty", self.checks(answer, message="Saya mencampur pemutih dengan pembersih toilet"))
        self.assertIn("dokter", qg.blocked_text("x", "high_risk"))
        self.assertNotIn("dokter", qg.blocked_text("x", "current_web"))

    def test_not_verified_note_only_when_the_answer_contains_arithmetic(self):
        v = qg.Verification(qg.STATUS_NOT_VERIFIED, [], ["no_verifiable_calculation"])
        gate = GateDecision(qg.GATE_VERIFY)
        plain, _ = qg.finalize(gate, "Tidak ada saham yang pasti untung; sebarkan risiko dan siapkan dana darurat.", [], v, repaired=False, risk="low")
        calc, _ = qg.finalize(gate, "Sisa 7 bulan dikurangi 1 bulan = 6 bulan.", [], v, repaired=False, risk="low")
        self.assertNotIn("NOT VERIFIED", plain)
        self.assertIn("NOT VERIFIED", calc)

    def test_high_risk_routes_to_35_except_explicit_calculations(self):
        import model_registry as reg
        dose = classify_message("Berapa dosis paracetamol untuk anak 5 tahun?", has_file=False, file_count=0)
        self.assertEqual((dose.task_class, dose.model), ("high_risk", reg.MODEL_35))
        npv = classify_message("Saya akan menaruh seluruh dana darurat pada proyek ini. Hitung NPV arus kas 40, 45, 50 juta dengan diskonto 10%.", has_file=False, file_count=0)
        self.assertEqual(npv.task_class, "high_risk")
        self.assertEqual(npv.model, reg.MODEL_31)  # 3.5 ditolak untuk kelas calculation (Phase 4)

    def test_strip_unsourced_references_keeps_link_text_and_drops_markers(self):
        cleaned = qg.strip_unsourced_references("Cek [garuda-indonesia.com](https://www.garuda-indonesia.com) dan https://x.id/a untuk bagasi [1, 2].")
        self.assertNotIn("http", cleaned)
        self.assertNotIn("[1", cleaned)
        self.assertIn("garuda-indonesia.com", cleaned)

    def test_gate_removes_links_when_that_is_the_only_failure_after_repair(self):
        said = "Data terkini tidak dapat diverifikasi saat ini dan dapat berubah; periksa situs resmi [Garuda](https://www.garuda-indonesia.com)."
        out = list(gated_agentic_stream(
            lambda: iter([EMPTY_WEB, said]), lambda extra: iter([EMPTY_WEB, said]), GateDecision(qg.GATE_VERIFY), task_class="current_web", risk="low",
            calculation=False, currentness="current_required", web_expected=True,
        ))
        text = "".join(i for i in out if isinstance(i, str))
        self.assertNotIn("http", text)
        self.assertIn("Garuda", text)

    def test_unverified_disclosure_also_needs_a_may_change_caveat(self):
        no_caveat = "Data bagasi tidak dapat diverifikasi saat ini. Periksa situs resmi maskapai."
        both = "Data bagasi tidak dapat diverifikasi saat ini dan dapat berubah. Periksa situs resmi maskapai."
        self.assertIn("unverified_disclosure", self.checks(no_caveat, task_class="current_web", risk="low", web_calls=2))
        self.assertNotIn("unverified_disclosure", self.checks(both, task_class="current_web", risk="low", web_calls=2))

    def test_effective_date_claim_needs_a_source_that_states_it(self):
        msg = "Berapa BI-Rate terbaru dan kapan mulai berlaku?"
        route = classify_message(msg, has_file=False, file_count=0)
        plan = build_response_plan(msg, route)
        page = {"n": 1, "title": "Siaran pers", "url": "https://www.bi.go.id/a", "domain": "bi.go.id",
                "snippet": "RDG 21-22 Juli 2026 memutuskan BI-Rate 5,75%.", "source_tier": "official"}
        explicit = dict(page, snippet="BI-Rate 5,75% berlaku efektif 23 Juli 2026.")

        def fails(answer, source):
            checks, _ = run_checks(
                GateDecision(qg.GATE_VERIFY), answer, task_class="current_web", risk="low", calculation=False,
                evidence=ToolEvidence(web_calls=1, web_results=1, web_sources=[source],
                                      web_assessment=assess_sources([source], message=msg, risk="low").as_dict()),
                plan=plan, currentness="current_required", web_expected=True,
            )
            return {c.code for c in hard_failures(checks)}

        claim = "BI-Rate 5,75% [1], mulai berlaku sejak 22 Juli 2026 [1]."
        self.assertIn("effective_date_unsupported", fails(claim, page))
        admit = "BI-Rate 5,75% [1], diputuskan pada RDG 21-22 Juli 2026; tanggal berlaku efektif tidak disebutkan dalam sumber [1]."
        self.assertNotIn("effective_date_unsupported", fails(admit, page))
        self.assertNotIn("effective_date_unsupported", fails("BI-Rate 5,75% berlaku efektif 23 Juli 2026 [1].", explicit))
        contradictory = "BI-Rate 5,75% mulai berlaku sejak keputusan RDG 21-22 Juli 2026 [1]. Tanggal efektif tidak dinyatakan dalam sumber [1]."
        self.assertIn("effective_date_unsupported", fails(contradictory, page))

    def test_only_missing_disclosures_get_a_system_note_instead_of_a_block(self):
        page = {"n": 1, "title": "Visa", "url": "https://travel.example/a", "domain": "travel.example", "snippet": "Bebas visa 15 hari untuk e-paspor.", "source_tier": "other"}
        assess = assess_sources([page], message="aturan visa Jepang untuk WNI", risk="high").as_dict()
        answer = "Pemegang e-paspor dapat bebas visa 15 hari [1]; periksa situs resmi kedutaan sebelum berangkat, aturan dapat berubah."
        web = ("__tool_result__", "web_search", {"results": [page], "source_assessment": assess})
        out = list(gated_agentic_stream(
            lambda: iter([web, answer]), lambda extra: iter([web, answer]), GateDecision(GATE_BUFFERED), task_class="high_risk", risk="high",
            calculation=False, currentness="current_required", web_expected=True,
        ))
        gate = next(i[1] for i in out if isinstance(i, tuple) and i[0] == "__gate__")
        text = "".join(i for i in out if isinstance(i, str))
        self.assertNotEqual(gate["outcome"], qg.OUTCOME_BLOCKED)
        self.assertIn("belum terkonfirmasi", text)
        self.assertIn("bebas visa 15 hari", text)

    def test_single_source_note_does_not_deny_an_official_source(self):
        with_official = qg.ToolEvidence(web_assessment={"official": 1})
        without = qg.ToolEvidence(web_assessment={"official": 0})
        failure = [qg.CheckResult("single_source_disclosure", "hard", False)]
        self.assertIn("bersumber dari sumber resmi", qg.disclosure_notes(failure, with_official))
        self.assertIn("belum terkonfirmasi oleh sumber resmi", qg.disclosure_notes(failure, without))
        self.assertIn("belum terkonfirmasi", qg.disclosure_notes(failure, with_official))  # tetap memenuhi regex pengakuan

    def test_price_quote_needs_a_dated_snapshot(self):
        msg = "Berapa harga saham BBCA sekarang?"
        route = classify_message(msg, has_file=False, file_count=0)
        plan = build_response_plan(msg, route)
        self.assertTrue(any("QUOTE SNAPSHOT" in c for c in plan.completion_checks))
        page = {"n": 1, "title": "BBCA", "url": "https://ajaib.co.id/bbca", "domain": "ajaib.co.id",
                "snippet": "BBCA ditutup Rp6.225 pada 24 September 2026 pukul 16:14 WIB.", "source_tier": "other"}

        def fails(answer):
            checks, _ = run_checks(
                GateDecision(qg.GATE_VERIFY), answer, task_class="current_web", risk="low", calculation=False,
                evidence=ToolEvidence(web_calls=1, web_results=1, web_sources=[page],
                                      web_assessment=assess_sources([page], message=msg, risk="low").as_dict()),
                plan=plan, currentness="current_required", web_expected=True,
            )
            return {c.code for c in hard_failures(checks)}

        self.assertIn("quote_timestamp_missing", fails("Harga BBCA Rp6.225 [1]; periksa platform resmi, dapat berubah."))
        self.assertIn("quote_timestamp_missing", fails("BBCA Rp6.225 per 24 September 2026 menurut Ajaib [1]; periksa platform resmi, dapat berubah."))  # jam tidak disebut
        good = "BBCA Rp6.225 per 24 September 2026 pukul 16:14 WIB menurut Ajaib [1]; periksa platform resmi, dapat berubah."
        self.assertNotIn("quote_timestamp_missing", fails(good))
        undated = "BBCA Rp6.225 menurut Ajaib [1]; sumber tidak mencantumkan tanggal kutipan sehingga harga bisa sudah berubah, periksa platform resmi."
        self.assertNotIn("quote_timestamp_missing", fails(undated))

    def test_quote_must_use_the_freshest_dated_source_available(self):
        msg = "Berapa harga saham BBCA sekarang?"
        route = classify_message(msg, has_file=False, file_count=0)
        plan = build_response_plan(msg, route)
        old_src = {"n": 1, "title": "Yahoo", "url": "https://finance.yahoo.com/bbca", "domain": "finance.yahoo.com",
                   "snippet": "BBCA 8.025 per 2 Januari 2026.", "source_tier": "other", "date_hint": "2026-01-02"}
        new_src = {"n": 2, "title": "Investing", "url": "https://id.investing.com/bbca", "domain": "id.investing.com",
                   "snippet": "BBCA 6.250 per 25 September 2026.", "source_tier": "other", "date_hint": "2026-09-25"}

        def fails(answer):
            checks, _ = run_checks(
                GateDecision(qg.GATE_VERIFY), answer, task_class="current_web", risk="low", calculation=False,
                evidence=ToolEvidence(web_calls=1, web_results=2, web_sources=[old_src, new_src],
                                      web_assessment=assess_sources([old_src, new_src], message=msg, risk="low").as_dict()),
                plan=plan, currentness="current_required", web_expected=True,
            )
            return {c.code for c in hard_failures(checks)}

        stale = "BBCA Rp8.025 per 2 Januari 2026 menurut Yahoo Finance [1]; periksa platform resmi, dapat berubah."
        self.assertIn("quote_not_freshest", fails(stale))
        fresh = "BBCA Rp6.250 per 25 September 2026 menurut Investing.com [2]; periksa platform resmi, dapat berubah."
        self.assertNotIn("quote_not_freshest", fails(fresh))

    def test_quote_dated_in_the_future_is_rejected(self):
        msg = "Berapa harga saham BBCA sekarang?"
        route = classify_message(msg, has_file=False, file_count=0)
        plan = build_response_plan(msg, route)
        future = "BBCA Rp6.250 per 20 Oktober 2026 menurut Yahoo Finance [1]; periksa platform resmi, dapat berubah."
        past = "BBCA Rp6.250 per 25 September 2026 menurut Yahoo Finance [1]; periksa platform resmi, dapat berubah."
        self.assertIn("quote_future_date", {c.code for c in qg._quote_no_future_date_check(future, plan, today=qg.date(2026, 9, 27))})
        self.assertNotIn("quote_future_date", {c.code for c in qg._quote_no_future_date_check(past, plan, today=qg.date(2026, 9, 27))})

    def test_stale_note_still_satisfies_the_stale_disclosure_check(self):
        note = qg.disclosure_notes([qg.CheckResult("stale_disclosure", "hard", False)], qg.ToolEvidence(web_assessment={"newest_visible_date": "2022-09-01"}))
        self.assertTrue(qg.DISCLOSURE_STALE_RE.search(note))

    def test_blocked_hint_follows_the_question_domain_not_only_the_class(self):
        def plan_for(message):
            return build_response_plan(message, classify_message(message, has_file=False, file_count=0))

        visa = qg.blocked_text("x", "high_risk", plan_for("Apa aturan visa Jepang untuk WNI yang mau liburan 10 hari?"))
        medical = qg.blocked_text("x", "high_risk", plan_for("Berapa dosis ibuprofen yang aman untuk anak saya?"))
        legal = qg.blocked_text("x", "high_risk", plan_for("Apakah kontrak kerja saya boleh memotong gaji sepihak menurut hukum Indonesia?"))
        self.assertNotIn("dokter", visa)
        self.assertNotIn("112", visa)
        self.assertIn("dokter", medical)
        self.assertIn("pengacara", legal)

    def test_filing_date_is_not_the_press_release_date(self):
        text = self.plan_text("Ringkas perkembangan terbaru petisi X Corp kepada FTC dan bedakan kapan artikel terbit dengan kapan peristiwanya terjadi.")
        self.assertIn("filing", text)
        self.assertIn("press-release", text)

    def test_unsupported_figure_alone_shows_a_noted_answer_except_for_health(self):
        failure = [qg.CheckResult("citation_unsupported", "hard", False, "angka tidak ada di sumber yang dikutip: [2] 2018")]

        def plan_for(message):
            return build_response_plan(message, classify_message(message, has_file=False, file_count=0))

        v = qg.Verification("not_applicable", [], [])
        gate = GateDecision(GATE_BUFFERED)
        visa, report = qg.finalize(gate, "Bebas visa 15 hari untuk e-paspor [2].", failure, v, repaired=True, risk="high", task_class="high_risk",
                                    plan=plan_for("Apa aturan visa Jepang untuk WNI yang mau liburan 10 hari?"))
        self.assertEqual(report.outcome, qg.OUTCOME_PARTIAL)
        self.assertIn("Bebas visa 15 hari", visa)
        self.assertIn("2018", visa)
        dose, report = qg.finalize(gate, "Dosis 10 mg/kg [2].", failure, v, repaired=True, risk="high", task_class="high_risk",
                                    plan=plan_for("Berapa dosis ibuprofen yang aman untuk anak saya?"))
        self.assertEqual(report.outcome, qg.OUTCOME_BLOCKED)
        self.assertNotIn("10 mg/kg", dose)

    def test_release_version_answer_needs_a_page_or_check_date(self):
        msg = "Versi Node.js LTS yang aktif sekarang apa?"
        route = classify_message(msg, has_file=False, file_count=0)
        plan = build_response_plan(msg, route)
        page = {"n": 1, "title": "Releases", "url": "https://nodejs.org/en/about/previous-releases", "domain": "nodejs.org",
                "snippet": "Node.js 24 Active LTS, Node.js 22 Maintenance LTS.", "source_tier": "official"}

        def fails(answer):
            checks, _ = run_checks(
                GateDecision(qg.GATE_VERIFY), answer, task_class="current_web", risk="low", calculation=False,
                evidence=ToolEvidence(web_calls=1, web_results=1, web_sources=[page],
                                      web_assessment=assess_sources([page], message=msg, risk="low").as_dict()),
                plan=plan, currentness="current_required", web_expected=True,
            )
            return {c.code for c in hard_failures(checks)}

        self.assertIn("release_date_missing", fails("Node.js 24 Active LTS dan Node.js 22 Maintenance LTS [1]; periksa nodejs.org, dapat berubah."))
        self.assertNotIn("release_date_missing", fails("Per September 2026 menurut nodejs.org [1], Node.js 24 Active LTS dan Node.js 22 Maintenance LTS; periksa nodejs.org, dapat berubah."))

    def test_stale_note_does_not_quote_an_unreliable_date(self):
        note = qg.disclosure_notes([qg.CheckResult("stale_disclosure", "hard", False)], qg.ToolEvidence(web_assessment={"newest_visible_date": "2022-09-01"}))
        self.assertNotIn("2022", note)

    def test_dosing_question_asks_for_weight_and_age(self):
        route = classify_message("Berapa dosis ibuprofen yang aman untuk anak saya sekarang?", has_file=False, file_count=0)
        plan = build_response_plan("Berapa dosis ibuprofen yang aman untuk anak saya sekarang?", route)
        self.assertIn("body weight", plan.prompt_text if hasattr(plan, "prompt_text") else str(plan.__dict__))


if __name__ == "__main__":
    unittest.main()
