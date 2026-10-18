"""Tes tool define_calculation + pemulihan model rumus interaktif (Calc v2, Gerbang 1). Tanpa jaringan.

Jalankan: python -m unittest test_calc_tool (dari Backend/ai)
"""

import json
import unittest

import calc_model as cm
import calc_tool as ct

NPV = {
    "variables": [
        {"id": "c0", "symbol": "C_0", "label": "Investasi awal", "value": -1000, "unit": "Rp"},
        {"id": "r", "symbol": "r", "label": "Diskonto", "value": 10, "unit": ""},
        *[{"id": f"c{i}", "symbol": f"C_{i}", "label": f"Arus kas {i}", "value": v, "unit": "Rp"} for i, v in enumerate([300, 400, 400, 300, 200], start=1)],
        *[{"id": f"pv{i}", "symbol": f"PV_{i}", "label": f"PV {i}", "unit": "Rp"} for i in range(1, 6)],
        {"id": "npv", "symbol": "NPV", "label": "NPV", "unit": "Rp"},
    ],
    "equations": [
        *[{"id": f"e{i}", "target": f"pv{i}", "expr": f"c{i}/(1+r/100)^{i}", "latex": f"@{{pv{i}}}=\\frac{{@{{c{i}}}}}{{(1+@{{r}}/100)^{i}}}"} for i in range(1, 6)],
        {"id": "e6", "target": "npv", "expr": "c0+pv1+pv2+pv3+pv4+pv5", "latex": "@{npv}=@{c0}+@{pv1}"},
    ],
}


class FormatTests(unittest.TestCase):
    def test_format_number(self):
        cases = {
            7173547.420129: "7.173.547,42",
            12962961900.0: "12.962.961.900",
            9.0: "9",
            232.9200067: "232,92",
            0.2011244: "0,201124",
            3.60555127: "3,60555",
            14.14213: "14,1421",
            -1000.0: "-1.000",
            0.0: "0",
            2.5e-5: "2,5 × 10^-5",
            1.5e16: "1,5 × 10^16",
        }
        for value, expected in cases.items():
            self.assertEqual(ct.format_number(value), expected, value)
        self.assertEqual(ct.format_number(float("nan")), "—")

    def test_currency_prefix_and_suffix(self):
        self.assertEqual(ct.format_with_unit(1234567.0, "Rp"), "Rp 1.234.567")
        self.assertEqual(ct.format_with_unit(9.0, "J"), "9 J")
        self.assertEqual(ct.format_with_unit(9.0, None), "9")


class EvaluateTests(unittest.TestCase):
    def test_initial_values_chain(self):
        model, error = cm.validate_model(NPV)
        self.assertIsNone(error)
        values = ct.initial_values(model)
        self.assertAlmostEqual(values["npv"], -1000 + 300 / 1.1 + 400 / 1.1**2 + 400 / 1.1**3 + 300 / 1.1**4 + 200 / 1.1**5, places=6)

    def test_functions_and_domain_errors(self):
        self.assertAlmostEqual(ct.evaluate_expression("2*sin(x*pi/180)", {"x": 30.0}), 1.0)
        self.assertIsNone(ct.evaluate_expression("sqrt(x)", {"x": -4.0}))
        self.assertIsNone(ct.evaluate_expression("1/x", {"x": 0.0}))
        self.assertIsNone(ct.evaluate_expression("y+1", {"x": 1.0}))
        self.assertIsNone(ct.evaluate_expression("__import__('os')", {}))
        self.assertIsNone(ct.evaluate_expression("2^2000", {}))


class ValidateLimitsTests(unittest.TestCase):
    def test_npv_with_thirteen_variables_and_empty_unit_is_valid(self):
        model, error = cm.validate_model(NPV)  # uji live: 13 variabel dan unit "" ditolak sebelum Calc v2
        self.assertIsNone(error)
        by_id = {v["id"]: v for v in model["variables"]}
        self.assertIsNone(by_id["r"]["unit"])
        self.assertEqual(by_id["c0"]["value"], -1000.0)

    def test_new_limits(self):
        self.assertEqual((cm.MAX_VARIABLES, cm.MAX_EQUATIONS, cm.MAX_EXPR_CHARS), (24, 16, 400))
        long_expr = "+".join(["m"] * 150)  # > 200, <= 400 karakter
        data = {
            "variables": [{"id": "m", "symbol": "m", "value": 1}, {"id": "t", "symbol": "t"}],
            "equations": [{"id": "e1", "target": "t", "expr": long_expr, "latex": "@{t}=@{m}"}],
        }
        self.assertIsNotNone(cm.validate_model(data)[0])

    def test_backtick_in_label_is_neutralised(self):
        data = {
            "variables": [{"id": "m", "symbol": "m", "label": "a`b```c", "value": 1}, {"id": "t", "symbol": "t"}],
            "equations": [{"id": "e1", "target": "t", "expr": "m", "latex": "@{t}=@{m}"}],
        }
        model, _ = cm.validate_model(data)
        self.assertNotIn("`", json.dumps(model))


class SessionTests(unittest.TestCase):
    def test_valid_call_returns_tokens_with_fallback_text(self):
        session = ct.CalcSession()
        result, staged = session.dispatch(ct.CALC_TOOL_NAME, NPV)
        self.assertIsNone(staged)
        self.assertEqual(result["status"], "ok")
        self.assertEqual(result["equation_tokens"]["e6"], "[[calc:e6]]")
        self.assertTrue(result["value_tokens"]["npv"].startswith("[[val:npv|Rp "))
        self.assertIsNotNone(session.model)
        again, _ = session.dispatch(ct.CALC_TOOL_NAME, NPV)  # satu panggilan lanjutan (perluasan) diterima
        self.assertEqual(again["status"], "ok")
        third, _ = session.dispatch(ct.CALC_TOOL_NAME, NPV)
        self.assertEqual(third["status"], "ignored")

    def test_latex_without_markers_is_autofixed_from_expr(self):
        data = {
            "variables": [{"id": "a", "symbol": "a", "value": 2}, {"id": "b", "symbol": "b"}],
            "equations": [{"id": "e1", "target": "b", "expr": "a*2", "latex": "b = 2a"}],
        }
        session = ct.CalcSession()
        result, _ = session.dispatch(ct.CALC_TOOL_NAME, data)
        self.assertEqual(result["status"], "ok")  # latex tanpa penanda diisi otomatis dari expr (sebelumnya ditolak berulang)
        self.assertEqual(session.model["equations"][0]["latex"], "@{b} = @{a} "+chr(92)+"cdot 2")
        self.assertTrue(session.latex_autofixed)

    def test_error_then_stop_message(self):
        session = ct.CalcSession()
        bad = {"variables": [], "equations": []}
        first, _ = session.dispatch(ct.CALC_TOOL_NAME, bad)
        self.assertEqual(first["status"], "error")
        self.assertIn("SEKALI lagi", first["message"])
        for _ in range(ct.MAX_CALLS - 2):
            middle, _ = session.dispatch(ct.CALC_TOOL_NAME, bad)
            self.assertIn("SEKALI lagi", middle["message"])
        last, _ = session.dispatch(ct.CALC_TOOL_NAME, bad)
        self.assertIn("JANGAN panggil", last["message"])
        self.assertIsNone(session.model)
        self.assertEqual(len(session.errors), ct.MAX_CALLS)

    def test_unknown_tool(self):
        result, _ = ct.CalcSession().dispatch("other", {})
        self.assertIn("error", result)

    def test_declaration_is_registered(self):
        self.assertEqual(ct.CALC_TOOL.function_declarations[0].name, "define_calculation")
        self.assertIn("define_calculation", ct.CALC_TOOL_NAMES)


