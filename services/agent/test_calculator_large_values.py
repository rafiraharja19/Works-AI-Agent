"""Regresi: hasil besar di tool `calculate` tidak boleh menjatuhkan chat (decimal.InvalidOperation di _display_id).

Jalankan dari Backend/ai: GEMINI_API_KEY=x python -m unittest test_calculator_large_values
"""

import unittest
from decimal import Decimal

from tools_calculator import _display_id, dispatch_calculator_tool_call


def _call(*expressions: str) -> dict:
    items = [{"label": f"v{i}", "expression": expression} for i, expression in enumerate(expressions, 1)]
    response, staged = dispatch_calculator_tool_call("calculate", {"expressions": items})
    assert staged is None
    return response


class LargeValueTests(unittest.TestCase):
    def test_two_to_the_hundred_does_not_raise(self) -> None:
        response = _call("2^100")
        self.assertEqual(response["status"], "ok")
        result = response["results"][0]
        self.assertEqual(result["value"], "1267650600228229401496703205376")
        self.assertEqual(result["value_id_2dp"], "1.267.650.600.228.229.401.496.703.205.376,00")

    def test_hundredth_fibonacci_sized_integer(self) -> None:
        response = _call("354224848179261915075 + 0")
        self.assertEqual(response["status"], "ok")
        self.assertEqual(response["results"][0]["value_id_2dp"], "354.224.848.179.261.915.075,00")

    def test_display_handles_the_maximum_allowed_magnitude(self) -> None:
        text = _display_id(Decimal("1e100"))
        self.assertTrue(text.startswith("10.000."))
        self.assertTrue(text.endswith(",00"))
        self.assertEqual(_display_id(Decimal("-1e100"))[0], "-")

    def test_small_and_ordinary_values_are_unchanged(self) -> None:
        self.assertEqual(_display_id(Decimal("1234567.891")), "1.234.567,89")
        self.assertEqual(_display_id(Decimal("0.5")), "0,50")
        self.assertEqual(_display_id(Decimal("-3.14159")), "-3,14")
        self.assertEqual(_display_id(Decimal("0")), "0,00")

    def test_one_large_item_does_not_affect_the_others(self) -> None:
        response = _call("2^100", "7 * 6", "10 / 4")
        self.assertEqual(response["status"], "ok")
        self.assertEqual([r["value"] for r in response["results"]][1:], ["42", "2.5"])

    def test_beyond_limit_is_reported_as_an_item_error_not_a_crash(self) -> None:
        response = _call("10^101", "2 + 2")
        self.assertEqual(response["status"], "partial")
        self.assertEqual(response["results"][0]["value"], "4")
        self.assertEqual(len(response["errors"]), 1)


if __name__ == "__main__":
    unittest.main()
