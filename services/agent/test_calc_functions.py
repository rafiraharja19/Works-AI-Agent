"""Tes fungsi rumus interaktif Calc v2 (Gerbang 2a). Nilai golden SAMA dengan `scripts/test-calc.ts` di frontend.

Jalankan: python -m unittest test_calc_functions (dari Backend/ai)
"""

import unittest

import calc_functions as cf
import calc_model as cm
import calc_tool as ct

# (ekspresi, nilai yang diharapkan) -- dikunci identik di Python dan TypeScript.
GOLDEN = [
    ("NPV(0.1,-1000,300,400,400,300,200)", 232.92000670595007),
    ("PMT(0.01,120,500000000)", 7173547.420129366),
    ("PMT(0,10,1000)", 100.0),
    ("FV(0.05,10,1000)", 1628.894626777442),
    ("PV(0.05,10,1628.894626777442)", 1000.0),
    ("FACT(5)", 120.0),
    ("FACT(0)", 1.0),
    ("NCR(5,2)", 10.0),
    ("NPR(5,2)", 20.0),
    ("NCR(10,0)", 1.0),
    ("FACT(3)+NCR(4,2)*2", 18.0),
]
ERRORS = ["FACT(171)", "FACT(-1)", "FACT(2.5)", "NCR(3,5)", "NPR(3,-1)", "NPV(-1,100)", "NPV(0.1)", "PMT(0.1,0,100)", "FV(-2,3,100)"]


class GoldenTests(unittest.TestCase):
    def test_golden_values(self):
        for expr, expected in GOLDEN:
            value = ct.evaluate_expression(expr, {})
            self.assertIsNotNone(value, expr)
            self.assertAlmostEqual(value, expected, delta=abs(expected) * 1e-12 + 1e-12, msg=expr)

    def test_domain_errors_are_none(self):
        for expr in ERRORS:
            self.assertIsNone(ct.evaluate_expression(expr, {}), expr)

    def test_names_are_uppercase_and_never_collide_with_ids(self):
        for name in cf.FUNCTION_NAMES:
            self.assertEqual(name, name.upper())
            self.assertIsNone(cm._ID_RE.match(name), name)


SERIES = {
    "x": [2.0, 4.0, 9.0],
    "y": [1.0, 2.0, 3.0],
    "cf": [-1000.0, 300.0, 400.0, 400.0, 300.0, 200.0],
    "a": [1.0, 0.0, 0.0],
    "b": [0.0, 1.0, 0.0],
    "one": [5.0],
    "pos": [100.0, 200.0],
    "w": [1.0, 2.0],
}
# Dikunci identik di scripts/test-calc.ts (frontend).
SERIES_GOLDEN = [
    ("IRR(cf)", 0.1925079322936697),
    ("IRR(-1000,300,400,400,300,200)", 0.1925079322936697),
    ("NPV(0.1,cf)", 232.92000670595007),
    ("NPV(0.1,-1000,x)", -988.1141998497369),
    ("SUM(x)", 15.0),
    ("MEAN(x)", 5.0),
    ("MEDIAN(x)", 4.0),
    ("MEDIAN(cf)", 300.0),
    ("COUNT(x)", 3.0),
    ("MIN(x)", 2.0),
    ("MAX(x)", 9.0),
    ("STD(x)", 3.605551275463989),
    ("STDP(x)", 2.943920288775949),
    ("VAR(x)", 13.0),
    ("VARP(x)", 8.666666666666666),
    ("AT(x,2)", 4.0),
    ("DOT(x,y)", 37.0),
    ("NORM(y)", 3.7416573867739413),
    ("CROSS(a,b,3)", 1.0),
    ("SUM(x^2)", 101.0),
    ("SUM((x-MEAN(x))^2)", 26.0),
    ("sqrt(SUM((x-MEAN(x))^2)/(COUNT(x)-1))", 3.605551275463989),
    ("SUM(x*y)", 37.0),
    ("SUM(sqrt(x))", 6.414213562373095),
    ("MAX(x/y)", 3.0),
    ("SUM(-x)", -15.0),
]
SERIES_ERRORS = [
    "STD(one)", "VAR(one)", "SUM(5)", "AT(x,0)", "AT(x,4)", "AT(x,1.5)", "DOT(x,w)", "CROSS(w,y,1)", "CROSS(a,b,4)",
    "IRR(pos)", "IRR(100)", "x", "x+w", "min(x)", "pow(x,2)", "NPV(0.1,x,w)*0+MEAN(5)", "FACT(x)", "NORM(5)",
]