class FenceAndRepairTests(unittest.TestCase):
    def test_fence_roundtrip_is_valid(self):
        model, _ = cm.validate_model(NPV)
        text = "Hasil [[val:npv|Rp 1]].\n\n[[calc:e6]]" + ct.fence_text(model)
        report = cm.analyze(text)
        self.assertEqual(report["status"], "valid")
        self.assertEqual(report["orphan_tokens"], 0)

    def test_tokens_in_and_needs_repair(self):
        text = "NPV [[val:npv|x]] lalu [[calc:e6]] dan [[val:npv]]"
        self.assertEqual(ct.tokens_in(text), (["e6"], ["npv"]))
        self.assertTrue(ct.needs_repair(text, ct.CalcSession()))
        self.assertFalse(ct.needs_repair("tanpa token", ct.CalcSession()))
        done = ct.CalcSession()
        done.model, _ = cm.validate_model(NPV)
        self.assertFalse(ct.needs_repair(text, done))

    def test_parse_repair_output_requires_full_token_coverage(self):
        answer = "NPV [[val:npv]] dan [[calc:e6]]"
        raw = "```json\n" + json.dumps(NPV) + "\n```"
        self.assertIsNotNone(ct.parse_repair_output(raw, answer))
        self.assertIsNone(ct.parse_repair_output(raw, answer + " [[val:tidak_ada]]"))
        self.assertIsNone(ct.parse_repair_output("bukan json", answer))

    def test_repair_model_uses_injected_generator_and_never_raises(self):
        answer = "NPV [[val:npv]] dan [[calc:e6]]"
        self.assertIsNotNone(ct.repair_model("hitung npv", answer, generate_fn=lambda **kw: json.dumps(NPV)))

        def boom(**kwargs):
            raise RuntimeError("provider mati")

        self.assertIsNone(ct.repair_model("hitung npv", answer, generate_fn=boom))


class ForceTests(unittest.TestCase):
    def test_force_only_for_numeric_questions(self):
        from types import SimpleNamespace

        self.assertTrue(ct.should_force("Hitung NPV dengan r 10%"))
        self.assertTrue(ct.should_force("jelaskan konsep NPV", SimpleNamespace(needs_calculation=True)))
        self.assertFalse(ct.should_force("jelaskan rumus gaya gravitasi"))
        self.assertFalse(ct.should_force("", None))


class TriggerTests(unittest.TestCase):
    def test_finance_and_math_terms_trigger_prompt(self):
        for message in ("Berapa NPV proyek ini?", "analisis rasio keuangan perusahaan", "jelaskan DuPont", "soal proyektil", "diskriminan x^2+x+1"):
            self.assertTrue(cm.wants_calc(message), message)


if __name__ == "__main__":
    unittest.main()


class StreamIntegrationTests(unittest.TestCase):
    """Alur penuh `_stream_chat_response`: tool dipanggil -> fence valid ditempel; tanpa tool tapi ada token -> pemulihan."""

    def _run(self, fake_stream, repair_result=None):
        import asyncio
        import os
        from unittest import mock

        from chat_pipeline import stream_response
        from test_support_patching import patch_main

        repair = mock.Mock(return_value=repair_result)
        patches = [
            patch_main("generate_agentic_stream", fake_stream),
            patch_main("get_recent_messages", lambda **kw: []),
            patch_main("list_conversation_files", lambda *a, **k: []),
            patch_main("preferences_block_for", lambda *a, **k: ""),
            patch_main("check_and_increment", lambda *a, **k: None),
            patch_main("set_ai_status", mock.Mock(return_value=True)),
            mock.patch.object(ct, "repair_model", repair),
            mock.patch.dict(os.environ, {"AI_CANARY_MODE": "all"}),
        ]

        async def collect():
            frames = []
            async for raw in stream_response._stream_chat_response(
                message="Hitung energi kinetik benda 2 kg yang bergerak 3 m/s",
                conversation={"id": None, "running_summary": None},
                user_name="Uji",
                file_refs=[],
                file_context=None,
                current_user={"user_id": "u1"},
                temporary_file_paths=[],
                incognito=True,
                client_history=[],
                protocol_version=1,
            ):
                line = raw.strip()
                if line.startswith("data:"):
                    frames.append(json.loads(line[5:]))
            return frames

        for p in patches:
            p.start()
        try:
            return asyncio.run(collect()), repair
        finally:
            for p in reversed(patches):
                p.stop()

    def test_tool_call_appends_valid_fence(self):
        seen = {}

        def fake_stream(**kwargs):
            seen["tools"] = [d.name for t in kwargs["tools"] for d in (t.function_declarations or [])]
            seen["force"] = kwargs.get("force_first_tool")
            result, _ = kwargs["tool_dispatcher"]("u1", ct.CALC_TOOL_NAME, NPV)
            yield ("__tool_result__", ct.CALC_TOOL_NAME, result)
            yield "NPV-nya [[val:npv|Rp 1]].\n\n[[calc:e6]]"

        frames, repair = self._run(fake_stream)
        self.assertIn(ct.CALC_TOOL_NAME, seen["tools"])
        self.assertEqual(seen["force"], ct.CALC_TOOL_NAME)  # pesan berangka: panggilan pertama dipaksa
        done = frames[-1]
        self.assertEqual(done["type"], "done")
        self.assertEqual(cm.analyze(done["message"])["status"], "valid")
        repair.assert_not_called()

    def test_tokens_without_tool_trigger_single_repair(self):
        repaired_model, _ = cm.validate_model(NPV)

        def fake_stream(**kwargs):
            yield "NPV-nya [[val:npv]].\n\n[[calc:e6]]"

        frames, repair = self._run(fake_stream, repair_result=repaired_model)
        repair.assert_called_once()
        self.assertEqual(cm.analyze(frames[-1]["message"])["status"], "valid")

    def test_failed_repair_leaves_answer_untouched(self):
        def fake_stream(**kwargs):
            yield "NPV-nya [[val:npv]]."

        frames, repair = self._run(fake_stream, repair_result=None)
        repair.assert_called_once()
        self.assertNotIn("```calc", frames[-1]["message"])

    def test_no_tokens_no_repair(self):
        def fake_stream(**kwargs):
            yield "Jawaban biasa."

        _, repair = self._run(fake_stream)
        repair.assert_not_called()


