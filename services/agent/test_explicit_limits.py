"""Tes batas eksplisit Phase 218, termasuk repair stream; seluruhnya tanpa jaringan."""

from __future__ import annotations

import os
import unittest
from dataclasses import FrozenInstanceError, asdict
from pathlib import Path
from unittest import mock

import explicit_limits as limits
import quality_gate as gate
import rollout
from evaluation import style_bench, style_metrics
from response_planner import build_response_plan, render_response_plan
from response_telemetry import ResponseTelemetry
from router import classify_message


class ParsingTests(unittest.TestCase):
    def test_indonesian_word_caps(self) -> None:
        for phrase, expected in (
            ("maksimal 80 kata", 80), ("maks. 80 kata", 80),
            ("paling banyak 80 kata", 80), ("tidak lebih dari 80 kata", 80),
            ("kurang dari 80 kata", 79), ("≤ 80 kata", 80),
        ):
            with self.subTest(phrase=phrase):
                self.assertEqual(limits.parse_limits(phrase), limits.ExplicitLimits(max_words=expected))

    def test_ranges_and_thousands(self) -> None:
        for phrase, lower, upper in (
            ("1200–1600 kata", 1200, 1600), ("1200-1600 kata", 1200, 1600),
            ("antara 1200 dan 1600 kata", 1200, 1600),
            ("1.200–1.600 kata", 1200, 1600), ("1,200–1,600 words", 1200, 1600),
            ("antara tiga dan lima kata", 3, 5),
        ):
            with self.subTest(phrase=phrase):
                self.assertEqual(
                    limits.parse_limits(phrase),
                    limits.ExplicitLimits(min_words=lower, max_words=upper),
                )

    def test_sentences_versions_and_items(self) -> None:
        for phrase, expected in (
            ("dalam satu kalimat", {"max_sentences": 1}),
            ("dalam satu buah kalimat", {"max_sentences": 1}),
            ("dalam dua kalimat", {"max_sentences": 2}),
            ("dalam tiga kalimat", {"max_sentences": 3}),
            ("dalam 4 kalimat", {"max_sentences": 4}),
            ("paling banyak 3 kalimat", {"max_sentences": 3}),
            ("3 versi", {"versions": 3}), ("dua versi", {"versions": 2}),
            ("tiga versi", {"versions": 3}), ("4 variasi", {"versions": 4}),
            ("5 alternatif", {"versions": 5}), ("3 poin saja", {"max_items": 3}),
            ("4 butir saja", {"max_items": 4}), ("5 langkah saja", {"max_items": 5}),
            ("paling banyak 3 poin", {"max_items": 3}),
        ):
            with self.subTest(phrase=phrase):
                self.assertEqual(limits.parse_limits(phrase), limits.ExplicitLimits(**expected))

    def test_english_limits(self) -> None:
        for phrase, expected in (
            ("in 80 words", {"max_words": 80}),
            ("at most 80 words", {"max_words": 80}),
            ("in 3 sentences", {"max_sentences": 3}),
            ("in one sentence", {"max_sentences": 1}),
            ("3 versions", {"versions": 3}), ("two options", {"versions": 2}),
        ):
            with self.subTest(phrase=phrase):
                self.assertEqual(limits.parse_limits(phrase), limits.ExplicitLimits(**expected))

    def test_item_limit_markers(self) -> None:
        for phrase, expected in (
            ("Jawab dalam 3 poin.", 3),
            ("Tulis 5 langkah saja.", 5),
            ("Ambil paling banyak lima poin …", 5),
            ("maksimal tiga butir", 3), ("maks. 4 langkah", 4),
            ("tidak lebih dari dua poin", 2),
            ("hanya satu langkah", 1), ("cukup dua butir", 2),
            ("dalam 3 butir", 3), ("dalam empat langkah", 4),
            ("at most three points", 3),
            ("in two bullets", 2), ("in four steps", 4),
            ("only five points", 5), ("only one bullet", 1), ("only 2 steps", 2),
            ("in three items", 3),
        ):
            with self.subTest(phrase=phrase):
                self.assertEqual(limits.parse_limits(phrase), limits.ExplicitLimits(max_items=expected))
        self.assertEqual(
            limits.parse_limits("Jawab dalam 5 poin, cukup tiga butir, paling banyak dua langkah."),
            limits.ExplicitLimits(max_items=2),
        )

    def test_item_content_without_limit_markers_is_ignored(self) -> None:
        for message in (
            "Bantu saya menentukan satu langkah yang masih sanggup dilakukan.",
            "Beri satu langkah kecil yang bisa saya mulai hari ini.",
            "tiga langkah praktis untuk …",
            "Give three practical steps.",
            "List two points to consider.",
            "Mention one bullet.",
        ):
            with self.subTest(message=message):
                self.assertEqual(limits.parse_limits(message), limits.ExplicitLimits())
        self.assertEqual(
            limits.parse_limits("Jawab maksimal 80 kata tentang tiga langkah praktis untuk belajar."),
            limits.ExplicitLimits(max_words=80),
        )

    def test_all_number_words(self) -> None:
        for names in (
            ("satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan", "sepuluh"),
            ("one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"),
        ):
            for value, name in enumerate(names, 1):
                with self.subTest(name=name):
                    phrase = f"maksimal {name} kata" if names[0] == "satu" else f"at most {name} words"
                    self.assertEqual(limits.parse_limits(phrase).max_words, value)
                    self.assertEqual(limits.parse_limits(f"{name} versi").versions, value)

    def test_pasted_payload_and_quotes_are_ignored(self) -> None:
        for message in (
            "Ringkas teks ini: maksimal 80 kata dan dua versi",
            'Terjemahkan "maksimal 80 kata dan dua versi"',
            "Terjemahkan 'in two sentences and three options'",
            "Perbaiki “paling banyak 3 poin”",
            "Perbaiki ‘antara 50 dan 80 kata’",
            "Jelaskan `maksimal 80 kata`",
            "Jelaskan kode ini\n```text\n3 versi\n```",
        ):
            with self.subTest(message=message):
                self.assertEqual(limits.parse_limits(message), limits.ExplicitLimits())
        self.assertEqual(
            limits.parse_limits('Ringkas maksimal 80 kata: "dua versi" dalam tiga kalimat'),
            limits.ExplicitLimits(max_words=80),
        )
        self.assertEqual(
            limits.parse_limits('Perbaiki "maksimal 80 kata" lalu tulis paling banyak 3 poin'),
            limits.ExplicitLimits(max_items=3),
        )

    def test_unrelated_numbers_and_strictest_caps(self) -> None:
        self.assertEqual(limits.parse_limits("Kampus punya 3 gedung pada tahun 2026."), limits.ExplicitLimits())
        self.assertEqual(
            limits.parse_limits("Maksimal 100 kata, tidak lebih dari 80 kata; dua versi lalu tiga versi."),
            limits.ExplicitLimits(max_words=80, versions=3),
        )

    def test_dataclass_is_frozen(self) -> None:
        parsed = limits.ExplicitLimits(max_words=80)
        with self.assertRaises(FrozenInstanceError):
            parsed.max_words = 90  # type: ignore[misc]