class SeriesTests(unittest.TestCase):
    def test_series_golden_values(self):
        for expr, expected in SERIES_GOLDEN:
            value = ct.evaluate_expression(expr, dict(SERIES))
            self.assertIsNotNone(value, expr)
            self.assertAlmostEqual(value, expected, delta=abs(expected) * 1e-9 + 1e-12, msg=expr)

    def test_series_errors_are_none(self):
        for expr in SERIES_ERRORS:
            self.assertIsNone(ct.evaluate_expression(expr, dict(SERIES)), expr)

    def test_series_only_as_input_not_target(self):
        data = {
            "variables": [
                {"id": "x", "symbol": "x", "label": "Data", "values": [1, 2, 3]},
                {"id": "m", "symbol": "m", "label": "Rata-rata"},
            ],
            "equations": [{"id": "e1", "target": "m", "expr": "MEAN(x)", "latex": "@{m}=\bar{@{x}}"}],
        }
        model, error = cm.validate_model(data)
        self.assertIsNone(error)
        self.assertEqual(model["variables"][0]["values"], [1.0, 2.0, 3.0])
        self.assertIsNone(model["variables"][0]["value"])
        bad = {**data, "equations": [{**data["equations"][0], "target": "x", "expr": "MEAN(m)"}]}
        self.assertIsNone(cm.validate_model(bad)[0])

    def test_series_limits_and_types(self):
        base = {"variables": [{"id": "x", "symbol": "x", "values": [1]}, {"id": "m", "symbol": "m"}],
                "equations": [{"id": "e1", "target": "m", "expr": "SUM(x)", "latex": "@{m}=@{x}"}]}
        for values in ([], list(range(cm.MAX_SERIES + 1)), ["a"], [True], "1,2", [float("inf")]):
            data = {**base, "variables": [{**base["variables"][0], "values": values}, base["variables"][1]]}
            self.assertIsNone(cm.validate_model(data)[0], values)
        ok = {**base, "variables": [{**base["variables"][0], "values": list(range(cm.MAX_SERIES))}, base["variables"][1]]}
        self.assertIsNotNone(cm.validate_model(ok)[0])

    def test_tool_returns_value_tokens_only_for_scalars(self):
        data = {
            "variables": [
                {"id": "cf", "symbol": "CF", "label": "Arus kas", "unit": "Rp", "values": [-1000, 300, 400, 400, 300, 200]},
                {"id": "r", "symbol": "r", "label": "Diskonto", "value": 10, "unit": "%"},
                {"id": "npv", "symbol": "NPV", "label": "NPV", "unit": "Rp"},
            ],
            "equations": [{"id": "e1", "target": "npv", "expr": "NPV(r/100, cf)", "latex": "@{npv}=@{cf}+@{r}"}],
        }
        result, _ = ct.CalcSession().dispatch(ct.CALC_TOOL_NAME, data)
        self.assertEqual(result["status"], "ok", result)
        self.assertNotIn("cf", result["value_tokens"])
        self.assertTrue(result["value_tokens"]["npv"].startswith("[[val:npv|Rp 232,92"))


class ValidationTests(unittest.TestCase):
    def _model(self, expr):
        return {
            "variables": [{"id": "r", "symbol": "r", "value": 0.1}, {"id": "x", "symbol": "x"}],
            "equations": [{"id": "e1", "target": "x", "expr": expr, "latex": "@{x}=@{r}"}],
        }

    def test_functions_accepted_in_calc_models(self):
        for expr in ("NPV(r,-1000,300,400)", "PMT(r,12,1000)", "FACT(5)+r", "NCR(5,2)*r"):
            self.assertIsNotNone(cm.validate_model(self._model(expr))[0], expr)

    def test_unknown_function_still_rejected(self):
        for expr in ("EVAL(r)", "SUMX(r)", "npv(r,1)"):
            self.assertIsNone(cm.validate_model(self._model(expr))[0], expr)

    def test_chart_expressions_do_not_get_calc_functions(self):
        from safe_math import validate_expression

        self.assertIsNotNone(validate_expression("NPV(x,1)", {"x"}))