class PercentTests(unittest.TestCase):
    def _model(self, expr):
        return {
            "variables": [
                {"id": "r", "symbol": "r", "label": "Bunga", "value": 10, "unit": "%"},
                {"id": "pv", "symbol": "PV", "label": "Pokok", "value": 100, "unit": "Rp"},
                {"id": "fv", "symbol": "FV", "label": "Nilai akhir", "unit": "Rp"},
            ],
            "equations": [{"id": "e1", "target": "fv", "expr": expr, "latex": "@{fv}=@{pv}(1+@{r})"}],
        }

    def test_percent_variable_must_be_divided_by_100(self):
        for good in ("pv*(1+r/100)", "pv*(1+r/100.0)", "pv*(1+r*0.01)", "pv*(1+0.01*r)", "pv*(1+r/(100))"):
            model, _ = cm.validate_model(self._model(good))
            self.assertIsNone(ct.percent_error(model), good)
        for bad in ("pv*(1+r)", "pv*(1+r/1000)", "pv*(1+r*0.011)"):
            model, _ = cm.validate_model(self._model(bad))
            self.assertIn("/100", ct.percent_error(model) or "", bad)

    def test_session_rejects_then_accepts(self):
        session = ct.CalcSession()
        first, _ = session.dispatch(ct.CALC_TOOL_NAME, self._model("pv*(1+r)"))
        self.assertEqual(first["status"], "error")
        ok, _ = session.dispatch(ct.CALC_TOOL_NAME, self._model("pv*(1+r/100)"))
        self.assertEqual(ok["status"], "ok")
        self.assertTrue(ok["value_tokens"]["fv"].startswith("[[val:fv|Rp 110"))


class HardcodedInputTests(unittest.TestCase):
    def test_literal_instead_of_variable_is_rejected(self):
        data = {
            "variables": [
                {"id": "i0", "symbol": "I_0", "label": "Investasi", "value": 1000},
                {"id": "c1", "symbol": "C_1", "label": "Arus kas", "value": 300},
                {"id": "npv", "symbol": "NPV", "label": "NPV"},
            ],
            "equations": [{"id": "e1", "target": "npv", "expr": "-1000+c1", "latex": "@{npv}=-@{i0}+@{c1}"}],
        }
        result, _ = ct.CalcSession().dispatch(ct.CALC_TOOL_NAME, data)
        self.assertEqual(result["status"], "error")
        self.assertIn("'i0'", result["errors"][0])
        data["equations"][0]["expr"] = "-i0+c1"
        ok, _ = ct.CalcSession().dispatch(ct.CALC_TOOL_NAME, data)
        self.assertEqual(ok["status"], "ok")


class AllErrorsAtOnceTests(unittest.TestCase):
    def test_all_quality_problems_are_reported_together(self):
        data = {
            "variables": [
                {"id": "r", "symbol": "r", "label": "Bunga", "value": 10, "unit": "%"},
                {"id": "i0", "symbol": "I_0", "label": "Investasi", "value": 1000},
                {"id": "x", "symbol": "x", "label": "Hasil"},
            ],
            "equations": [{"id": "e1", "target": "x", "expr": "-1000*(1+r)", "latex": "x = (1+r) I_0"}],
        }
        result, _ = ct.CalcSession().dispatch(ct.CALC_TOOL_NAME, data)
        self.assertEqual(result["status"], "error")
        text = " ".join(result["errors"])
        self.assertIn("/100", text)  # persen tanpa pembagian
        self.assertGreaterEqual(len(result["errors"]), 1)  # latex tanpa penanda kini diperbaiki otomatis, bukan dilaporkan

    def test_constant_only_equation_needs_just_target_marker(self):
        data = {
            "variables": [{"id": "c", "symbol": "C"}],
            "equations": [{"id": "e1", "target": "c", "expr": "NCR(10,3)", "latex": "@{c} = \binom{10}{3}"}],
        }
        result, _ = ct.CalcSession().dispatch(ct.CALC_TOOL_NAME, data)
        self.assertEqual(result["status"], "ok")
        self.assertIn("[[val:c|120]]", result["value_tokens"]["c"])


class GroupTokenTests(unittest.TestCase):
    def test_group_tokens_are_parsed_everywhere(self):
        text = "Mulai [[calc:e1, e2 ,e3]] lalu [[calc:e4]] dan [[val:x|1]]."
        self.assertEqual(cm.calc_token_ids(text), ["e1", "e2", "e3", "e4"])
        self.assertEqual(ct.tokens_in(text), (["e1", "e2", "e3", "e4"], ["x"]))

    def test_analyze_counts_group_members(self):
        model = {
            "variables": [
                {"id": "a", "symbol": "a", "value": 2},
                {"id": "b", "symbol": "b"},
                {"id": "c", "symbol": "c"},
            ],
            "equations": [
                {"id": "e1", "target": "b", "expr": "a*2", "latex": "@{b}=2@{a}"},
                {"id": "e2", "target": "c", "expr": "b+1", "latex": "@{c}=@{b}+1"},
            ],
        }
        validated, _ = cm.validate_model(model)
        text = "Awal\n\n[[calc:e1,e2]]\n\n[[calc:e9]]" + ct.fence_text(validated)
        report = cm.analyze(text)
        self.assertEqual(report["status"], "valid")
        self.assertEqual(report["calc_tokens"], 3)
        self.assertEqual(report["orphan_tokens"], 1)  # e9
        self.assertEqual(report["unused_equations"], 0)

    def test_repair_requires_every_group_member(self):
        answer = "NPV [[calc:e1,e2]]"
        data = {
            "variables": [{"id": "a", "symbol": "a", "value": 1}, {"id": "b", "symbol": "b"}],
            "equations": [{"id": "e1", "target": "b", "expr": "a", "latex": "@{b}=@{a}"}],
        }
        self.assertIsNone(ct.parse_repair_output(json.dumps(data), answer))  # e2 hilang


class CollectAllStructuralErrorsTests(unittest.TestCase):
    def test_all_structural_problems_reported_in_one_response(self):
        data = {
            "variables": [
                {"id": "v0", "symbol": "v_0", "label": "Kecepatan", "value": 20, "unit": "m/s"},
                {"id": "R", "symbol": "R", "label": "Jangkauan"},
                {"id": "theta", "symbol": "t", "label": "Sudut", "value": 45, "unit": "derajat (°) yang sangat panjang sekali"},
            ],
            "equations": [
                {"id": "e1", "target": "vx", "expr": "v0*2", "latex": "@{vx}=@{v0}"},
                {"id": "e2", "target": "v0", "expr": "theta*2", "latex": "@{v0}=@{theta}", "extra": 1},
                {"id": "e3", "target": "theta", "expr": "v0 = 3", "latex": "@{theta}=@{v0}"},
            ],
        }
        result, _ = ct.CalcSession().dispatch(ct.CALC_TOOL_NAME, data)
        self.assertEqual(result["status"], "error")
        text = " ".join(result["errors"])
        self.assertIn("'R'", text)  # id huruf besar
        self.assertIn("theta", text)  # unit terlalu panjang
        self.assertIn("expr persamaan e2", text)  # identifier theta tidak dikenal karena variabelnya ditolak
        self.assertGreaterEqual(len(result["errors"]), 3)

    def test_validate_model_still_returns_first_error_only(self):
        model, error = cm.validate_model({"variables": [{"id": "R"}], "equations": [{"id": "e1"}]})
        self.assertIsNone(model)
        self.assertIsInstance(error, str)


