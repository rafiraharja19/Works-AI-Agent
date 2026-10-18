"""Tes akses dan otoritas sumber Phase 226, deterministik tanpa jaringan."""

import json
import os
import unittest
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch

from response_planner import _source_policy_instruction, build_response_plan
from schemas import RouteResult
from source_policy import (
    LEVEL_PRIMARY_CREDIBLE,
    LEVEL_PRIMARY_INDEPENDENT,
    LEVEL_SINGLE_PRIMARY,
    SourceAssessment,
    assess_sources,
    official_required,
    source_access_checks_enabled,
)


FLAG = "AI_SOURCE_ACCESS_CHECKS"
DISABLED_VALUES = ("0", "false", "no", "off", " FALSE ", " No ", "OFF")
ACCESS_CHECK = (
    "Say only what you actually read: search results are snippets, and only a `page_extract` is page text. "
    "Never claim to have read a full article, PDF, or journal whose text was not returned; describe a "
    "snippet-only source as such."
)
OFFICIAL_CHECK = (
    "This asks for an official rule, policy, or rate: base the answer on the issuing body's own site. "
    "If the results are only media reports, search again with `domains` set to that body's site; if none "
    "is found, say the answer rests on media reports and point to the official site."
)
SOURCE_REQUEST_CHECK = (
    "The user asks for a source. Name the primary authority or original publisher behind this fact "
    "(for example IUPAC, the publisher, the ministry) rather than aggregators such as Goodreads, "
    "Wikipedia, Studocu, or blogs. Do not write a URL or DOI unless it came from a tool result in this "
    "conversation; offer to look the link up with web search if they need it."
)
OFFICIAL_NOTE = (
    "Topik ini aturan/kebijakan/data resmi: jawaban harus bersandar pada situs lembaga penerbitnya. "
    "Cari lagi dengan `domains` berisi situs resmi lembaga itu (mis. lpdp.kemenkeu.go.id, kemdikbud.go.id, "
    "bi.go.id). Bila tetap tidak ditemukan, katakan bahwa jawaban bersandar pada pemberitaan media, "
    "sebut medianya, dan arahkan ke situs resmi."
)
LEGACY_BASE = (
    "Source policy: prefer the official/primary source. Every `web_search` result has a `source_tier` "
    "(official, credible, other) and the response carries `source_assessment`; obey its `instructions`. "
    "Keep the event date apart from the publication date and never present an article date as the event date. "
    "If sources disagree, never merge them silently: report each value with its source and date and say which is "
    "newer or more authoritative. Cite a claim with [n] right after the claim, not only at the end."
)
LEGACY_SUFFIXES = {
    LEVEL_SINGLE_PRIMARY: " A single official/primary source is enough for a low-risk direct fact.",
    LEVEL_PRIMARY_CREDIBLE: (
        " The claim affects a time or cost decision: confirm with a primary source plus one credible source. "
        "If the second search fails, say that the answer is confirmed by only one source."
    ),
    LEVEL_PRIMARY_INDEPENDENT: (
        " This is a high-risk or contested topic: you need an official/primary source PLUS one independent "
        "source. If the second search finds no independent source, say plainly that the claim is confirmed by a "
        "single source only, lower your certainty, and point to the official source or a professional."
    ),
}
ROUTE = RouteResult(intent="general", complexity="standard", needs_tasKU_data=False, model="m")
FESTIVAL = "Berita terbaru festival film Jakarta"
MEDIA_RESULTS = [
    {
        "url": "https://www.kompas.com/edu/read/beasiswa",
        "title": "Perubahan beasiswa mahasiswa nasional",
        "content": "Cuplikan pemberitaan perubahan beasiswa mahasiswa nasional.",
    },
    {
        "url": "https://tirto.id/perubahan-beasiswa",
        "title": "Pemberitaan beasiswa mahasiswa nasional",
        "content": "Cuplikan media tentang perubahan beasiswa mahasiswa nasional.",
    },
]
OFFICIAL_RESULT = {
    "url": "https://lpdp.kemenkeu.go.id/beasiswa/ketentuan",
    "title": "Ketentuan beasiswa LPDP",
    "content": "Cuplikan ketentuan dari lembaga penerbit beasiswa.",
}


def _load_case_messages() -> dict[str, str]:
    ids = {
        "ST-POL17-001", "ST-POL17-002", "ST-POL17-003", "ST-POL17-004",
        "ST-POL20-007", "ST-POL08-008",
    }
    cases = {}
    path = Path(__file__).parent / "evaluation" / "style_cases.jsonl"
    with path.open(encoding="utf-8-sig") as handle:
        for line in handle:
            if line.strip():
                case = json.loads(line)
                if case["id"] in ids:
                    cases[case["id"]] = case["turns"][0]
    if set(cases) != ids:
        raise AssertionError(f"Kasus sumber wajib tidak lengkap: {sorted(ids - set(cases))}")
    return cases