if __name__ == "__main__":
    unittest.main()


class MatrixAndCalculusValidationTests(unittest.TestCase):
    def _matrix_model(self, expr="DET(m)", shape=(2, 2), values=(1, 2, 3, 4)):
        return {
            "variables": [
                {"id": "m", "symbol": "M", "label": "Matriks", "values": list(values), "shape": list(shape) if shape else None},
                {"id": "d", "symbol": "d", "label": "Determinan"},
            ],
            "equations": [{"id": "e1", "target": "d", "expr": expr, "latex": "@{d}=@{m}"}],
        }

    def test_matrix_shape_is_validated(self):
        model, error = cm.validate_model(self._matrix_model())
        self.assertIsNone(error)
        self.assertEqual(model["variables"][0]["shape"], [2, 2])
        for shape, values in (((2, 3), (1, 2, 3, 4)), ((5, 1), (1, 2, 3, 4, 5)), ((0, 4), ()), ((2, 2), (1, 2, 3))):
            self.assertIsNone(cm.validate_model(self._matrix_model(shape=shape, values=values))[0], (shape, values))
        no_values = self._matrix_model()
        del no_values["variables"][0]["values"]
        self.assertIsNone(cm.validate_model(no_values)[0])

    def test_matrix_functions_are_accepted_and_evaluated(self):
        # m = [[1,2],[3,4]] (shape 2x2, lihat _matrix_model); nilai awal dipakai teks cadangan token (P5)
        expected = {"DET(m)": -2.0, "TRACE(m)": 5.0, "MAT(m,1,2)": 2.0, "INV(m,1,1)": -2.0, "MATMUL(m,m,1,1)": 7.0}
        for expr, value in expected.items():
            model, error = cm.validate_model(self._matrix_model(expr=expr))
            self.assertIsNone(error, expr)
            self.assertAlmostEqual(ct.initial_values(model)["d"], value, places=9, msg=expr)
        model, _ = cm.validate_model(self._matrix_model(expr="SOLVE(m,m,1)"))
        # b matriks: kolom pertama dipakai sebagai vektor ([1,3]) seperti di frontend, jadi x1 = 1
        self.assertAlmostEqual(ct.initial_values(model)["d"], 1.0, places=9)

    def _calculus_model(self, expr, extra_equations=()):
        return {
            "variables": [
                {"id": "x", "symbol": "x", "label": "x", "value": 3},
                {"id": "fx", "symbol": "f", "label": "f(x)"},
                {"id": "res", "symbol": "R", "label": "Hasil"},
                {"id": "g", "symbol": "g", "label": "g"},
            ],
            "equations": [
                {"id": "e1", "target": "fx", "expr": "x^2", "latex": "@{fx}=@{x}^2"},
                {"id": "e2", "target": "res", "expr": expr, "latex": "@{res}=@{fx}+@{x}"},
                *extra_equations,
            ],
        }

    def test_calculus_guidance(self):
        ok, _ = ct.CalcSession().dispatch(ct.CALC_TOOL_NAME, self._calculus_model("INTEG(fx, x, 0, 3)"))
        self.assertEqual(ok["status"], "ok", ok)
        ok2, _ = ct.CalcSession().dispatch(ct.CALC_TOOL_NAME, self._calculus_model("DERIV(fx, x)"))
        self.assertEqual(ok2["status"], "ok", ok2)
        bad_cases = {
            "fx bukan hasil": "INTEG(x, x, 0, 3)",
            "x bukan masukan": "DERIV(fx, res)",
            "argumen bukan id": "INTEG(2, x, 0, 3)",
        }
        for name, expr in bad_cases.items():
            result, _ = ct.CalcSession().dispatch(ct.CALC_TOOL_NAME, self._calculus_model(expr))
            self.assertEqual(result["status"], "error", name)

    def test_nested_calculus_is_rejected(self):
        data = self._calculus_model("INTEG(g, x, 0, 3)", extra_equations=[{"id": "e3", "target": "g", "expr": "DERIV(fx, x)", "latex": "@{g}=@{x}"}])
        result, _ = ct.CalcSession().dispatch(ct.CALC_TOOL_NAME, data)
        self.assertEqual(result["status"], "error")
        self.assertIn("bersarang", " ".join(result["errors"]))