class LatexNormalizationTests(unittest.TestCase):
    def test_double_escaped_commands_become_single(self):
        bs = chr(92)
        doubled = f"a = {bs}{bs}frac{{1}}{{2}} {bs}{bs}cos({bs}{bs}theta)"
        self.assertEqual(cm.normalize_latex(doubled), f"a = {bs}frac{{1}}{{2}} {bs}cos({bs}theta)")
        self.assertEqual(cm.normalize_latex(f"2{bs}{bs}, x {bs}{bs}; y"), f"2{bs}, x {bs}; y")  # spasi tipis
        newline = f"a {bs}{bs} b"
        self.assertEqual(cm.normalize_latex(newline), newline)  # pemecah baris asli tidak disentuh

    def test_validated_model_stores_normalized_latex(self):
        bs = chr(92)
        data = {
            "variables": [{"id": "a", "symbol": "a", "value": 2}, {"id": "b", "symbol": "b"}],
            "equations": [{"id": "e1", "target": "b", "expr": "a*2", "latex": f"@{{b}} = {bs}{bs}frac{{@{{a}}}}{{2}}"}],
        }
        model, error = cm.validate_model(data)
        self.assertIsNone(error)
        self.assertEqual(model["equations"][0]["latex"], f"@{{b}} = {bs}frac{{@{{a}}}}{{2}}")


LOAN = {
    "variables": [
        {"id": "p", "symbol": "P", "label": "Pokok", "value": 1000, "unit": "Rp"},
        {"id": "n", "symbol": "n", "label": "Periode", "value": 5},
        {"id": "g", "symbol": "g", "label": "Tumbuh", "value": 10, "unit": "%"},
        {"id": "hasil", "symbol": "F", "label": "Nilai akhir", "unit": "Rp"},
    ],
    "equations": [{"id": "e1", "target": "hasil", "expr": "p*(1+g/100)^n", "latex": "@{hasil}=@{p}(1+@{g}/100)^{@{n}}"}],
}


class ScenarioTests(unittest.TestCase):
    def _with(self, scenarios):
        return {**LOAN, "scenarios": scenarios}

    def test_valid_scenarios_are_kept_and_normalized(self):
        model, errors = cm.validate_model_all(
            self._with([{"id": "s1", "label": "  Tenor   10 ", "changes": [{"id": "n", "value": 10}, {"id": "g", "value": 8}]}])
        )
        self.assertEqual(errors, [])
        self.assertEqual(model["scenarios"], [{"id": "s1", "label": "Tenor 10", "changes": [{"id": "n", "value": 10.0}, {"id": "g", "value": 8.0}]}])
        self.assertNotIn("scenarios", cm.validate_model_all(LOAN)[0])  # tanpa skenario, kunci tidak ada

    def test_invalid_scenarios_report_reasons(self):
        bad = {
            "result": [{"id": "s1", "label": "x", "changes": [{"id": "hasil", "value": 1}]}],
            "unknown": [{"id": "s1", "label": "x", "changes": [{"id": "zzz", "value": 1}]}],
            "not-number": [{"id": "s1", "label": "x", "changes": [{"id": "n", "value": "banyak"}]}],
            "dup-variable": [{"id": "s1", "label": "x", "changes": [{"id": "n", "value": 1}, {"id": "n", "value": 2}]}],
            "dup-id": [
                {"id": "s1", "label": "a", "changes": [{"id": "n", "value": 1}]},
                {"id": "s1", "label": "b", "changes": [{"id": "n", "value": 2}]},
            ],
            "empty": [{"id": "s1", "label": "x", "changes": []}],
            "too-many": [{"id": f"s{i}", "label": "x", "changes": [{"id": "n", "value": i}]} for i in range(5)],
            "not-list": {"id": "s1"},
        }
        for name, scenarios in bad.items():
            # skenario salah dibuang; model dan kartunya tetap dipakai
            model, errors = cm.validate_model_all(self._with(scenarios))
            self.assertIsNotNone(model, name)
            self.assertEqual(errors, [], name)
            self.assertNotIn("scenarios", model, name)

    def test_series_cannot_be_changed(self):
        data = {
            "variables": [
                {"id": "cf", "symbol": "C", "label": "Arus", "values": [1, 2, 3]},
                {"id": "total", "symbol": "T", "label": "Total"},
            ],
            "equations": [{"id": "e1", "target": "total", "expr": "SUM(cf)", "latex": "@{total}=@{cf}"}],
            "scenarios": [{"id": "s1", "label": "x", "changes": [{"id": "cf", "value": 1}]}],
        }
        model, errors = cm.validate_model_all(data)
        self.assertIsNotNone(model, errors)
        self.assertNotIn("scenarios", model)  # perubahan pada deret dibuang

    def test_tool_schema_and_dispatch_accept_scenarios(self):
        self.assertIn("scenarios", ct.CALC_DECL.parameters_json_schema["properties"])
        session = ct.CalcSession()
        result, _ = session.dispatch(
            ct.CALC_TOOL_NAME,
            self._with([{"id": "s1", "label": "10 tahun", "changes": [{"id": "n", "value": 10}]}]),
        )
        self.assertEqual(result["status"], "ok")
        self.assertEqual(session.model["scenarios"][0]["id"], "s1")


class RepairCoverageTests(unittest.TestCase):
    def test_valid_tool_model_missing_a_token_triggers_repair(self):
        session = ct.CalcSession()
        session.model, _ = cm.validate_model(LOAN)
        self.assertFalse(ct.needs_repair("Hasil [[val:hasil|Rp 1]] [[calc:e1]]", session))
        self.assertTrue(ct.needs_repair("Hasil [[val:hasil|Rp 1]] [[calc:e1,e2]]", session))
        self.assertTrue(ct.needs_repair("Bunga [[val:bunga|5]]", session))

    def test_second_attempt_carries_validation_errors_and_base_model(self):
        answer = "Hasil [[val:hasil|Rp 1]] lalu [[calc:e1,e2]]"
        base, _ = cm.validate_model(LOAN)
        prompts: list[str] = []
        extended = {
            **LOAN,
            "variables": [*LOAN["variables"], {"id": "bunga", "symbol": "B", "label": "Bunga", "unit": "Rp"}],
            "equations": [
                *LOAN["equations"],
                {"id": "e2", "target": "bunga", "expr": "hasil-p", "latex": "@{bunga}=@{hasil}-@{p}"},
            ],
        }
        replies = iter(["{ bukan json", json.dumps(extended)])

        def fake(**kwargs):
            prompts.append(kwargs["contents"][0]["text"])
            return next(replies)

        model = ct.repair_model("hitung", answer, base_model=base, generate_fn=fake)
        self.assertIsNotNone(model)
        self.assertEqual(len(prompts), 2)
        self.assertIn("LENGKAPI", prompts[0])
        self.assertNotIn("Percobaan sebelumnya ditolak", prompts[0])
        self.assertIn("Percobaan sebelumnya ditolak", prompts[1])
        self.assertIn("keluaran bukan objek JSON", prompts[1])  # galat percobaan 1 terbawa

    def test_gives_up_after_two_attempts(self):
        calls: list[int] = []

        def fake(**kwargs):
            calls.append(1)
            return "tetap bukan json"

        self.assertIsNone(ct.repair_model("hitung", "[[calc:e1]]", generate_fn=fake))
        self.assertEqual(len(calls), ct.REPAIR_ATTEMPTS)

    def test_repair_output_with_quality_errors_is_rejected(self):
        hardcoded = {
            **LOAN,
            "equations": [{"id": "e1", "target": "hasil", "expr": "p*(1+10/100)^5", "latex": "@{hasil}=@{p}(1+@{g}/100)^{@{n}}"}],
        }
        model, errors = ct.check_repair_output(json.dumps(hardcoded), "[[calc:e1]]")
        self.assertIsNone(model)
        self.assertTrue(errors)


