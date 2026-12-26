"""Fase 21.7-8 (AB-03-05, AB-03-17, D3-25, tools_capabilities): kata topik tidak memaksa visual, kata kunci TTS tidak melewati /model,
klaim aksi tanpa tool tercatat sebagai peringatan, bukti aksi tidak hilang pada pass perbaikan, dan tool kemampuan boleh dipakai mandiri."""

import re
import unittest
from pathlib import Path

import quality_gate as qg
import response_planner as rp
import tools_capabilities

HERE = Path(__file__).parent


class VisualTopicTests(unittest.TestCase):
    def visual(self, message):
        return rp._rich_visual(message, rp._rich_intent(message, "explanation"), "normal")

    def test_a_why_is_it_important_question_does_not_force_a_visual(self):  # AB-03-05
        self.assertEqual(self.visual("Kenapa vaksin penting?"), "none")
        self.assertEqual(self.visual("Mengapa inflasi perlu dikendalikan? Kenapa itu penting?"), "none")
        self.assertEqual(self.visual("Why is the API cache important?"), "none")

    def test_asking_how_it_works_still_asks_for_one(self):
        self.assertEqual(self.visual("Bagaimana proses fotosintesis?"), "required")
        self.assertEqual(self.visual("Jelaskan cara kerja DNS"), "required")
        self.assertEqual(self.visual("How does JWT authentication work?"), "required")

    def test_structural_words_are_unchanged(self):
        self.assertEqual(self.visual("Jelaskan arsitektur aplikasi ini"), "required")


class TtsOverrideTests(unittest.TestCase):
    def test_a_tts_route_is_treated_as_text_before_the_model_override(self):  # AB-03-17
        source = (HERE / "chat_pipeline" / "turn" / "prepare.py").read_text(encoding="utf-8")
        tts = source.index('if st.route.task_kind == "TTS":')
        override = source.index("provider_router.apply_conversation_model")
        self.assertLess(tts, override)
        self.assertRegex(source[tts : tts + 400], r'task_kind="TEXT"')


class ActionClaimTests(unittest.TestCase):
    def check(self, answer, **evidence):
        return qg._action_claim_check(answer, qg.ToolEvidence(**evidence))

    def test_a_completed_action_without_any_action_tool_is_flagged_softly(self):  # D3-25
        for answer in ("Berkasnya sudah saya simpan ke folder Dokumen.", "Saya sudah menjalankan perintah itu dan hasilnya benar.", "I have saved the file to your folder."):
            found = self.check(answer)
            self.assertEqual([c.code for c in found], ["claimed_action_without_tool"], answer)
            self.assertEqual(found[0].severity, qg.SEVERITY_SOFT)
            self.assertFalse(found[0].ok)

    def test_nothing_is_flagged_when_an_action_tool_ran_or_operations_are_staged(self):
        self.assertEqual(self.check("Saya sudah menjalankan perintah itu.", action_tools=1), [])
        self.assertEqual(self.check("Saya sudah menjalankan perintah itu.", staged_operations=True), [])

    def test_negations_code_blocks_and_plain_answers_are_left_alone(self):
        self.assertEqual(self.check("Saya belum menjalankan perintah itu."), [])
        self.assertEqual(self.check("I have not run the script yet."), [])
        self.assertEqual(self.check("Contoh:\n```\nsudah menyimpan file\n```"), [])
        self.assertEqual(self.check("Berikut penjelasan tentang cara menyimpan berkas."), [])

    def test_the_check_is_wired_into_run_checks_without_blocking(self):
        gate = qg.GateDecision(qg.GATE_VERIFY, ())
        checks, _ = qg.run_checks(gate, "Berkasnya sudah saya simpan ke folder Dokumen.", task_class="general", risk="low", calculation=False)
        flagged = [c for c in checks if c.code == "claimed_action_without_tool"]
        self.assertEqual(len(flagged), 1)
        self.assertNotIn("claimed_action_without_tool", [c.code for c in qg.hard_failures(checks)])

    def test_action_evidence_is_carried_into_the_repair_pass(self):
        source = (HERE / "quality_gate.py").read_text(encoding="utf-8")
        self.assertEqual(len(re.findall(r"ToolEvidence\(action_tools=evidence\.action_tools\)", source)), 2)


class CapabilitiesToolTests(unittest.TestCase):
    def test_the_tool_may_be_used_on_the_model_own_initiative(self):
        description = tools_capabilities.CAPABILITIES_OVERVIEW.description
        self.assertIn("sendiri", description)
        self.assertIn("Hanya untuk melihat", description)


if __name__ == "__main__":
    unittest.main()
