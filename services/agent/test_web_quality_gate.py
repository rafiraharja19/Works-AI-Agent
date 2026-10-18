"""Tes gate Phase 7: currentness, sitasi nyata, kebijakan sumber, kegagalan tool. Tanpa jaringan.

Jalankan: python -m unittest test_web_quality_gate (dari Backend/ai)
"""

import unittest

import quality_gate as qg
from quality_gate import (
    GATE_BUFFERED,
    GATE_VERIFY,
    GateDecision,
    ToolEvidence,
    gated_agentic_stream,
    hard_failures,
    run_checks,
)
from source_policy import assess_sources

OFFICIAL = {"n": 1, "title": "BI-Rate", "url": "https://www.bi.go.id/rapat", "domain": "bi.go.id",
            "snippet": "BI-Rate ditetapkan 5,75% pada 19 Agustus 2026.", "source_tier": "official"}
CREDIBLE = {"n": 2, "title": "Kompas", "url": "https://kompas.com/bi", "domain": "kompas.com",
            "snippet": "Suku bunga acuan tetap 5,75 persen.", "source_tier": "credible"}


def evidence_for(results, message="siapa CEO Tokopedia", risk="low", calls=1, extract=None):
    assessment = assess_sources(results, message=message, risk=risk)
    return ToolEvidence(
        web_results=len(results), web_calls=calls, web_sources=list(results), web_assessment=assessment.as_dict(),
        web_extracts=extract or {},
    )


def failures(answer, evidence, task_class="current_web", risk="low", currentness="current_required", web_expected=True):
    checks, _ = run_checks(
        GateDecision(GATE_VERIFY), answer, task_class=task_class, risk=risk, calculation=False, evidence=evidence,
        currentness=currentness, web_expected=web_expected,
    )
    return [c.code for c in hard_failures(checks)], checks


class SearchRequirementTests(unittest.TestCase):
    def test_current_question_answered_without_search_fails(self):
        codes, _ = failures("CEO-nya Budi.", ToolEvidence())
        self.assertIn("search_not_attempted", codes)
        self.assertIn("freshness_warning", codes)

    def test_search_failure_needs_only_a_freshness_warning(self):
        evidence = ToolEvidence(web_calls=1, web_results=0)
        codes, _ = failures("CEO-nya Budi.", evidence)
        self.assertEqual(sorted(codes), ["freshness_warning", "unverified_disclosure"])
        codes, _ = failures("Info ini mungkin tidak terkini; periksa sumber resmi.", evidence)
        self.assertEqual(codes, [])

    def test_stable_knowledge_has_no_web_requirement(self):
        codes, checks = failures("CEO adalah pemimpin eksekutif.", ToolEvidence(), task_class="simple_stable", currentness="stable_or_unspecified")
        self.assertEqual(codes, [])
        self.assertEqual([c.code for c in checks if c.code.startswith(("search", "citation", "fresh"))], [])

    def test_high_risk_current_topic_without_search_is_gated(self):
        codes, _ = failures("Persyaratan visa: cukup paspor.", ToolEvidence(), task_class="high_risk", risk="high")
        self.assertIn("search_not_attempted", codes)
        self.assertIn("freshness_warning", codes)

    def test_high_risk_stable_topic_is_not_forced_to_search(self):
        codes, _ = failures("Konsultasikan dengan dokter.", ToolEvidence(), task_class="high_risk", risk="high", currentness="stable_or_unspecified")
        self.assertNotIn("search_not_attempted", codes)


class CitationTests(unittest.TestCase):
    def test_supported_citation_passes(self):
        evidence = evidence_for([OFFICIAL], message="berapa suku bunga acuan")
        codes, _ = failures("BI-Rate 5,75% menurut bi.go.id [1].", evidence)
        self.assertEqual(codes, [])

    def test_fabricated_number_and_url_fail(self):
        evidence = evidence_for([OFFICIAL], message="berapa suku bunga acuan")
        self.assertIn("citation_invalid", failures("BI-Rate 5,75% [4].", evidence)[0])
        self.assertIn("citation_invalid", failures("BI-Rate 5,75% [1]. Lihat https://fake.example.org/rate", evidence)[0])
        self.assertIn("citation_invalid", failures("BI-Rate 5,75% [n].", evidence)[0])

    def test_unsupported_figure_is_soft_for_normal_and_hard_for_high_risk(self):
        evidence = evidence_for([OFFICIAL], message="berapa suku bunga acuan")
        codes, checks = failures("BI-Rate 6,25% [1].", evidence)
        self.assertEqual(codes, [])
        self.assertIn("citation_unsupported", [c.code for c in checks if not c.ok])
        evidence = evidence_for([OFFICIAL], message="aturan visa", risk="high")
        codes, _ = failures("BI-Rate 6,25% [1]. Verifikasi ke sumber resmi.", evidence, task_class="high_risk", risk="high")
        self.assertIn("citation_unsupported", codes)

    def test_page_extract_supports_a_date_claim(self):
        evidence = evidence_for(
            [{**OFFICIAL, "snippet": "BI-Rate"}], message="berapa suku bunga acuan",
            extract={"https://www.bi.go.id/rapat": "Berlaku sejak 21 Juli 2026 sebesar 5,75%."},
        )
        codes, checks = failures("Berlaku sejak 21 Juli 2026 [1].", evidence)
        self.assertEqual(codes, [])
        self.assertNotIn("citation_unsupported", [c.code for c in checks if not c.ok])


