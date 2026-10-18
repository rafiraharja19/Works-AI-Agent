"""Tes chip tindak lanjut (A8 v2). Tanpa jaringan.

Jalankan: python -m unittest test_follow_up_chips (dari Backend/ai)
"""

import json
import contextvars
import os
import unittest
from unittest import mock

import follow_up_chips as fc

LONG_ANSWER = "Penjelasan yang cukup panjang tentang topik ini. " * 6


class ParseChipsTests(unittest.TestCase):
    def test_plain_array(self):
        self.assertEqual(fc.parse_chips('["Kapan ini dipakai?", "Apa risikonya?"]'), ["Kapan ini dipakai?", "Apa risikonya?"])

    def test_code_fence_and_surrounding_text(self):
        raw = 'Berikut:\n```json\n["Jelaskan lebih detail", "Buat tabel"]\n```'
        self.assertEqual(fc.parse_chips(raw), ["Buat tabel"])

    def test_invalid_json_returns_empty(self):
        self.assertEqual(fc.parse_chips("bukan json"), [])
        self.assertEqual(fc.parse_chips('["belum ditutup"'), [])
        self.assertEqual(fc.parse_chips(None), [])
        self.assertEqual(fc.parse_chips('{"a": 1}'), [])

    def test_filters_urls_length_types_and_duplicates(self):
        raw = '["Buka https://x.id", "ok", "Apa risikonya", "apa RISIKONYA", 5, null, "%s", "Lanjutkan penjelasan"]' % ("a" * 60)
        self.assertEqual(fc.parse_chips(raw), ["Apa risikonya"])

    def test_caps_at_max_chips_and_normalizes_whitespace(self):
        raw = '["  Satu   dua ", "Tiga", "Empat", "Lima", "Enam", "Tujuh"]'
        chips = fc.parse_chips(raw)
        self.assertEqual(len(chips), fc.MAX_CHIPS)
        self.assertEqual(chips[0], "Satu dua")


class EligibilityTests(unittest.TestCase):
    def test_eligible_long_answer(self):
        self.assertTrue(fc.eligible(incognito=False, answer=LONG_ANSWER, route="GENERAL_KNOWLEDGE"))

    def test_not_eligible_cases(self):
        self.assertFalse(fc.eligible(incognito=True, answer=LONG_ANSWER, route="GENERAL_KNOWLEDGE"))
        self.assertFalse(fc.eligible(incognito=False, answer="pendek", route="GENERAL_KNOWLEDGE"))
        self.assertFalse(fc.eligible(incognito=False, answer=LONG_ANSWER, route="ask_user_question_resume"))
        self.assertFalse(fc.eligible(incognito=False, answer=LONG_ANSWER, route="GENERAL_KNOWLEDGE", save_failed=True))


class GenerateTests(unittest.TestCase):
    def test_uses_generate_fn_and_redacts(self):
        seen = {}

        def fake_generate(**kwargs):
            seen.update(kwargs)
            return '["Kapan ini dipakai?", "Jadikan tabel"]'

        chips = fc.generate_follow_ups(
            "pertanyaan RAHASIA", LONG_ANSWER + " RAHASIA", generate_fn=fake_generate,
            redact=lambda t: t.replace("RAHASIA", "[x]"), previous_questions=["RAHASIA sebelumnya"],
        )
        self.assertEqual(chips, ["Kapan ini dipakai?", "Jadikan tabel"])
        self.assertEqual(seen["model"], fc.MODEL)
        self.assertNotIn("RAHASIA", seen["contents"][0]["text"])
        self.assertEqual(seen["max_output_tokens"], 200)


class AnswerSignalsTests(unittest.TestCase):
    def test_text_only_signals(self):
        result = fc.analyze_answer("Penjelasan pendek")
        self.assertEqual(set(result), {"has_diagram", "has_code", "has_table", "has_web_sources", "char_count", "has_example_words"})
        self.assertEqual(result["char_count"], 17)
        self.assertFalse(any(result[key] for key in result if key != "char_count"))

    def test_diagrams_and_code(self):
        for language in ("", "text", "plaintext", "ascii", "diagram"):
            with self.subTest(language=language):
                result = fc.analyze_answer(f"```{language}\n[A] -> [B]\n      ↓\n[C]\n```")
                self.assertTrue(result["has_diagram"])
                self.assertFalse(result["has_code"])
        self.assertFalse(fc.analyze_answer("```text\n[A] -> [B]\n```")["has_diagram"])
        result = fc.analyze_answer("```mermaid\ngraph TD; A-->B\n```\n```python\nprint(1)\n```")
        self.assertTrue(result["has_diagram"])
        self.assertTrue(result["has_code"])

    def test_table_example_and_sources(self):
        result = fc.analyze_answer("Misalnya:\n| A | B |\n| :--- | ---: |\n| 1 | 2 |", web_sources=[{"url": "https://example.org"}])
        self.assertTrue(result["has_table"])
        self.assertTrue(result["has_example_words"])
        self.assertTrue(result["has_web_sources"])
        for word in ("contoh", "EXAMPLE", "For Example", "MISALNYA"):
            self.assertTrue(fc.analyze_answer(word)["has_example_words"])
        self.assertFalse(fc.analyze_answer("```python\n|---|---|\n```")["has_table"])

    def test_segments_and_serialized_artifacts_supplement_text(self):
        result = fc.analyze_answer("", segments=[{"type": "table"}, {"type": "diagram"}], artifacts=[None])
        self.assertTrue(result["has_diagram"])
        self.assertTrue(result["has_table"])
        self.assertTrue(fc.analyze_answer("", artifacts=[{"type": "diagram"}])["has_diagram"])