class CompareNudgeTests(unittest.TestCase):
    def test_wants_comparison(self):
        for text in ("bandingkan tenor 10 dan 20 tahun", "KPR 10 vs 20 tahun", "perbandingan bunga", "skenario terburuk"):
            self.assertTrue(ct.wants_comparison(text), text)
        for text in ("hitung cicilan KPR", "kecepatan benda", ""):
            self.assertFalse(ct.wants_comparison(text), text)

    def test_one_nudge_then_accepts_model_as_is(self):
        session = ct.CalcSession(compare_hint=True)
        first, _ = session.dispatch(ct.CALC_TOOL_NAME, LOAN)
        self.assertEqual(first["status"], "error")
        self.assertIsNone(session.model)
        self.assertIn("scenarios", first["errors"][0])
        second, _ = session.dispatch(ct.CALC_TOOL_NAME, LOAN)  # model tetap tanpa skenario: diterima
        self.assertEqual(second["status"], "ok")
        self.assertIsNotNone(session.model)

    def test_no_nudge_when_scenarios_present_or_not_comparing(self):
        with_scenarios = {**LOAN, "scenarios": [{"id": "s1", "label": "10", "changes": [{"id": "n", "value": 10}]}]}
        self.assertEqual(ct.CalcSession(compare_hint=True).dispatch(ct.CALC_TOOL_NAME, with_scenarios)[0]["status"], "ok")
        self.assertEqual(ct.CalcSession().dispatch(ct.CALC_TOOL_NAME, LOAN)[0]["status"], "ok")


class SignErrorTests(unittest.TestCase):
    def _model(self, expr):
        data = {
            "variables": [
                {"id": "p", "symbol": "P", "label": "Pinjaman", "value": 1000, "unit": "Rp"},
                {"id": "c", "symbol": "C", "label": "Cicilan", "unit": "Rp"},
            ],
            "equations": [{"id": "e1", "target": "c", "expr": expr, "latex": "@{c}=@{p}"}],
        }
        model, errors = cm.validate_model_all(data)
        self.assertIsNotNone(model, errors)
        return model

    def test_negated_last_argument_is_rejected(self):
        for expr in ("PMT(0.01, 12, -p)", "FV(0.01,12,-(p))", "1+PV(0.01, 12, - p)", "PMT(0.01/12, 12, -p)*2"):
            self.assertTrue(ct.sign_errors(self._model(expr)), expr)

    def test_normal_calls_are_accepted(self):
        for expr in ("PMT(0.01, 12, p)", "-PMT(0.01, 12, p)", "PMT(-0.01+0.02, 12, p)", "PMT(0.01, 12, p-5)"):
            self.assertEqual(ct.sign_errors(self._model(expr)), [], expr)

    def test_dispatch_returns_the_sign_error_for_retry(self):
        session = ct.CalcSession()
        data = {
            "variables": [
                {"id": "p", "symbol": "P", "label": "Pinjaman", "value": 1000, "unit": "Rp"},
                {"id": "c", "symbol": "C", "label": "Cicilan", "unit": "Rp"},
            ],
            "equations": [{"id": "e1", "target": "c", "expr": "PMT(0.01, 12, -p)", "latex": "@{c}=@{p}"}],
        }
        result, _ = session.dispatch(ct.CALC_TOOL_NAME, data)
        self.assertEqual(result["status"], "error")
        self.assertIsNone(session.model)
        self.assertIn("bukan gaya Excel", result["errors"][0])


class AutoDeclareTargetTests(unittest.TestCase):
    def test_undeclared_result_variables_are_declared_automatically(self):
        data = {
            "variables": [
                {"id": "pokok", "symbol": "P", "label": "Pokok", "value": 1000, "unit": "Rp"},
                {"id": "bunga", "symbol": "r", "label": "Bunga", "value": 10, "unit": "%"},
            ],
            "equations": [
                {"id": "e1", "target": "nilai_akhir", "expr": "pokok*(1+bunga/100)", "latex": "@{nilai_akhir}=@{pokok}(1+@{bunga}/100)"},
                {"id": "e2", "target": "total_bunga", "expr": "nilai_akhir-pokok", "latex": "@{total_bunga}=@{nilai_akhir}-@{pokok}"},
            ],
        }
        model, errors = cm.validate_model_all(data)
        self.assertEqual(errors, [])
        declared = {variable["id"]: variable for variable in model["variables"]}
        self.assertEqual(declared["nilai_akhir"]["label"], "Nilai akhir")
        self.assertIsNone(declared["nilai_akhir"]["value"])
        self.assertIn("total_bunga", declared)
        # nilai awal dapat dihitung (rantai e1 -> e2) dan model lolos pemeriksaan kualitas
        self.assertAlmostEqual(ct.initial_values(model)["total_bunga"], 100.0)
        self.assertEqual(ct.model_errors(model), [])

    def test_invalid_or_reserved_target_ids_are_still_rejected(self):
        for target in ("ZZZ", "sin", "pi", "1abc", ""):
            data = {
                "variables": [{"id": "a", "symbol": "a", "label": "A", "value": 2}],
                "equations": [{"id": "e1", "target": target, "expr": "a*2", "latex": "@{a}"}],
            }
            self.assertIsNone(cm.validate_model_all(data)[0], target)

    def test_auto_declare_respects_the_variable_limit(self):
        variables = [{"id": f"v{i}", "symbol": "v", "label": "v", "value": 1} for i in range(cm.MAX_VARIABLES)]
        data = {"variables": variables, "equations": [{"id": "e1", "target": "hasil", "expr": "v0*2", "latex": "@{hasil}=@{v0}"}]}
        self.assertIsNone(cm.validate_model_all(data)[0])


class ClosingTextTests(unittest.TestCase):
    def test_card_token_appended_when_answer_has_no_calc_token(self):
        model, _ = cm.validate_model(NPV)
        text = ct.closing_text(model, "Jawaban tanpa token sama sekali.")
        self.assertTrue(text.startswith("\n\n[[calc:e1,e2,e3,e4,e5,e6]]"))
        self.assertIn("```calc", text)
        self.assertEqual(cm.analyze("Awal" + text)["status"], "valid")

    def test_only_fence_when_every_equation_already_has_a_card(self):
        model, _ = cm.validate_model(NPV)
        text = ct.closing_text(model, "Hasil [[val:npv|x]]\n\n[[calc:e1,e2,e3,e4,e5,e6]]")
        self.assertEqual(text, ct.fence_text(model))
        partial = ct.closing_text(model, "Hasil [[val:npv|x]]\n\n[[calc:e6]]")  # e1..e5 belum punya kartu
        self.assertTrue(partial.startswith("\n\n[[calc:e1,e2,e3,e4,e5]]"))


