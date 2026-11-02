"""Fase 21.4 (AB-03-19): klarifikasi dilonggarkan -- utamakan jawaban penuh, boleh bertanya bila ambiguitas material."""

import unittest

import response_planner
import tools_ask_user_question as tool


class ToolDescriptionTests(unittest.TestCase):
    def test_description_allows_material_ambiguity(self):
        text = tool.ASK_USER_QUESTION.description
        self.assertIn("more than one reasonable path", text)
        self.assertIn("hard to undo", text)
        self.assertNotIn("BUKAN sesuatu", text)  # larangan keras lama
        self.assertIn("ALONE", text)  # aturan panggil sendirian tetap


class PlannerChecksTests(unittest.TestCase):

    def test_policy_texts(self):
        src = open(response_planner.__file__, encoding="utf-8").read()
        self.assertIn("Prefer a complete answer", src)
        self.assertIn("after skip/cancel never re-ask", src)  # larangan tetap setelah skip/cancel
        self.assertNotIn("Do not call ask_user_question or block on a clarification.", src)


if __name__ == "__main__":
    unittest.main()
