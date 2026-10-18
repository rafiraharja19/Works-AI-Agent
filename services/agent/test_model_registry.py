"""Tes registry model Phase 5 (tanpa jaringan).

Jalankan: python -m unittest test_model_registry (dari Backend/ai)
"""

import os
import unittest
from unittest import mock

import model_registry as reg


class RegistryIntegrityTests(unittest.TestCase):
    def test_no_pro_or_placeholder_models(self):
        for spec in reg.MODELS.values():
            self.assertNotIn("pro", spec.id)
            self.assertTrue(spec.source_url.startswith("https://ai.google.dev/"))
            self.assertRegex(spec.source_date, r"^\d{4}-\d{2}-\d{2}$")
            self.assertGreater(spec.max_output_tokens, 0)

    def test_table_only_references_registered_models(self):
        for decision in reg.ROUTING_TABLE.values():
            self.assertIn(decision.primary, reg.MODELS)
            if decision.fallback:
                self.assertIn(decision.fallback, reg.MODELS)
                self.assertNotEqual(decision.fallback, decision.primary)
            self.assertTrue(decision.evidence)

    def test_every_phase4_class_is_mapped(self):
        for cls in (
            "simple_stable", "complex_stable", "current_web", "calculation",
            "file_extraction", "multi_source_ambiguity", "high_risk", "long_format_artifact",
        ):
            self.assertIn(cls, reg.ROUTING_TABLE)

    def test_approved_mapping_matches_phase103(self):
        table = reg.ROUTING_TABLE
        self.assertEqual(table["calculation"].primary, reg.MODEL_31)
        self.assertEqual(table["multi_source_ambiguity"].primary, reg.MODEL_35)
        self.assertEqual(table["file_extraction"].primary, reg.MODEL_31)  # 3.5 ditolak Codex 2026-09-27 (1 critical)
        for cls in ("calculation", "multi_source_ambiguity", "simple_stable", "complex_stable",
                    "file_extraction", "long_format_artifact"):
            self.assertEqual(table[cls].status, reg.STATUS_APPROVED, cls)

    def test_blocked_classes_are_not_claimed_approved(self):
        self.assertEqual(reg.ROUTING_TABLE["current_web"].status, reg.STATUS_UNAPPROVED_DEFAULT)
        # high_risk disetujui (2026-09-26) hanya untuk model 3.5; 3.1 ditolak sehingga fallback tidak terverifikasi.
        self.assertEqual(reg.ROUTING_TABLE["high_risk"].status, reg.STATUS_APPROVED)
        self.assertEqual(reg.ROUTING_TABLE["high_risk"].primary, reg.MODEL_35)
        self.assertFalse(reg.ROUTING_TABLE["high_risk"].fallback_verified)

    def test_fallback_to_blocked_model_is_flagged_unverified(self):
        self.assertFalse(reg.ROUTING_TABLE["calculation"].fallback_verified)
        self.assertFalse(reg.ROUTING_TABLE["multi_source_ambiguity"].fallback_verified)
        self.assertTrue(reg.ROUTING_TABLE["simple_stable"].fallback_verified)

    def test_unknown_class_falls_back_to_default(self):
        self.assertEqual(reg.decide("tidak-ada").task_class, reg.DEFAULT_TASK_CLASS)


class OutputBudgetTests(unittest.TestCase):
    def test_numeric_budgets_ordered_and_bounded(self):
        b = reg.OUTPUT_BUDGET_TOKENS
        self.assertLess(b[reg.PROFILE_COMPACT], b[reg.PROFILE_STANDARD])
        self.assertLess(b[reg.PROFILE_STANDARD], b[reg.PROFILE_DEEP])
        for profile in b:
            for model, spec in reg.MODELS.items():
                self.assertLessEqual(reg.output_budget(profile, model), spec.max_output_tokens)

    def test_standard_budget_has_headroom_over_observed_max(self):
        self.assertGreater(reg.OUTPUT_BUDGET_TOKENS[reg.PROFILE_STANDARD], reg.OBSERVED_MAX_OUTPUT_TOKENS)

    def test_unknown_profile_uses_standard(self):
        self.assertEqual(reg.output_budget("aneh", reg.MODEL_31), reg.OUTPUT_BUDGET_TOKENS[reg.PROFILE_STANDARD])


class LegacyAndModeTests(unittest.TestCase):
    def test_legacy_mapping_kept_as_is(self):
        self.assertEqual(reg.legacy_model("HIGH"), reg.MODEL_35)
        self.assertEqual(reg.legacy_model("MEDIUM"), reg.MODEL_31)
        self.assertEqual(reg.legacy_model("LOW"), reg.MODEL_31)
        self.assertEqual(reg.legacy_model("?"), reg.MODEL_31)

    def test_routing_mode_env(self):
        with mock.patch.dict(os.environ, {reg.ROUTING_MODE_ENV: "legacy"}):
            self.assertEqual(reg.routing_mode(), reg.ROUTING_MODE_LEGACY)
        with mock.patch.dict(os.environ, {reg.ROUTING_MODE_ENV: "REGISTRY"}):
            self.assertEqual(reg.routing_mode(), reg.ROUTING_MODE_REGISTRY)
        with mock.patch.dict(os.environ, {reg.ROUTING_MODE_ENV: "ngawur"}):
            self.assertEqual(reg.routing_mode(), reg.ROUTING_MODE_REGISTRY)
        env = {k: v for k, v in os.environ.items() if k != reg.ROUTING_MODE_ENV}
        with mock.patch.dict(os.environ, env, clear=True):
            self.assertEqual(reg.routing_mode(), reg.ROUTING_MODE_REGISTRY)


if __name__ == "__main__":
    unittest.main()