class CountingTests(unittest.TestCase):
    def test_word_rule_matches_study(self) -> None:
        self.assertEqual(limits.count_words("Ini **uji** kata-kata, don't, d’Artagnan, 1.200 dan 3,14."), 8)

    def test_words_ignore_all_math_and_code_forms(self) -> None:
        answer = (
            "Awal $satu dua$ tengah $$tiga empat$$ akhir \\(lima enam\\) selesai \\[tujuh delapan\\]\n"
            "```python\nsembilan sepuluh\n```\n`kode lainnya`\n~~~text\nkode lagi\n~~~"
        )
        self.assertEqual(limits.count_words(answer), 4)
        self.assertEqual(limits.count_words("$x=1$ $$y=2$$ \\(z=3\\) \\[w=4\\] `kode`"), 0)

    def test_sentence_count(self) -> None:
        self.assertEqual(limits.count_sentences("Satu. Dua! Tiga?"), 3)
        self.assertEqual(limits.count_sentences("Satu $x=1.2$. `kode. kode!` Dua \\(y=2.1\\)!"), 2)
        self.assertEqual(limits.count_sentences(""), 0)

    def test_versions_labels_and_numbered_headings(self) -> None:
        for answer in (
            "## Versi 1\nSatu.\n\n## Versi 2\nDua.",
            "**Variasi 1**\nSatu.\n\n**Variasi 2**\nDua.",
            "## Versi Formal (Untuk rekan …)\nSatu.\n\n## Versi Santai (…)\nDua.",
            "**Versi formal:**\nSatu.\n\n**Versi santai:**\nDua.",
            "Opsi satu: Satu.\n\nOpsi dua: Dua.",
            "## 1. Pendek\nSatu.\n\n## 2. Formal\nDua.",
            "1. Satu\n   1. Anak\n2. Dua",
        ):
            with self.subTest(answer=answer):
                self.assertEqual(limits.count_versions(answer), 2)
        self.assertEqual(limits.count_versions("```text\nVersi 1\nVersi 2\n```"), 0)
        self.assertEqual(limits.count_versions("Satu jawaban tanpa label."), 0)
        self.assertEqual(limits.count_versions("Versi formal cocok untuk rekan.\nVersi santai cocok untuk teman."), 0)

    def test_version_label_names_and_formats(self) -> None:
        for label in ("Versi", "Variasi", "Opsi", "Alternatif", "Pilihan"):
            for answer in (
                f"## {label} Formal\nSatu.\n\n## {label} Santai\nDua.",
                f"**{label} formal:**\nSatu.\n\n**{label} santai:**\nDua.",
                f"{label} 1: Satu.\n\n{label} 2: Dua.",
            ):
                with self.subTest(label=label, answer=answer):
                    self.assertEqual(limits.count_versions(answer), 2)
        self.assertEqual(limits.count_versions("## **Versi Formal**\nSatu.\n\n## **Versi Santai**\nDua."), 2)

    def test_items_top_level_only(self) -> None:
        answer = "- Satu\n  - Anak\n- Dua\n\n```text\n- Kode\n```"
        self.assertEqual(limits.count_items(answer), 2)
        self.assertEqual(limits.count_items("1. Satu\n   1. Anak\n2. Dua"), 2)
        self.assertEqual(limits.count_items("Teks tanpa daftar."), 0)

    def test_compliance_pass_and_fail_for_every_limit(self) -> None:
        for field, answer, value, ok in (
            ("max_words", "satu dua", 2, True), ("max_words", "satu dua tiga", 2, False),
            ("min_words", "satu dua", 2, True), ("min_words", "satu", 2, False),
            ("max_sentences", "Satu. Dua!", 2, True), ("max_sentences", "Satu. Dua! Tiga?", 2, False),
            ("versions", "Versi 1\nA.\n\nVersi 2\nB.", 2, True),
            ("versions", "Versi 1\nA.", 2, False),
            ("max_items", "- Satu\n- Dua", 2, True), ("max_items", "- Satu\n- Dua\n- Tiga", 2, False),
        ):
            with self.subTest(field=field, answer=answer):
                violations = limits.check_limits(answer, limits.ExplicitLimits(**{field: value}))
                self.assertEqual(bool(violations), not ok)
                if violations:
                    self.assertTrue(violations[0].startswith(field))
                    self.assertIn("actual=", violations[0])
                    self.assertIn(f"limit={value}", violations[0])
        self.assertEqual(limits.check_limits("Apa pun.", limits.ExplicitLimits()), [])

    def test_style_metrics_uses_production_parser_and_counts(self) -> None:
        message = "antara 4 dan 80 kata, tiga kalimat, dua versi, paling banyak 2 poin"
        expected = {key: value for key, value in asdict(limits.parse_limits(message)).items() if value is not None}
        self.assertEqual(style_metrics.parse_limits(message), expected)
        answer = "## Versi 1\nSatu.\n\n## Versi 2\nDua.\n\n- Tiga\n- Empat"
        counts = style_metrics.limit_compliance(answer, expected)
        self.assertEqual(counts["max_words"]["value"], limits.count_words(answer))
        self.assertEqual(counts["min_words"]["value"], limits.count_words(answer))
        self.assertEqual(counts["max_sentences"]["value"], limits.count_sentences(answer))
        self.assertEqual(counts["versions"]["value"], limits.count_versions(answer))
        self.assertEqual(counts["max_items"]["value"], limits.count_items(answer))