CASES = _load_case_messages()


def _plan(message: str, route: RouteResult = ROUTE, *, web_search_available: bool = True):
    return build_response_plan(message, route, web_search_available=web_search_available)


def _policy_check(plan) -> str:
    checks = [check for check in plan.completion_checks if check.startswith("Source policy:")]
    if len(checks) != 1:
        raise AssertionError(f"Harus ada satu check source policy, ditemukan {len(checks)}")
    return checks[0]


class SourceAccessTests(unittest.TestCase):
    def setUp(self) -> None:
        flag = patch.dict(os.environ, {FLAG: "1"})
        flag.start()
        self.addCleanup(flag.stop)

    def test_official_required_mandatory_positives(self):
        for message in (
            CASES["ST-POL17-003"],
            CASES["ST-POL17-004"],
            "Apa syarat pendaftaran beasiswa KIP Kuliah 2027?",
            "Kebijakan visa pelajar Jepang terbaru seperti apa?",
        ):
            with self.subTest(message=message):
                self.assertTrue(official_required(message))
                self.assertTrue(official_required(message.upper()))

    def test_official_required_mandatory_negatives(self):
        for message in (
            CASES["ST-POL20-007"],
            CASES["ST-POL08-008"],
            FESTIVAL,
            "Apa itu kebijakan moneter?",
        ):
            with self.subTest(message=message):
                self.assertFalse(official_required(message))
                self.assertFalse(official_required(message.upper()))

    def test_official_keywords_and_beasiswa_recency(self):
        for phrase in (
            "peraturan", "regulasi", "undang-undang", "surat edaran", "suku bunga acuan",
            "BI-Rate", "BIRATE", "kalender akademik", "aturan nasional",
            "pedoman untuk seleksi mahasiswa beasiswa", "beasiswa terbaru", "beasiswa tahun ini",
            "beasiswa untuk mahasiswa nasional 2027",
        ):
            with self.subTest(phrase=phrase):
                self.assertTrue(official_required(f"Jelaskan {phrase}."))
        self.assertFalse(official_required("Jelaskan pedoman untuk seleksi calon mahasiswa beasiswa."))
        self.assertFalse(official_required("Jelaskan beasiswa untuk calon mahasiswa tingkat akhir 2027."))
        self.assertFalse(official_required("Bagaimana aturanperaturan bekerja?"))

    def test_source_assessment_requirement_default_and_serialization(self):
        assessment = SourceAssessment(required=LEVEL_SINGLE_PRIMARY)
        self.assertFalse(assessment.official_required)
        self.assertIs(assessment.as_dict()["official_required"], False)

    def test_media_only_official_topic_requires_domains_retry(self):
        assessment = assess_sources(MEDIA_RESULTS, message=CASES["ST-POL17-004"])
        self.assertEqual(assessment.required, LEVEL_SINGLE_PRIMARY)
        self.assertFalse(assessment.meets_policy)
        self.assertTrue(assessment.official_required)
        self.assertEqual(assessment.official, 0)
        self.assertIn(OFFICIAL_NOTE, assessment.notes)
        self.assertIn("domains", " ".join(assessment.notes))
        self.assertIs(assessment.as_dict()["official_required"], True)
        self.assertIn(OFFICIAL_NOTE, assessment.as_dict()["instructions"])

    def test_issuing_body_source_satisfies_official_topic(self):
        assessment = assess_sources(MEDIA_RESULTS + [OFFICIAL_RESULT], message=CASES["ST-POL17-004"])
        self.assertTrue(assessment.meets_policy)
        self.assertTrue(assessment.official_required)
        self.assertEqual(assessment.official, 1)
        self.assertNotIn(OFFICIAL_NOTE, assessment.notes)

    def test_nonofficial_topic_assessment_matches_legacy(self):
        enabled = assess_sources(MEDIA_RESULTS, message=FESTIVAL)
        with patch.dict(os.environ, {FLAG: "off"}):
            legacy = assess_sources(MEDIA_RESULTS, message=FESTIVAL)
        self.assertTrue(enabled.meets_policy)
        self.assertFalse(enabled.official_required)
        self.assertEqual(enabled.as_dict(), legacy.as_dict())

    def test_official_requirement_keeps_existing_level_requirements(self):
        for message, risk, level in (
            ("Berapa biaya pendaftaran menurut aturan beasiswa nasional?", "low", LEVEL_PRIMARY_CREDIBLE),
            (CASES["ST-POL17-004"], "high", LEVEL_PRIMARY_INDEPENDENT),
        ):
            with self.subTest(level=level):
                insufficient = assess_sources([OFFICIAL_RESULT], message=message, risk=risk)
                sufficient = assess_sources([OFFICIAL_RESULT, MEDIA_RESULTS[0]], message=message, risk=risk)
                self.assertEqual(insufficient.required, level)
                self.assertTrue(insufficient.official_required)
                self.assertFalse(insufficient.meets_policy)
                self.assertTrue(sufficient.meets_policy)

    def test_two_credible_reports_still_need_an_official_source(self):
        message = "Berapa biaya pendaftaran menurut aturan beasiswa nasional?"
        reports = [MEDIA_RESULTS[0], {
            "url": "https://www.reuters.com/world/beasiswa",
            "title": "Pemberitaan beasiswa",
            "content": "Cuplikan media tentang pendaftaran beasiswa.",
        }]
        with patch.dict(os.environ, {FLAG: "off"}):
            legacy = assess_sources(reports, message=message)
        enabled = assess_sources(reports, message=message)
        self.assertEqual(enabled.required, LEVEL_PRIMARY_CREDIBLE)
        self.assertTrue(legacy.meets_policy)
        self.assertFalse(enabled.meets_policy)
        self.assertTrue(enabled.official_required)

    def test_official_web_plans_include_access_and_issuing_body_checks(self):
        for case_id in ("ST-POL17-003", "ST-POL17-004"):
            with self.subTest(case_id=case_id):
                plan = _plan(CASES[case_id])
                self.assertTrue(plan.requires_web_search)
                self.assertIn(ACCESS_CHECK, _policy_check(plan))
                self.assertIn(OFFICIAL_CHECK, _policy_check(plan))
                self.assertNotIn(SOURCE_REQUEST_CHECK, plan.completion_checks)

    def test_nonofficial_web_plan_adds_only_access_check(self):
        plan = _plan(FESTIVAL)
        self.assertTrue(plan.requires_web_search)
        self.assertIn(ACCESS_CHECK, _policy_check(plan))
        self.assertNotIn(OFFICIAL_CHECK, _policy_check(plan))
        self.assertNotIn(SOURCE_REQUEST_CHECK, plan.completion_checks)

    def test_stable_corpus_source_requests_get_primary_authority_check(self):
        for case_id in ("ST-POL17-001", "ST-POL17-002"):
            with self.subTest(case_id=case_id):
                plan = _plan(CASES[case_id])
                self.assertFalse(plan.requires_web_search)
                self.assertIn(SOURCE_REQUEST_CHECK, plan.completion_checks)
                self.assertEqual(plan.completion_checks.count(SOURCE_REQUEST_CHECK), 1)

    def test_source_request_verbs_and_reference_terms_are_case_insensitive(self):
        for verb in ("sebutkan", "sertakan", "berikan", "beri", "cantumkan", "tunjukkan", "tambahkan"):
            for noun in ("sumber", "rujukan", "referensi"):
                with self.subTest(verb=verb, noun=noun):
                    plan = _plan(f"Jumlah sisi segitiga adalah tiga. {verb.upper()} {noun.upper()}.")
                    self.assertFalse(plan.requires_web_search)
                    self.assertIn(SOURCE_REQUEST_CHECK, plan.completion_checks)
        plan = _plan("Jumlah sisi segitiga adalah tiga. Sebutkan nama otoritas primer sumber.")
        self.assertIn(SOURCE_REQUEST_CHECK, plan.completion_checks)

    def test_source_request_descriptions_match_without_request_verb(self):
        for phrase in (
            "sumber rujukan", "rujukan rujukan", "referensi rujukan", "sumber yang bisa",
            "rujukan yang dapat", "referensi yang sesuai", "sumber yang terpercaya", "sumber yang valid",
        ):
            with self.subTest(phrase=phrase):
                plan = _plan(f"Jumlah sisi segitiga adalah tiga, dengan {phrase.upper()} saya cek.")
                self.assertFalse(plan.requires_web_search)
                self.assertIn(SOURCE_REQUEST_CHECK, plan.completion_checks)

    def test_source_word_without_a_source_request_gets_no_check(self):
        for message in (
            "Apa itu sumber daya alam?",
            "Apa itu referensi sel?",
            "Jumlah sisi segitiga adalah tiga. Sebutkan nama otoritas primer dan sumber.",
        ):
            with self.subTest(message=message):
                plan = _plan(message)
                self.assertFalse(plan.requires_web_search)
                self.assertNotIn(SOURCE_REQUEST_CHECK, plan.completion_checks)

    def test_tasku_casual_and_code_intents_skip_source_request_check(self):
        for route_intent, expected_intent in (
            ("REMINDER_QUERY", "tasku_data"), ("TASK_QUERY", "tasku_data"),
            ("CALENDAR_QUERY", "tasku_data"), ("CASUAL_CHAT", "casual"),
        ):
            with self.subTest(route_intent=route_intent):
                route = replace(ROUTE, intent=route_intent)
                plan = _plan(CASES["ST-POL17-002"], route)
                self.assertEqual(plan.response_intent, expected_intent)
                self.assertFalse(plan.requires_web_search)
                self.assertNotIn(SOURCE_REQUEST_CHECK, plan.completion_checks)
        code_plan = _plan("Tulis kode Python hello world. Sebutkan sumber rujukan.")
        self.assertEqual(code_plan.response_intent, "code")
        self.assertFalse(code_plan.requires_web_search)
        self.assertNotIn(SOURCE_REQUEST_CHECK, code_plan.completion_checks)

    def test_source_request_check_uses_actual_search_requirement(self):
        plan = _plan(CASES["ST-POL17-004"], web_search_available=False)
        self.assertFalse(plan.requires_web_search)
        self.assertIn(SOURCE_REQUEST_CHECK, plan.completion_checks)
        checks = " ".join(plan.completion_checks)
        self.assertNotIn(ACCESS_CHECK, checks)
        self.assertNotIn(OFFICIAL_CHECK, checks)

    def test_default_flag_enables_all_three_changes(self):
        with patch.dict(os.environ):
            os.environ.pop(FLAG, None)
            self.assertTrue(source_access_checks_enabled())
            assessment = assess_sources(MEDIA_RESULTS, message=CASES["ST-POL17-004"])
            self.assertTrue(assessment.official_required)
            self.assertFalse(assessment.meets_policy)
            web_plan = _plan(CASES["ST-POL17-004"])
            self.assertIn(ACCESS_CHECK, _policy_check(web_plan))
            self.assertIn(OFFICIAL_CHECK, _policy_check(web_plan))
            self.assertIn(SOURCE_REQUEST_CHECK, _plan(CASES["ST-POL17-002"]).completion_checks)

    def test_only_disabled_flag_values_disable_checks(self):
        for value in ("1", "true", "yes", "on", " TRUE ", "enabled", ""):
            with self.subTest(value=value), patch.dict(os.environ, {FLAG: value}):
                self.assertTrue(source_access_checks_enabled())

    def test_disabled_flag_restores_assessment_and_removes_three_changes(self):
        for value in DISABLED_VALUES:
            with self.subTest(value=value), patch.dict(os.environ, {FLAG: value}):
                self.assertFalse(source_access_checks_enabled())
                self.assertTrue(official_required(CASES["ST-POL17-004"]))
                assessment = assess_sources(MEDIA_RESULTS, message=CASES["ST-POL17-004"])
                self.assertTrue(assessment.meets_policy)
                self.assertFalse(assessment.official_required)
                self.assertIs(assessment.as_dict()["official_required"], False)
                self.assertNotIn(OFFICIAL_NOTE, assessment.notes)
                for case_id in ("ST-POL17-001", "ST-POL17-002", "ST-POL17-003", "ST-POL17-004"):
                    checks = " ".join(_plan(CASES[case_id]).completion_checks)
                    for addition in (ACCESS_CHECK, OFFICIAL_CHECK, SOURCE_REQUEST_CHECK):
                        self.assertNotIn(addition, checks, case_id)

    def test_disabled_flag_restores_exact_legacy_source_policy_instruction(self):
        for value in DISABLED_VALUES:
            with self.subTest(value=value), patch.dict(os.environ, {FLAG: value}):
                for level, suffix in LEGACY_SUFFIXES.items():
                    self.assertEqual(
                        _source_policy_instruction(level, CASES["ST-POL17-004"]), LEGACY_BASE + suffix,
                    )
                    self.assertEqual(_source_policy_instruction(level), LEGACY_BASE + suffix)

    def test_flag_changes_only_the_three_requested_planner_additions(self):
        for message in (
            CASES["ST-POL17-001"], CASES["ST-POL17-002"], CASES["ST-POL17-003"],
            CASES["ST-POL17-004"], FESTIVAL,
        ):
            with self.subTest(message=message):
                enabled = _plan(message)
                with patch.dict(os.environ, {FLAG: "off"}):
                    legacy = _plan(message)
                checks_without_additions = tuple(
                    check.replace(" " + ACCESS_CHECK, "").replace(" " + OFFICIAL_CHECK, "")
                    for check in enabled.completion_checks if check != SOURCE_REQUEST_CHECK
                )
                self.assertEqual(replace(enabled, completion_checks=checks_without_additions), legacy)


if __name__ == "__main__":
    unittest.main()
