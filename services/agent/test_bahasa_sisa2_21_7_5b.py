"""Fase 21.7-5b (D3-06, D3-08, D3-09): kata kunci artifact dwibahasa tanpa salah positif umum, bahasa kode tidak ditebak dari kata topik, dan dua angka tahun bukan data untuk chart."""

import unittest

import prompt_modules
import response_planner


def kinds(message: str) -> set:
    return prompt_modules._explicit_artifacts(message)


class ArtifactKeywordTests(unittest.TestCase):
    def test_english_requests_are_recognized(self):  # D3-06
        self.assertIn("comparison-card", kinds("Compare React and Vue for me"))
        self.assertIn("recipe", kinds("Give me a pasta recipe"))
        self.assertIn("web-app", kinds("Build a loan calculator"))
        self.assertIn("web-app", kinds("Make a physics simulation"))
        self.assertIn("chart", kinds("Draw a bar graph of my sales"))

    def test_common_false_positives_are_gone(self):
        self.assertNotIn("status", kinds("run git status and tell me what changed"))
        self.assertNotIn("chart", kinds("how do I bake an apple pie"))
        self.assertNotIn("parametric-chart", kinds("the plot twist in the film was good"))
        self.assertNotIn("table", kinds("write SQL to create table users"))

    def test_code_in_the_message_is_ignored(self):
        self.assertNotIn("parametric-chart", kinds("kenapa error?\n```python\ny = 2\nprint(y)\n```"))

    def test_real_requests_still_match(self):
        self.assertIn("table", kinds("buat tabel perbandingan harga"))
        self.assertIn("chart", kinds("tampilkan pie chart penjualan"))
        self.assertIn("parametric-chart", kinds("plot grafik fungsi y = 2x + 1"))


class CodeLanguageTests(unittest.TestCase):
    def test_topic_words_do_not_force_a_language(self):  # D3-08
        self.assertEqual(response_planner._rich_code_language("Apa itu pemrograman linear?", "explanation"), "none")
        self.assertEqual(response_planner._rich_code_language("Jelaskan konfigurasi hidup sehat", "explanation"), "none")

    def test_explicit_languages_and_code_intents_still_work(self):
        self.assertEqual(response_planner._rich_code_language("Contoh rekursi di python", "code"), "python")
        self.assertEqual(response_planner._rich_code_language("Perbaiki konfigurasi saya", "debugging"), "json")


class ChartHintTests(unittest.TestCase):
    def test_two_years_alone_are_not_data_points(self):  # D3-09
        hints = response_planner._rich_artifacts("Bagaimana tren data penjualan antara 2019 dan 2024?", "explanation", "normal", "none")
        self.assertNotIn("chart", hints)

    def test_real_numbers_still_trigger_a_chart(self):
        hints = response_planner._rich_artifacts("Buat grafik penjualan: Jan 120, Feb 150, Mar 90", "explanation", "normal", "none")
        self.assertIn("chart", hints)


if __name__ == "__main__":
    unittest.main()