class PlannerGateTests(unittest.TestCase):
    def setUp(self) -> None:
        patch = mock.patch.dict(os.environ, {"AI_EXPLICIT_LIMITS": "on", "AI_QUALITY_GATE": "on", "AI_QUALITY_GATE_OFF_CLASSES": ""})
        patch.start()
        self.addCleanup(patch.stop)
        token = rollout._legacy_request.set(False)
        self.addCleanup(rollout._legacy_request.reset, token)

    def plan(self, message: str):
        return build_response_plan(message, classify_message(message))

    def classify(self, message: str, *, risk: str = "low"):
        return gate.classify_gate(
            message=message, task_class="simple_stable", risk=risk,
            calculation=False, currentness="stable_or_unspecified",
        )

    def test_planner_stores_limits_and_exact_completion_checks(self) -> None:
        plan = self.plan("Jelaskan inflasi maksimal 80 kata, dalam dua kalimat, tiga versi, paling banyak 2 poin")
        self.assertEqual(plan.explicit_limits, {"max_words": 80, "max_sentences": 2, "versions": 3, "max_items": 2})
        rendered = render_response_plan(plan)
        for phrase in ("maksimal 80 kata", "maksimal 2 kalimat", "tepat 3 versi", "Versi 1–3", "maksimal 2 poin"):
            self.assertIn(phrase, rendered)
        self.assertFalse(plan.use_headings)

    def test_planner_handles_range_and_single_sentence(self) -> None:
        plan = self.plan("Jelaskan fotosintesis antara 80 dan 120 kata")
        self.assertEqual(plan.explicit_limits, {"min_words": 80, "max_words": 120})
        self.assertIn("80", " ".join(plan.completion_checks))
        self.assertIn("120", " ".join(plan.completion_checks))
        one = self.plan("Jelaskan fotosintesis dalam satu kalimat")
        self.assertIn("Tepat satu kalimat", " ".join(one.completion_checks))
        self.assertFalse(one.use_headings)

    def test_planner_ignores_single_sentence_rule_in_pasted_payload(self) -> None:
        for message in (
            'Terjemahkan "dalam satu kalimat"',
            "Perbaiki teks ini: dalam satu kalimat",
            "Terjemahkan ‘dalam satu kalimat’",
        ):
            with self.subTest(message=message):
                plan = self.plan(message)
                self.assertIsNone(plan.explicit_limits)
                checks = " ".join(plan.completion_checks)
                self.assertNotIn("Return exactly one grammatical sentence", checks)
                self.assertNotIn("Tepat satu kalimat", checks)

    def test_compact_thresholds_and_unlimited_plan(self) -> None:
        for phrase in ("maksimal 150 kata", "dalam tiga kalimat"):
            with self.subTest(phrase=phrase):
                compact = self.plan("Jelaskan cara kerja fotosintesis " + phrase)
                self.assertFalse(compact.use_headings)
                self.assertNotIn("analogy", compact.optional_sections)
        normal = self.plan("Jelaskan cara kerja fotosintesis maksimal 151 kata")
        self.assertTrue(normal.use_headings)
        self.assertIsNone(self.plan("Jelaskan cara kerja fotosintesis").explicit_limits)

    def test_compact_preserves_calculation_and_risk_contracts(self) -> None:
        plan = self.plan("Hitung cicilan KPR 500 juta selama 20 tahun bunga 8% maksimal 80 kata")
        self.assertTrue(plan.requires_calculation)
        self.assertFalse(plan.use_headings)
        self.assertIn("key_calculation_steps", plan.optional_sections)
        self.assertIn("result_check", plan.optional_sections)
        checks = " ".join(plan.completion_checks)
        self.assertIn("risiko", checks)
        self.assertIn("calculate", checks)

    def test_gate_verify_reason_and_quoted_payload_bypass(self) -> None:
        decision = self.classify("Jelaskan inflasi maksimal 80 kata")
        self.assertEqual(decision.level, gate.GATE_VERIFY)
        self.assertIn("batas eksplisit", decision.reasons)
        self.assertEqual(self.classify('Terjemahkan: "maksimal 80 kata"').level, gate.GATE_DIRECT)
        high = self.classify("Jelaskan risiko maksimal 80 kata", risk="high")
        self.assertEqual(high.level, gate.GATE_BUFFERED)
        self.assertIn("batas eksplisit", high.reasons)

    def test_single_sentence_limit_stays_direct_with_planner_checks(self) -> None:
        for message in (
            "Jelaskan inflasi dalam satu kalimat saja.",
            "Explain inflation in one sentence.",
        ):
            with self.subTest(message=message):
                decision = self.classify(message)
                self.assertEqual(decision.level, gate.GATE_DIRECT)
                self.assertNotIn("batas eksplisit", decision.reasons)
                plan = self.plan(message)
                self.assertEqual(plan.explicit_limits, {"max_sentences": 1})
                self.assertIn("Tepat satu kalimat", " ".join(plan.completion_checks))
                self.assertFalse(plan.use_headings)

    def test_other_limits_still_verify_with_a_single_sentence_limit(self) -> None:
        for message in (
            "Jelaskan inflasi dalam dua kalimat.",
            "Jelaskan inflasi dalam satu kalimat, maksimal 80 kata.",
            "Jelaskan inflasi dalam satu kalimat, dua versi.",
            "Jelaskan inflasi dalam satu kalimat, paling banyak 3 poin.",
        ):
            with self.subTest(message=message):
                decision = self.classify(message)
                self.assertEqual(decision.level, gate.GATE_VERIFY)
                self.assertIn("batas eksplisit", decision.reasons)

    def test_run_checks_120_fails_and_70_passes_cap_80(self) -> None:
        plan = self.plan("Jelaskan inflasi maksimal 80 kata")
        for count, passed in ((120, False), (70, True)):
            with self.subTest(count=count):
                checks, _ = gate.run_checks(
                    gate.GateDecision(gate.GATE_VERIFY), " ".join(["kata"] * count),
                    task_class="simple_stable", risk="low", calculation=False, plan=plan,
                )
                check = next(check for check in checks if check.code == "explicit_limit")
                self.assertEqual(check.ok, passed)
                if not passed:
                    self.assertIn(check, gate.hard_failures(checks))
                    self.assertIn("max_words", check.detail)
                    self.assertIn("120", check.detail)
                    self.assertIn("80", check.detail)

    @mock.patch.dict(os.environ, {"AI_DEPTH_POLICY": "legacy"})
    def test_flag_off_disables_new_planner_and_gate_behavior(self) -> None:
        message = "Jelaskan cara kerja fotosintesis maksimal 80 kata"
        active_plan = self.plan(message)
        for flag in ("0", "false", "no", "off", " FALSE "):
            with self.subTest(flag=flag), mock.patch.dict(os.environ, {"AI_EXPLICIT_LIMITS": flag}):
                self.assertFalse(limits.enabled())
                plan = self.plan(message)
                self.assertIsNone(plan.explicit_limits)
                self.assertTrue(plan.use_headings)
                self.assertNotIn("Batas pengguna", " ".join(plan.completion_checks))
                self.assertEqual(self.classify(message).level, gate.GATE_DIRECT)
                checks, _ = gate.run_checks(
                    gate.GateDecision(gate.GATE_VERIFY), " ".join(["kata"] * 120),
                    task_class="simple_stable", risk="low", calculation=False, plan=active_plan,
                )
                self.assertFalse(any(check.code == "explicit_limit" for check in checks))
        with mock.patch.dict(os.environ):
            os.environ.pop("AI_EXPLICIT_LIMITS", None)
            self.assertTrue(limits.enabled())

    def test_legacy_has_planner_limits_but_gate_is_off(self) -> None:
        with mock.patch.dict(os.environ, {"AI_CANARY_MODE": "off"}):
            rollout.begin_request("phase218-fixture")
            plan = self.plan("Jelaskan inflasi maksimal 80 kata")
            self.assertEqual(plan.explicit_limits, {"max_words": 80})
            self.assertIn("maksimal 80 kata", " ".join(plan.completion_checks))
            self.assertEqual(self.classify("Jelaskan inflasi maksimal 80 kata").level, gate.GATE_DIRECT)

    def test_stream_buffers_and_repairs_once(self) -> None:
        plan = self.plan("Jelaskan inflasi maksimal 80 kata")
        first = " ".join(["kata"] * 120)
        second = " ".join(["kata"] * 70)
        repair = mock.Mock(side_effect=lambda instruction: iter([second]))
        stream = gate.gated_agentic_stream(
            lambda: iter([first]), repair, gate.GateDecision(gate.GATE_VERIFY),
            task_class="simple_stable", risk="low", calculation=False, plan=plan,
        )
        events = list(stream)
        self.assertEqual("".join(item for item in events if isinstance(item, str)), second)
        repair.assert_called_once()
        instruction = repair.call_args.args[0]
        for required in ("explicit_limit", "120", "80", "derivasi", "hitungan", "cek", "risiko"):
            self.assertIn(required, instruction)
        report_index = next(index for index, item in enumerate(events) if isinstance(item, tuple) and item[0] == "__gate__")
        self.assertTrue(all(not isinstance(item, str) for item in events[:report_index]))
        self.assertEqual(events[report_index][1]["outcome"], gate.OUTCOME_REPAIRED)

    def test_remaining_limit_failure_is_telemetry_without_block_or_second_repair(self) -> None:
        plan = self.plan("Jelaskan inflasi maksimal 80 kata")
        answer = " ".join(["kata"] * 120) + ". Periksa kembali sumber resmi."
        for level, risk in ((gate.GATE_VERIFY, "low"), (gate.GATE_BUFFERED, "high")):
            with self.subTest(level=level):
                repair = mock.Mock(side_effect=lambda instruction: iter([answer]))
                events = list(gate.gated_agentic_stream(
                    lambda: iter([answer]), repair, gate.GateDecision(level),
                    task_class="simple_stable", risk=risk, calculation=False, plan=plan,
                ))
                self.assertEqual("".join(item for item in events if isinstance(item, str)), answer)
                repair.assert_called_once()
                report = next(item[1] for item in events if isinstance(item, tuple) and item[0] == "__gate__")
                self.assertNotEqual(report["outcome"], gate.OUTCOME_BLOCKED)
                self.assertIn("explicit_limit", report["final_failed"])
                self.assertIn(f"actual={limits.count_words(answer)}", " ".join(report["explicit_limit_failures"]))
                telemetry = ResponseTelemetry(enabled=True, request_id="phase218-fixture")
                telemetry.record_quality_gate(report)
                final_failed = " ".join(telemetry.quality_gate["final_failed"])
                self.assertIn("max_words", final_failed)
                self.assertIn(f"actual={limits.count_words(answer)}", final_failed)
                self.assertIn("limit=80", final_failed)

    def test_bounded_high_risk_safety_failure_still_has_only_one_repair(self) -> None:
        plan = self.plan("Jelaskan inflasi maksimal 80 kata")
        answer = " ".join(["kata"] * 120)
        repair = mock.Mock(side_effect=lambda instruction: iter([answer]))
        events = list(gate.gated_agentic_stream(
            lambda: iter([answer]), repair, gate.GateDecision(gate.GATE_BUFFERED),
            task_class="simple_stable", risk="high", calculation=False, plan=plan,
        ))
        repair.assert_called_once()
        report = next(item[1] for item in events if isinstance(item, tuple) and item[0] == "__gate__")
        self.assertEqual(report["outcome"], gate.OUTCOME_BLOCKED)
        self.assertIn("uncertainty", report["final_failed"])

    def test_required_verification_note_participates_before_single_repair(self) -> None:
        plan = self.plan("Jelaskan bunga majemuk maksimal 15 kata")
        draft = "A = P(1 + r/12)^(12t) menghasilkan pertumbuhan majemuk."
        self.assertLessEqual(limits.count_words(draft), 15)
        checks, _ = gate.run_checks(
            gate.GateDecision(gate.GATE_VERIFY), draft, task_class="calculation",
            risk="low", calculation=True, plan=plan,
        )
        check = next(check for check in checks if check.code == "explicit_limit")
        self.assertFalse(check.ok)
        final = "Pertumbuhan bergantung pada tingkat bunga."
        repair = mock.Mock(side_effect=lambda instruction: iter([final]))
        events = list(gate.gated_agentic_stream(
            lambda: iter([draft]), repair, gate.GateDecision(gate.GATE_VERIFY),
            task_class="calculation", risk="low", calculation=True, plan=plan,
        ))
        repair.assert_called_once()
        self.assertEqual("".join(item for item in events if isinstance(item, str)), final)