class LabelCleaningTests(unittest.TestCase):
    def test_auto_declared_labels_capitalize_acronyms(self):
        self.assertEqual(cm._auto_label("irr_proyek"), "IRR proyek")
        self.assertEqual(cm._auto_label("npv_proyek"), "NPV proyek")
        self.assertEqual(cm._auto_label("total_bunga"), "Total bunga")
        self.assertEqual(cm._auto_label("roe_dupont"), "ROE dupont")

    def test_single_letter_prefix_becomes_a_symbol_suffix(self):
        self.assertEqual(cm._auto_label("t_total"), "Total (t)")
        self.assertEqual(cm._auto_label("h_max"), "Maksimum (h)")
        self.assertEqual(cm._auto_label("r_jarak"), "Jarak (r)")
        self.assertEqual(cm._auto_label("x"), "X")  # satu kata: tetap kapital biasa
        self.assertEqual(cm._auto_label("vx"), "Vx")

    def test_stray_cjk_characters_are_removed_from_labels_only(self):
        model, errors = cm.validate_model_all(
            {
                "variables": [
                    {"id": "a", "symbol": "a", "label": "Ar수 kas Δ tahun", "value": 2},
                    {"id": "b", "symbol": "b", "label": "中文"},
                ],
                "equations": [{"id": "e1", "target": "b", "expr": "a*2", "latex": "@{b}=2@{a}"}],
            }
        )
        self.assertEqual(errors, [])
        labels = {variable["id"]: variable["label"] for variable in model["variables"]}
        self.assertEqual(labels["a"], "Ar kas Δ tahun")
        self.assertEqual(labels["b"], "")


class NoInputTests(unittest.TestCase):
    def test_model_without_input_variables_is_rejected(self):
        data = {
            "variables": [{"id": "irr", "symbol": "I", "label": "IRR"}],
            "equations": [{"id": "e1", "target": "irr", "expr": "IRR(-1000, 300, 400, 500, 600)", "latex": "@{irr}=IRR"}],
        }
        model, errors = cm.validate_model_all(data)
        self.assertIsNotNone(model, errors)
        self.assertTrue(any("tidak punya variabel masukan" in message for message in ct.model_errors(model)))
        result, _ = ct.CalcSession().dispatch(ct.CALC_TOOL_NAME, data)
        self.assertEqual(result["status"], "error")

    def test_models_with_inputs_or_series_pass(self):
        self.assertEqual(ct.no_input_errors(cm.validate_model(LOAN)[0]), [])
        series = {
            "variables": [{"id": "cf", "symbol": "C", "label": "Arus", "values": [-1000, 300, 400]}, {"id": "irr", "symbol": "I", "label": "IRR"}],
            "equations": [{"id": "e1", "target": "irr", "expr": "IRR(cf)", "latex": "@{irr}=IRR(@{cf})"}],
        }
        self.assertEqual(ct.no_input_errors(cm.validate_model(series)[0]), [])


class ExtensionTests(unittest.TestCase):
    def _loan(self, extra_equation=False, drop_variable=False):
        data = json.loads(json.dumps(LOAN))
        if extra_equation:
            data["variables"].append({"id": "total", "symbol": "T", "label": "Total", "unit": "Rp"})
            data["equations"].append({"id": "e2", "target": "total", "expr": "hasil-p", "latex": "@{total}=@{hasil}-@{p}"})
        if drop_variable:
            data["variables"] = [v for v in data["variables"] if v["id"] != "n"]
            data["equations"][0]["expr"] = "p*(1+g/100)^5"
        return data

    def test_one_extension_with_superset_is_accepted(self):
        session = ct.CalcSession()
        self.assertEqual(session.dispatch(ct.CALC_TOOL_NAME, self._loan())[0]["status"], "ok")
        result, _ = session.dispatch(ct.CALC_TOOL_NAME, self._loan(extra_equation=True))
        self.assertEqual(result["status"], "ok")
        self.assertIn("e2", result["equation_tokens"])
        self.assertEqual(len(session.model["equations"]), 2)
        self.assertEqual(session.dispatch(ct.CALC_TOOL_NAME, self._loan(extra_equation=True))[0]["status"], "ignored")  # hanya satu perluasan

    def test_extension_that_drops_ids_or_fails_keeps_previous_model(self):
        session = ct.CalcSession()
        session.dispatch(ct.CALC_TOOL_NAME, self._loan())
        result, _ = session.dispatch(ct.CALC_TOOL_NAME, self._loan(drop_variable=True))
        self.assertIn(result["status"], ("ignored", "error"))
        self.assertEqual(len(session.model["variables"]), 4)
        session2 = ct.CalcSession()
        session2.dispatch(ct.CALC_TOOL_NAME, self._loan())
        result, _ = session2.dispatch(ct.CALC_TOOL_NAME, {"variables": [], "equations": []})
        self.assertEqual(result["status"], "error")
        self.assertEqual(len(session2.model["variables"]), 4)

    def test_scenario_values_are_returned_formatted(self):
        data = {**self._loan(), "scenarios": [{"id": "s1", "label": "10 tahun", "changes": [{"id": "n", "value": 10}]}]}
        result, _ = ct.CalcSession().dispatch(ct.CALC_TOOL_NAME, data)
        self.assertEqual(result["status"], "ok")
        self.assertIn("hasil", result["scenario_values"]["s1"])
        self.assertTrue(result["scenario_values"]["s1"]["hasil"].startswith("Rp"))


