"""Unittest standalone (tanpa pytest) untuk tools_calculator.

Jalankan: python Backend/ai/test_tools_calculator.py
"""

import time
import unittest
from decimal import Decimal

import tools_calculator as calc
from tools_calculator import CalculationError, dispatch_calculator_tool_call, evaluate_expression


class ExponentLimitTests(unittest.TestCase):
    def test_daily_compounding_effective_annual_rate(self):
        value = evaluate_expression("(1 + 0.1175/365)^365 - 1")
        self.assertEqual(str(value)[:10], "0.12466036")

    def test_monthly_mortgage_factor_360(self):
        value = evaluate_expression("(1 + 0.06/12)^360")
        self.assertEqual(str(value)[:8], "6.022575")

    def test_exponent_at_limit_is_accepted(self):
        self.assertEqual(evaluate_expression("1^1000"), Decimal("1"))

    def test_exponent_above_limit_is_rejected(self):
        with self.assertRaises(CalculationError):
            evaluate_expression("1^1001")

    def test_negative_exponent_beyond_limit_is_rejected(self):
        with self.assertRaises(CalculationError):
            evaluate_expression("2^-1001")

    def test_nested_power_is_rejected(self):
        with self.assertRaises(CalculationError):
            evaluate_expression("9^9^9")

    def test_result_above_cap_is_rejected(self):
        with self.assertRaises(CalculationError):
            evaluate_expression("99999999999999999999^1000")
        with self.assertRaises(CalculationError):
            evaluate_expression("(2^1000)^1000")

    def test_worst_case_is_fast(self):
        start = time.perf_counter()
        for _ in range(20):
            evaluate_expression("1.0000000001^1000")
        self.assertLess(time.perf_counter() - start, 0.5)


class BehaviourUnchangedTests(unittest.TestCase):
    def test_small_powers(self):
        self.assertEqual(evaluate_expression("2^10"), Decimal("1024"))
        self.assertEqual(evaluate_expression("10000000*(1+0.08)^5"), Decimal("14693280.768"))

    def test_fractional_and_negative_exponent(self):
        self.assertEqual(evaluate_expression("4^0.5"), Decimal("2"))
        self.assertEqual(evaluate_expression("2^-2"), Decimal("0.25"))

    def test_only_arithmetic_allowed(self):
        with self.assertRaises(CalculationError):
            evaluate_expression("pow(2, 3)")

    def test_expression_length_cap(self):
        with self.assertRaises(CalculationError):
            evaluate_expression("1+" * 200 + "1")

    def test_dispatch_returns_ok_for_365(self):
        payload, _ = dispatch_calculator_tool_call(
            "calculate",
            {"expressions": [{"label": "ear", "expression": "(1 + 0.1175/365)^365 - 1"}]},
        )
        self.assertEqual(payload["status"], "ok")
        self.assertEqual(payload["errors"], [])

    def test_limit_constant(self):
        self.assertEqual(calc.MAX_ABS_EXPONENT, Decimal("1000"))


class StringItemTests(unittest.TestCase):
    def call(self, items):
        payload, staged = dispatch_calculator_tool_call("calculate", {"expressions": items})
        self.assertIsNone(staged)
        return payload

    def test_label_equals_expression_string_is_accepted(self):
        payload = self.call(["cf2 = 45 / (1 + 0.12)^2", "npv = -110 + 40/1.12 + 45/1.12^2 + 50/1.12^3"])
        self.assertEqual(payload["status"], "ok")
        self.assertEqual([r["label"] for r in payload["results"]], ["cf2", "npv"])
        self.assertTrue(payload["results"][0]["value"].startswith("35.8737"))
        self.assertTrue(payload["results"][1]["value"].startswith("-2.8229774"))

    def test_plain_string_expression_gets_generated_label(self):
        payload = self.call(["17 + 28"])
        self.assertEqual(len(payload["results"]), 1)
        self.assertEqual(
            {k: payload["results"][0][k] for k in ("label", "expression", "value")},
            {"label": "item_1", "expression": "17 + 28", "value": "45"},
        )

    def test_object_items_still_work_and_can_mix_with_strings(self):
        payload = self.call([{"label": "a", "expression": "2*3"}, "b = 10 - 4"])
        self.assertEqual([(r["label"], r["value"]) for r in payload["results"]], [("a", "6"), ("b", "6")])

    def test_equality_operator_is_not_treated_as_label(self):
        payload = self.call(["1 == 1"])
        self.assertEqual(payload["status"], "error")

    def test_unsafe_string_is_still_rejected(self):
        payload = self.call(["x = __import__('os').getcwd()"])
        self.assertEqual(payload["status"], "error")

    def test_non_string_non_object_item_is_still_an_error(self):
        payload = self.call([5])
        self.assertEqual(payload["status"], "error")

    def test_duplicate_string_labels_are_flagged(self):
        payload = self.call(["a = 1 + 1", "a = 2 + 2"])
        self.assertEqual(payload["status"], "partial")
        self.assertEqual(payload["errors"][0]["error"], "Label duplikat.")


class DisplayFormTests(unittest.TestCase):
    def test_value_id_2dp_is_copy_ready(self):
        payload, _ = dispatch_calculator_tool_call(
            "calculate",
            {"expressions": [
                {"label": "pv2", "expression": "45000000 / 1.12^2"},
                {"label": "npv", "expression": "-110000000 + 40000000/1.12 + 45000000/1.12^2 + 50000000/1.12^3"},
                {"label": "small", "expression": "0.004"},
            ]},
        )
        shown = {r["label"]: r["value_id_2dp"] for r in payload["results"]}
        self.assertEqual(shown["pv2"], "35.873.724,49")
        self.assertEqual(shown["npv"], "-2.822.977,41")
        self.assertEqual(shown["small"], "0,00")

    def test_unrounded_value_is_unchanged_and_rule_mentions_display_form(self):
        payload, _ = dispatch_calculator_tool_call("calculate", {"expressions": ["a = 45000000 / 1.12^2"]})
        self.assertTrue(payload["results"][0]["value"].startswith("35873724.4897"))
        self.assertIn("never use it in further arithmetic", payload["rounding_rule"])


if __name__ == "__main__":
    unittest.main()