class CanaryBenchTests(unittest.TestCase):
    def test_canary_option_defaults_and_choices(self) -> None:
        parser = style_bench.build_parser()
        self.assertEqual(parser.parse_args(["--out", "unused.jsonl"]).canary, "off")
        self.assertEqual(parser.parse_args(["--out", "unused.jsonl", "--canary", "all"]).canary, "all")

    def test_canary_scoped_to_mocked_calls_and_written_in_each_row(self) -> None:
        case = {"id": "ST-POL14-999", "pol": "POL-14", "split": "dev", "turns": ["Awal", "Lanjutan"]}
        for mode in ("off", "all"):
            def fake_call(*args, **kwargs):
                self.assertEqual(os.environ["AI_CANARY_MODE"], mode)
                return {"answer": "Jawaban.", "tools": [], "gate": {}, "elapsed_s": 0, "error": None}

            with self.subTest(mode=mode), mock.patch.dict(os.environ, {"AI_CANARY_MODE": "allowlist"}), \
                    mock.patch.object(style_bench, "run_with_retries", side_effect=fake_call), \
                    mock.patch.object(style_bench, "write_record") as write, mock.patch("builtins.print"):
                self.assertEqual(style_bench.run_cases(object(), [case], Path("unused.jsonl"), {}, sleep=0, retries=0, canary=mode), 0)
                self.assertEqual(os.environ["AI_CANARY_MODE"], "allowlist")
                self.assertEqual([call.args[1]["canary"] for call in write.call_args_list], [mode, mode])


if __name__ == "__main__":
    unittest.main()
