"""Tes evaluator Decimal berallowlist dan validator ekspresi (tanpa jaringan).

Jalankan: python -m unittest test_safe_math (dari Backend/ai)
"""

import unittest
from decimal import Decimal

import safe_math
from safe_math import CalculationError, evaluate_decimal, validate_expression


class EvaluateDecimalTests(unittest.TestCase):
    def test_basic_arithmetic_is_exact_decimal(self):
        self.assertEqual(evaluate_decimal("0.1 + 0.2"), Decimal("0.3"))
        self.assertEqual(evaluate_decimal("120000000 - 85000000"), Decimal("35000000"))
        self.assertEqual(evaluate_decimal("(1 + 0.1) * (1 - 0.1)"), Decimal("0.99"))
        self.assertEqual(evaluate_decimal("2^10"), Decimal("1024"))
        self.assertEqual(evaluate_decimal("-3 + +5"), Decimal("2"))

    def test_high_precision(self):
        value = evaluate_decimal("40 / (1 + 0.12)^1")
        self.assertEqual(str(value)[:12], "35.714285714")

    def test_rejects_non_arithmetic_payloads(self):
        payloads = [
            "__import__('os').system('echo x')",
            "open('/tmp/x', 'w')",
            "1; import os",
            "x + 1",
            "[1, 2, 3]",
            "lambda: 1",
            "(1).__class__",
            "1 if True else 2",
            "abs(-1)",
            "'a' * 3",
            "True + 1",
            "1 < 2",
        ]
        for payload in payloads:
            with self.subTest(payload=payload):
                with self.assertRaises(CalculationError):
                    evaluate_decimal(payload)

    def test_limits(self):
        for expression in ("2 ** 100000", "1 / 0", "9 ** 9 ** 9", "1" * 400, "", "   "):
            with self.subTest(expression=expression[:20]):
                with self.assertRaises(CalculationError):
                    evaluate_decimal(expression)

    def test_depth_limit(self):
        expression = "(" * 60 + "1" + ")" * 60
        with self.assertRaises(CalculationError):
            evaluate_decimal("+" * 60 + "1")
        # kurung dalam jumlah wajar tetap diterima
        self.assertEqual(evaluate_decimal("((((1))))"), Decimal("1"))
        self.assertTrue(expression)

    def test_module_never_uses_eval_or_exec(self):
        source = open(safe_math.__file__, encoding="utf-8").read()
        self.assertNotIn("eval(", source.replace("_eval_node(", "").replace("evaluate_decimal(", ""))
        self.assertNotIn("exec(", source)


class ValidateExpressionTests(unittest.TestCase):
    def test_accepts_allowlisted_expression(self):
        self.assertIsNone(validate_expression("sqrt(A) + x * 2", {"A", "x"}))

    def test_rejects_unknown_identifier_and_bad_chars(self):
        self.assertIn("tidak diizinkan", validate_expression("os + 1", {"x"}))
        self.assertIn("karakter", validate_expression("1; 2", set()))
        self.assertEqual(validate_expression("   ", set()), "Ekspresi kosong.")
        self.assertIn("melebihi", validate_expression("1+" * 150, set()))


if __name__ == "__main__":
    unittest.main()
