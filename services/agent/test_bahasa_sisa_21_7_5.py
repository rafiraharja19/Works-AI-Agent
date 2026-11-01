"""Fase 21.7-5 (D3-10, D3-27, D3-32): "Saya bukan ahli" bukan klaim keahlian, riwayat tanpa teks tidak menjadi "None", dan setiap kegagalan gerbang yang bisa diperbaiki punya petunjuk perbaikan."""

import unittest

import prompt_builder
import quality_gate
import response_planner


class ExpertClaimTests(unittest.TestCase):
    def test_a_negated_claim_of_expertise_is_not_expert(self):  # D3-10
        for message in ("Saya bukan ahli, tolong jelaskan sederhana.", "I am not an expert, explain simply.", "Saya bukan seorang engineer."):
            self.assertFalse(response_planner._claims_expertise(message), message)

    def test_a_real_claim_of_expertise_still_counts(self):
        for message in ("Saya engineer senior di bank.", "Sebagai ahli statistik saya butuh detail teknis.", "I am a senior engineer."):
            self.assertTrue(response_planner._claims_expertise(message), message)


class HistoryPayloadTests(unittest.TestCase):
    def test_an_item_without_text_does_not_become_the_word_none(self):  # D3-27
        payload = prompt_builder._build_contents_payload([{"role": "user", "text": None}, {"role": "model", "text": "halo"}], "pesan")
        texts = [item["text"] for item in payload]
        self.assertNotIn("None", texts)
        self.assertIn("halo", texts)


class RepairHintTests(unittest.TestCase):
    def test_every_hard_gate_code_has_a_repair_hint(self):  # D3-32
        for code in ("uncertainty", "citation_present", "calculation", "high_risk_condition_missing", "contradiction"):
            self.assertIn(code, quality_gate._REPAIR_HINTS, code)
            self.assertTrue(quality_gate._REPAIR_HINTS[code].strip())


if __name__ == "__main__":
    unittest.main()