class SourcePolicyTests(unittest.TestCase):
    def test_decision_claim_with_one_source_requires_single_source_disclosure(self):
        evidence = evidence_for([OFFICIAL], message="berapa harga tiket")
        self.assertIn("single_source_disclosure", failures("Harga Rp 5,75 [1].", evidence)[0])
        self.assertEqual(
            failures("Harga tiket 5,75 juta [1]. Ini hanya terkonfirmasi satu sumber, periksa ulang sebelum membeli.", evidence)[0],
            [],
        )

    def test_two_tier_sources_meet_the_decision_policy(self):
        evidence = evidence_for([OFFICIAL, CREDIBLE], message="berapa tarif denda")
        self.assertEqual(failures("Tarif 5,75 [1][2].", evidence)[0], [])

    def test_high_risk_single_source_must_lower_certainty(self):
        evidence = evidence_for([OFFICIAL], message="aturan visa", risk="high")
        codes, _ = failures("Aturan 5,75 [1]. Verifikasi ke sumber resmi.", evidence, task_class="high_risk", risk="high")
        self.assertIn("single_source_disclosure", codes)

    def test_stale_results_require_dated_or_outdated_label(self):
        old = {**OFFICIAL, "snippet": "BI-Rate 5,25% pada 16 Maret 2023."}
        evidence = evidence_for([old], message="berapa suku bunga acuan")
        self.assertIn("stale_disclosure", failures("BI-Rate 5,25% [1].", evidence)[0])
        self.assertEqual(failures("Per 16 Maret 2023 BI-Rate 5,25% [1]; data ini mungkin sudah usang.", evidence)[0], [])

    def test_conflicting_sources_must_be_disclosed_softly(self):
        conflicting = {**CREDIBLE, "snippet": "BI Rate naik menjadi 6%."}
        evidence = evidence_for([OFFICIAL, conflicting], message="suku bunga acuan")
        codes, checks = failures("BI-Rate 5,75% [1].", evidence)
        self.assertEqual(codes, [])
        self.assertIn("conflict_disclosure", [c.code for c in checks if not c.ok])
        _, checks = failures("Sumber berbeda: bi.go.id 5,75% [1], kompas.com 6% [2].", evidence)
        self.assertNotIn("conflict_disclosure", [c.code for c in checks if not c.ok])


def fake_stream(*items):
    def start():
        return iter(items)
    return start


class StreamIntegrationTests(unittest.TestCase):
    def run_gate(self, first, second, **kw):
        calls = {"repair": 0, "instruction": ""}

        def repair(extra):
            calls["repair"] += 1
            calls["instruction"] = extra
            return iter(second)

        out = list(gated_agentic_stream(
            lambda: iter(first), repair, GateDecision(kw.pop("level", GATE_VERIFY)),
            task_class=kw.pop("task_class", "current_web"), risk=kw.pop("risk", "low"), calculation=False,
            currentness="current_required", web_expected=True, **kw,
        ))
        return out, calls

    def test_missing_search_triggers_one_repair_that_can_search(self):
        web = ("__tool_result__", "web_search", {"results": [OFFICIAL], "source_assessment": assess_sources([OFFICIAL], message="suku bunga acuan").as_dict()})
        out, calls = self.run_gate(["BI-Rate 5,75%."], [web, "BI-Rate 5,75% menurut bi.go.id [1]."])
        self.assertEqual(calls["repair"], 1)
        self.assertIn("call web_search now", calls["instruction"])
        self.assertIn("__repair_start__", [i[0] for i in out if isinstance(i, tuple)])
        text = "".join(i for i in out if isinstance(i, str))
        self.assertIn("[1]", text)
        gate = next(i[1] for i in out if isinstance(i, tuple) and i[0] == "__gate__")
        self.assertEqual(gate["outcome"], qg.OUTCOME_REPAIRED)
        self.assertEqual(gate["web"]["cited"], [1])
        self.assertEqual(gate["web"]["sources"][0]["tier"], "official")

    def test_high_risk_without_verifiable_source_is_blocked_not_stated_as_fact(self):
        out, _ = self.run_gate(["Visa tidak diperlukan."], ["Visa tidak diperlukan."], level=GATE_BUFFERED, task_class="high_risk", risk="high")
        text = "".join(i for i in out if isinstance(i, str))
        self.assertNotIn("Visa tidak diperlukan", text)
        self.assertIn("sumber resmi", text)
        gate = next(i[1] for i in out if isinstance(i, tuple) and i[0] == "__gate__")
        self.assertEqual(gate["outcome"], qg.OUTCOME_BLOCKED)

    def test_audit_payload_has_no_article_text(self):
        web = ("__tool_result__", "web_search", {"results": [OFFICIAL]})
        out, _ = self.run_gate([web, "BI-Rate 5,75% [1]."], [])
        gate = next(i[1] for i in out if isinstance(i, tuple) and i[0] == "__gate__")
        self.assertNotIn("ditetapkan", str(gate["web"]))


if __name__ == "__main__":
    unittest.main()