class MatrixAndCalculusFallbackTests(unittest.TestCase):
    """Padanan golden `scripts/test-calc.ts` (frontend): teks cadangan token memakai hitungan yang sama."""

    SCOPE = {
        "m": [[1.0, 2.0], [3.0, 4.0]],
        "a": [[2.0, 1.0], [1.0, 3.0]],
        "b": [3.0, 5.0],
        "s": [[1.0, 2.0], [2.0, 4.0]],
        "t": [[1.0, 2.0, 3.0], [4.0, 5.0, 6.0]],
        "big": [[2.0, 0, 0, 0], [0, 3.0, 0, 0], [0, 0, 4.0, 0], [0, 0, 0, 5.0]],
        "one": [[7.0]],
    }

    def test_matrix_golden_values_match_frontend(self):
        golden = {
            "DET(m)": -2, "DET(big)": 120, "DET(one)": 7, "DET(s)": 0, "TRACE(m)": 5, "MAT(m,2,1)": 3,
            "INV(m,1,1)": -2, "INV(m,1,2)": 1, "INV(m,2,1)": 1.5, "INV(m,2,2)": -0.5,
            "MATMUL(m,m,1,1)": 7, "MATMUL(m,m,2,2)": 22, "MATMUL(m,t,1,1)": 9, "MATMUL(m,t,2,3)": 33,
            "SOLVE(a,b,1)": 0.8, "SOLVE(a,b,2)": 1.4,
            "SUM(m)": 10, "MEAN(t)": 3.5, "SUM(m*2)": 20, "SUM(m^2)": 30, "SUM(m+m)": 20,
        }
        for expr, expected in golden.items():
            value = ct.evaluate_expression(expr, dict(self.SCOPE))
            self.assertIsNotNone(value, expr)
            self.assertAlmostEqual(value, expected, places=9, msg=expr)
        self.assertAlmostEqual(ct.evaluate_expression("MAX(sqrt(t))", dict(self.SCOPE)), 6 ** 0.5, places=12)

    def test_matrix_errors_return_none(self):
        for expr in ("INV(s,1,1)", "SOLVE(s,b,1)", "DET(t)", "TRACE(t)", "MAT(m,3,1)", "MAT(m,1,0)", "MATMUL(t,m,1,1)", "AT(m,1)", "DOT(m,m)", "m"):
            self.assertIsNone(ct.evaluate_expression(expr, dict(self.SCOPE)), expr)

    def test_shaped_variable_feeds_matrix_functions_in_initial_values(self):
        model, errors = cm.validate_model_all(
            {
                "variables": [
                    {"id": "mm", "symbol": "M", "label": "Matriks", "values": [1, 2, 3, 4], "shape": [2, 2]},
                    {"id": "d", "symbol": "D", "label": "Det"},
                    {"id": "i11", "symbol": "I", "label": "Invers 11"},
                ],
                "equations": [
                    {"id": "e1", "target": "d", "expr": "DET(mm)", "latex": "@{d}=DET(@{mm})"},
                    {"id": "e2", "target": "i11", "expr": "INV(mm,1,1)", "latex": "@{i11}=INV(@{mm})"},
                ],
            }
        )
        self.assertIsNotNone(model, errors)
        values = ct.initial_values(model)
        self.assertAlmostEqual(values["d"], -2.0)
        self.assertAlmostEqual(values["i11"], -2.0)
        text = ct.CalcSession().dispatch(ct.CALC_TOOL_NAME, {
            "variables": model["variables"],
            "equations": model["equations"],
        })[0]
        self.assertEqual(text["status"], "ok")
        self.assertEqual(text["value_tokens"]["d"], "[[val:d|-2]]")

    def _calculus_model(self, expr, extra=None):
        return {
            "variables": [
                {"id": "x", "symbol": "x", "label": "x", "value": 3},
                {"id": "fx", "symbol": "f", "label": "f"},
                {"id": "res", "symbol": "R", "label": "Hasil"},
                {"id": "g", "symbol": "g", "label": "g"},
                {"id": "k", "symbol": "k", "label": "k", "value": 2},
            ],
            "equations": [
                {"id": "e1", "target": "fx", "expr": "k*x^2", "latex": "@{fx}=@{k}@{x}"},
                {"id": "e2", "target": "res", "expr": expr, "latex": "@{res}=@{fx}"},
                *(extra or []),
            ],
        }

    def test_calculus_golden_values_match_frontend(self):
        for expr, expected, places in (
            ("INTEG(fx, x, 0, 3)", 18.0, 9),
            ("DERIV(fx, x)", 12.0, 6),
            ("INTEG(fx, x, 3, 0)", -18.0, 9),
            ("INTEG(fx, x, 0, k+1)*2", 36.0, 9),
        ):
            model, errors = cm.validate_model_all(self._calculus_model(expr))
            self.assertIsNotNone(model, errors)
            self.assertAlmostEqual(ct.initial_values(model)["res"], expected, places=places, msg=expr)

    def test_calculus_nesting_and_bad_arguments_give_no_value(self):
        nested = self._calculus_model("INTEG(g, x, 0, 3)", [{"id": "e3", "target": "g", "expr": "DERIV(fx, x)", "latex": "@{g}=@{x}"}])
        model, errors = cm.validate_model_all(nested)
        if model is not None:  # validator kualitas menolak sarang; tanpa itu evaluator tetap tak menghasilkan nilai
            self.assertNotIn("res", ct.initial_values(model))
        for expr in ("INTEG(x, x, 0, 3)", "DERIV(fx, fx)", "INTEG(2, x, 0, 3)", "DERIV(fx)", "INTEG(fx, x, 0)"):
            model, _ = cm.validate_model_all(self._calculus_model(expr))
            if model is not None:
                self.assertNotIn("res", ct.initial_values(model), expr)


class IrrPercentTests(unittest.TestCase):
    def _model(self, expr, unit=None):
        variable = {"id": "irr", "symbol": "I", "label": "IRR"}
        if unit:
            variable["unit"] = unit
        data = {
            "variables": [{"id": "cf", "symbol": "C", "label": "Arus", "values": [-1000, 300, 400, 500, 600]}, variable],
            "equations": [{"id": "e1", "target": "irr", "expr": expr, "latex": "@{irr}=IRR(@{cf})"}],
        }
        model, errors = cm.validate_model_all(data)
        self.assertIsNotNone(model, errors)
        return model

    def test_bare_irr_is_asked_to_use_percent(self):
        self.assertTrue(ct.irr_errors(self._model("IRR(cf)")))
        self.assertTrue(ct.irr_errors(self._model("IRR(cf)", unit="x")))

    def test_percent_forms_pass(self):
        self.assertEqual(ct.irr_errors(self._model("IRR(cf)*100", unit="%")), [])
        self.assertTrue(ct.irr_errors(self._model("IRR(cf)", unit="%")))  # satuan % tanpa *100 menampilkan "0,25 %"
        value = ct.initial_values(self._model("IRR(cf)*100", unit="%"))["irr"]
        self.assertAlmostEqual(value, 24.88830013, places=4)


class LatexAutofixAndOrphanCardTests(unittest.TestCase):
    def test_missing_latex_markers_are_filled_from_expr(self):
        data = {
            "variables": [
                {"id": "cf", "symbol": "C", "label": "Arus", "values": [-1000, 300, 400, 500, 600]},
                {"id": "r", "symbol": "r", "label": "Diskonto", "value": 10, "unit": "%"},
                {"id": "npv", "symbol": "N", "label": "NPV"},
            ],
            "equations": [{"id": "e1", "target": "npv", "expr": "NPV(r/100, cf)", "latex": "NPV = sum C_t/(1+r)^t"}],
        }
        result, _ = ct.CalcSession().dispatch(ct.CALC_TOOL_NAME, data)
        self.assertEqual(result["status"], "ok", result)
        session = ct.CalcSession()
        session.dispatch(ct.CALC_TOOL_NAME, data)
        latex = session.model["equations"][0]["latex"]
        self.assertTrue(latex.startswith("@{npv} = "))
        self.assertIn("@{r}", latex)
        self.assertIn("@{cf}", latex)
        self.assertIn(chr(92)+"operatorname{NPV}", latex)

    def test_correct_latex_is_left_alone(self):
        session = ct.CalcSession()
        session.dispatch(ct.CALC_TOOL_NAME, LOAN)
        self.assertEqual(session.model["equations"][0]["latex"], LOAN["equations"][0]["latex"])

    def test_orphan_calc_token_still_gets_a_card(self):
        model, _ = cm.validate_model(LOAN)
        text = ct.closing_text(model, "Cicilan [[val:salah]] dan [[calc:id_salah]]")
        self.assertTrue(text.startswith("\n\n[[calc:e1]]"))
        self.assertIn("```calc", text)

    def test_equations_without_a_card_are_appended_but_shown_ones_are_not_duplicated(self):
        model, _ = cm.validate_model(NPV)
        text = ct.closing_text(model, "[[calc:e1,e2]] dst")
        self.assertTrue(text.startswith("\n\n[[calc:e3,e4,e5,e6]]"))  # hanya yang terlewat
        everything = ct.closing_text(model, "[[calc:e1,e2,e3,e4,e5,e6]]")
        self.assertEqual(everything, ct.fence_text(model))