class PromptTests(unittest.TestCase):
    def test_signals_history_bounds_and_examples(self):
        signals = {key: True for key in ("has_diagram", "has_code", "has_table", "has_web_sources", "has_example_words")}
        prompt = fc.build_prompt("q" * 900, "a" * 3000, signals, ["lama"] + ["p" * 250] * 5)
        for text in ("Sudah ada di jawaban: diagram, kode, tabel, sumber web, contoh", "jangan menyarankan hal yang sudah ada", "Buat diagram", "Sederhanakan", "Beri contoh", "Terjemahkan", "Contoh baik", "Contoh buruk", "jangan ditawarkan lagi", "2 sampai 4"):
            self.assertIn(text, prompt)
        self.assertNotIn('"lama"', prompt)
        self.assertNotIn("q" * 801, prompt)
        self.assertNotIn("a" * 2401, prompt)
        self.assertNotIn("p" * 201, prompt)

    def test_every_generic_prefix_rejected_but_infix_valid(self):
        for prefix in fc.GENERIC_CHIP_PREFIXES:
            for value in (prefix, prefix.upper() + "!", prefix + " tentang biaya", "  " + prefix.replace(" ", " -- ") + "??"):
                with self.subTest(value=value):
                    self.assertEqual(fc.parse_chips(json.dumps([value])), [])
        self.assertEqual(fc.parse_chips('["Apa contoh penerapan di industri?"]'), ["Apa contoh penerapan di industri?"])

    def test_prompt_demands_specific_terms_and_marks_examples_as_other_topic(self):
        prompt = fc.build_prompt("Apa itu inflasi?", LONG_ANSWER)
        for text in ("WAJIB menyebut istilah", "kata ganti samar", "ditempel ke topik apa pun", "JANGAN disalin"):
            self.assertIn(text, prompt)
        for example in fc.PROMPT_EXAMPLE_CHIPS:
            self.assertIn(example, prompt)
        # Contoh generik tidak boleh lagi berada di barisan "Contoh baik".
        good_line = next(line for line in prompt.splitlines() if line.startswith("Contoh baik"))
        for bad in fc.PROMPT_BAD_EXAMPLES:
            self.assertNotIn(bad, good_line)

    def test_verbatim_prompt_examples_rejected_but_specific_chips_kept(self):
        copies = [example.upper() for example in fc.PROMPT_EXAMPLE_CHIPS] + list(fc.PROMPT_EXAMPLE_CHIPS)
        self.assertEqual(fc.parse_chips(json.dumps(copies)), [])
        specific = ["Apa beda inflasi dan deflasi?", "Kapan inflasi dianggap berbahaya?"]
        self.assertEqual(fc.parse_chips(json.dumps(copies[:2] + specific)), specific)

    def test_exception_returns_empty(self):
        def boom(**_):
            raise RuntimeError("gagal jaringan")

        self.assertEqual(fc.generate_follow_ups("q", LONG_ANSWER, generate_fn=boom, redact=lambda t: t), [])


class FlagTests(unittest.TestCase):
    def test_default_on_and_kill_switch_values(self):
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop(fc.FLAG_ENV, None)
            self.assertTrue(fc.enabled())
        for value in ("", "on", "1", "true", "enabled", "unknown"):
            with mock.patch.dict(os.environ, {fc.FLAG_ENV: value}):
                self.assertTrue(fc.enabled())
        for value in ("off", "0", "false", "disabled", "no", " OFF ", " False "):
            with mock.patch.dict(os.environ, {fc.FLAG_ENV: value}):
                self.assertFalse(fc.enabled())

    def test_legacy_request_is_enabled(self):
        import rollout
        def check():
            with mock.patch.dict(os.environ, {"AI_CANARY_MODE": "off", fc.FLAG_ENV: "on"}):
                self.assertEqual(rollout.begin_request("uji-chip"), "legacy")
                self.assertTrue(rollout.is_legacy_request())
                self.assertTrue(fc.enabled())
        contextvars.copy_context().run(check)


class StreamWiringTests(unittest.TestCase):
    def test_v1_legacy_gets_topics_after_done_with_text_signals(self):
        from test_response_protocol_stream import run_stream
        seen = {}
        def fake_generate(user_message, assistant_message, **kwargs):
            seen.update(kwargs)
            return ["Kapan ini kurang cocok?"]
        raw = LONG_ANSWER + "\n```text\n[A] -> [B]\n      ↓\n[C]\n```"
        with mock.patch.object(fc, "generate_follow_ups", fake_generate), mock.patch.dict(os.environ, {fc.FLAG_ENV: "on"}):
            frames = run_stream(raw, 1, {}, canary="off")
        self.assertEqual([f["type"] for f in frames][-2:], ["done", "follow_ups"])
        self.assertEqual(frames[-1]["items"], ["Kapan ini kurang cocok?"])
        self.assertTrue(seen["signals"]["has_diagram"])
        self.assertEqual(seen["previous_questions"], [])


if __name__ == "__main__":
    unittest.main()
