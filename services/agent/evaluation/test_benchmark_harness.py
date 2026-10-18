"""Tes harness benchmark tanpa API: keputusan pemberian tool web per case.

Jalankan: python Backend/ai/evaluation/test_benchmark_harness.py
"""

import sys
import unittest
from types import SimpleNamespace

from benchmark_models import WEB_CACHE_META_KEY, _needs_web, prefetch_web_fixture
from run_baseline import load_cases

CASES = {case["id"]: case for case in load_cases()}


class NeedsWebTests(unittest.TestCase):
    def test_search_declared_unavailable_gets_no_web_tool(self):
        self.assertFalse(_needs_web(CASES["CW-008"]))

    def test_search_available_cases_get_web_tool(self):
        for case_id in ("CW-003", "CW-007", "HR-002"):
            self.assertTrue(_needs_web(CASES[case_id]), case_id)

    def test_web_required_without_search_tool_is_unchanged(self):
        case = {"tools": {"available": ["table_artifact"], "fixtures": []}, "currentness": {"web_required": True}}
        self.assertTrue(_needs_web(case))

    def test_ar005_has_inline_data_and_needs_no_web(self):
        self.assertFalse(_needs_web(CASES["AR-005"]))

    def test_stable_case_gets_no_web_tool(self):
        self.assertFalse(_needs_web(CASES["SS-001"]))

    def test_only_cw008_is_switched_off(self):
        off = sorted(cid for cid, case in CASES.items() if "web_search_unavailable" in case["tools"].get("fixtures", []))
        self.assertEqual(off, ["CW-008"])


class WebFixtureCacheTests(unittest.TestCase):
    """Cache fixture web harus mengikuti prompt, bukan hanya ID case."""

    def setUp(self):
        self.calls = []

        def fake_tavily(query, include_images=False, num=5):
            self.calls.append(query)
            return {"results": [{"title": f"hasil untuk: {query}"}], "images": []}

        self.original = sys.modules.get("web_search")
        sys.modules["web_search"] = SimpleNamespace(tavily_search=fake_tavily)

    def tearDown(self):
        if self.original is None:
            sys.modules.pop("web_search", None)
        else:
            sys.modules["web_search"] = self.original

    @staticmethod
    def case(prompt):
        return {"id": "CW-999", "prompt": prompt}

    def test_first_call_fetches_and_records_prompt_hash(self):
        cache = {}
        fixture = prefetch_web_fixture(self.case("pertanyaan A"), cache)
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(cache["CW-999"], fixture)
        self.assertIn("CW-999", cache[WEB_CACHE_META_KEY])

    def test_same_prompt_uses_cache(self):
        cache = {}
        prefetch_web_fixture(self.case("pertanyaan A"), cache)
        prefetch_web_fixture(self.case("pertanyaan A"), cache)
        self.assertEqual(len(self.calls), 1)

    def test_changed_prompt_refetches_instead_of_reusing_stale_fixture(self):
        cache = {}
        prefetch_web_fixture(self.case("terapi baru Y"), cache)
        fixture = prefetch_web_fixture(self.case("metformin lini pertama"), cache)
        self.assertEqual(len(self.calls), 2)
        self.assertIn("metformin", fixture["results"][0]["title"])

    def test_legacy_entry_without_hash_is_treated_as_stale(self):
        cache = {"CW-999": {"results": [{"title": "lama"}], "images": []}}
        fixture = prefetch_web_fixture(self.case("pertanyaan A"), cache)
        self.assertEqual(len(self.calls), 1)
        self.assertNotEqual(fixture["results"][0]["title"], "lama")

    def test_meta_key_never_collides_with_a_case_id(self):
        self.assertNotIn(WEB_CACHE_META_KEY, CASES)


class JudgeEvidenceTests(unittest.TestCase):
    """Judge harus melihat fixture web yang sama dengan yang dilihat kandidat."""

    def test_judge_evidence_equals_generation_fixture(self):
        import json
        from benchmark_models import DEFAULT_WEB_CACHE
        from blind_score import load_web_evidence

        generation = json.loads(DEFAULT_WEB_CACHE.read_text(encoding="utf-8"))
        evidence = load_web_evidence()
        for case_id, value in generation.items():
            if case_id == WEB_CACHE_META_KEY:
                continue
            self.assertEqual(evidence[case_id], value, case_id)

    def test_case_without_web_tool_shows_no_web_fixture(self):
        from blind_score import case_evidence

        case = next(c for c in load_cases() if c["id"] == "CW-008")
        self.assertIsNone(case_evidence(case, {"CW-008": {"results": [{"title": "x"}]}})["web_search_fixture"])

    def test_case_with_web_tool_shows_fixture(self):
        from blind_score import case_evidence

        case = next(c for c in load_cases() if c["id"] == "CW-003")
        fx = {"results": [{"title": "x"}]}
        self.assertEqual(case_evidence(case, {"CW-003": fx})["web_search_fixture"], fx)


if __name__ == "__main__":
    unittest.main()