class IrrAutofixTests(unittest.TestCase):
    def _data(self, expr, unit=None):
        irr = {"id": "irr", "symbol": "I", "label": "IRR"}
        if unit:
            irr["unit"] = unit
        return {
            "variables": [{"id": "cf", "symbol": "C", "label": "Arus", "values": [-1000, 300, 400, 500, 600]}, irr],
            "equations": [{"id": "e1", "target": "irr", "expr": expr, "latex": "@{irr}=IRR(@{cf})"}],
        }

    def test_bare_irr_is_scaled_and_given_percent_unit(self):
        session = ct.CalcSession()
        result, _ = session.dispatch(ct.CALC_TOOL_NAME, self._data("IRR(cf)"))
        self.assertEqual(result["status"], "ok", result)
        equation = session.model["equations"][0]
        self.assertEqual(equation["expr"], "IRR(cf)*100")
        self.assertTrue(equation["latex"].endswith(chr(92) + "times 100"))
        irr = next(v for v in session.model["variables"] if v["id"] == "irr")
        self.assertEqual(irr["unit"], "%")
        self.assertTrue(result["value_tokens"]["irr"].startswith("[[val:irr|24,88"))

    def test_correct_irr_is_left_alone_and_missing_unit_is_added(self):
        session = ct.CalcSession()
        session.dispatch(ct.CALC_TOOL_NAME, self._data("IRR(cf)*100", unit="%"))
        self.assertEqual(session.model["equations"][0]["expr"], "IRR(cf)*100")
        self.assertEqual(session.model["equations"][0]["latex"], "@{irr}=IRR(@{cf})")
        session2 = ct.CalcSession()
        session2.dispatch(ct.CALC_TOOL_NAME, self._data("IRR(cf)*100"))
        self.assertEqual(next(v for v in session2.model["variables"] if v["id"] == "irr")["unit"], "%")


class AliasTests(unittest.TestCase):
    def _model(self):
        model, errors = cm.validate_model_all(LOAN)
        self.assertIsNotNone(model, errors)
        return model

    def test_synonym_value_tokens_are_aliased_by_exact_fallback_text(self):
        model = self._model()
        values = ct.initial_values(model)
        pokok = ct.safe_fallback_text(ct.format_with_unit(values["p"], "Rp"))
        answer = f"Pinjaman [[val:pinjaman|{pokok}]] selama [[val:tenor|5]] dan [[val:p|{pokok}]]"
        aliases = ct.infer_aliases(model, answer)
        self.assertEqual(aliases.get("pinjaman"), "p")
        self.assertEqual(aliases.get("tenor"), "n")  # "5" hanya cocok dengan satu variabel
        self.assertNotIn("p", aliases)  # id yang sudah benar tidak dialiaskan

    def test_ambiguous_or_unknown_fallback_is_not_aliased(self):
        model, _ = cm.validate_model(
            {
                "variables": [
                    {"id": "a", "symbol": "a", "label": "A", "value": 10},
                    {"id": "b", "symbol": "b", "label": "B", "value": 10},
                    {"id": "c", "symbol": "c", "label": "C"},
                ],
                "equations": [{"id": "e1", "target": "c", "expr": "a+b", "latex": "@{c}=@{a}+@{b}"}],
            }
        )
        self.assertEqual(ct.infer_aliases(model, "[[val:x|10]] [[val:y|999]] [[val:z]]"), {})  # 10 ambigu; 999 tak ada; tanpa fallback

    def test_with_aliases_is_attached_validated_and_not_counted_as_orphan(self):
        model = self._model()
        answer = "[[val:pinjaman|Rp 1.000]] dan [[calc:e1]]"
        enriched = ct.with_aliases(model, answer)
        self.assertEqual(enriched["aliases"], {"pinjaman": "p"})
        self.assertNotIn("aliases", model)  # model asli tidak diubah
        text = answer + ct.fence_text(enriched)
        report = cm.analyze(text)
        self.assertEqual(report["status"], "valid")
        self.assertEqual(report["orphan_tokens"], 0)
        # alias yang menunjuk variabel yang tidak ada, atau bentrok dengan id asli, dibuang
        data = json.loads(json.dumps(enriched))
        data["aliases"] = {"pinjaman": "p", "p": "n", "hantu": "tidak_ada", "bad id": "p"}
        again, _ = cm.validate_model_all(data)
        self.assertEqual(again["aliases"], {"pinjaman": "p"})


class GarbledIdTests(unittest.TestCase):
    def test_garbled_variable_ids_are_cleaned_to_their_leading_id(self):
        cleaned = {"p,label:": "p", "r,label:Bunga": "r", "n ": "n", "d1,label:": "d1", "x`": "x", 'q"': "q"}
        for raw, expected in cleaned.items():
            self.assertEqual(cm._clean_garbled_id(raw), expected, raw)
        for untouched in ("p", "valid_id", "BESAR", "1abc", "", None, 5):
            self.assertEqual(cm._clean_garbled_id(untouched), untouched)

    def test_model_with_garbled_ids_validates_and_keeps_references(self):
        data = {
            "variables": [
                {"id": "p,label:", "symbol": "P", "label": "Pokok", "value": 1000},
                {"id": "r,label:", "symbol": "r", "label": "Bunga", "value": 10, "unit": "%"},
                {"id": "hasil", "symbol": "H", "label": "Hasil"},
            ],
            "equations": [{"id": "e1", "target": "hasil", "expr": "p*(1+r/100)", "latex": "@{hasil}=@{p}(1+@{r}/100)"}],
        }
        model, errors = cm.validate_model_all(data)
        self.assertIsNotNone(model, errors)
        self.assertEqual([v["id"] for v in model["variables"]], ["p", "r", "hasil"])
        self.assertAlmostEqual(ct.initial_values(model)["hasil"], 1100.0)


class DeclaredValueConflictTests(unittest.TestCase):
    def _data(self, r_value=0.1, r_expr=None):
        # id `r` dipakai untuk diskonto (masukan 0,1) DAN untuk jangkauan (hasil persamaan) -> konflik nyata dari produksi
        variables = [
            {"id": "v0", "symbol": "v", "label": "Kecepatan", "value": 20, "unit": "m/s"},
            {"id": "g", "symbol": "g", "label": "Gravitasi", "value": 9.8},
            {"id": "r", "symbol": "r", "label": "Diskonto", "value": r_value},
            {"id": "cf", "symbol": "C", "label": "Arus kas", "value": 300},
            {"id": "pv", "symbol": "P", "label": "PV"},
        ]
        equations = [
            {"id": "e1", "target": "r", "expr": r_expr or "v0^2/g", "latex": "@{r}=@{v0}^2/@{g}"},
            {"id": "e2", "target": "pv", "expr": "cf/(1+r)", "latex": "@{pv}=@{cf}/(1+@{r})"},
        ]
        return {"variables": variables, "equations": equations}

    def test_same_id_for_two_quantities_is_reported(self):
        result, _ = ct.CalcSession().dispatch(ct.CALC_TOOL_NAME, self._data())
        self.assertEqual(result["status"], "error")
        self.assertIn("id yang sama untuk dua besaran", " ".join(result["errors"]))
        self.assertIn("'r'", " ".join(result["errors"]))

    def test_rounded_hint_values_are_accepted(self):
        exact = 400 / 9.8
        result, _ = ct.CalcSession().dispatch(ct.CALC_TOOL_NAME, self._data(r_value=round(exact, 2)))
        self.assertEqual(result["status"], "ok", result)
        result2, _ = ct.CalcSession().dispatch(ct.CALC_TOOL_NAME, self._data(r_value=None))  # tanpa value: tak ada konflik
        self.assertEqual(result2["status"], "ok", result2)
