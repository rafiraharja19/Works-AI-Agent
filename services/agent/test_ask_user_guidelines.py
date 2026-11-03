"""14b.B2h (audit B2): pedoman kapan bertanya ada di deskripsi tool `ask_user_question` (snapshot) dan di prompt sistem."""

import unittest

import prompt_builder
import tools_ask_user_question as tool

DESCRIPTION_SNAPSHOT = (
    "Ask the user 1-4 questions. Ask ONLY when the next step is hard to undo, or there is more than one reasonable path and the answer "
    "cannot be taken from the request, the conversation, or the files you can read. Do not ask what you can find out yourself, and do not "
    "ask about things that are clear or have a sensible default. Do not run the action you are asking about until the user has answered. "
    "If the user declines or cancels, do not run it and explain what the next step could be. Mark an option that deletes or overwrites "
    "something with tone \"danger\". Call this tool ALONE (never together with another tool call in the same turn) -- generation stops "
    "here until the user answers."
)


class ToolDescriptionSnapshotTests(unittest.TestCase):
    def test_description_is_the_reviewed_text(self):
        self.assertEqual(tool.ASK_USER_QUESTION.description, DESCRIPTION_SNAPSHOT)

    def test_question_and_option_fields_and_the_danger_tone(self):
        item = tool.ASK_USER_QUESTION.parameters["properties"]["questions"]["items"]["properties"]
        self.assertEqual(sorted(item), ["header", "input_type", "multiSelect", "options", "question", "rank"])
        option = item["options"]["items"]["properties"]
        self.assertEqual(sorted(option), ["description", "label", "preview", "tone"])
        self.assertEqual(option["tone"]["enum"], ["primary", "danger", "neutral"])


class SystemPromptGuidelineTests(unittest.TestCase):
    def prompt_text(self) -> str:
        found = [value for value in vars(prompt_builder).values() if isinstance(value, str) and "KAPAN BERTANYA" in value]
        self.assertEqual(len(found), 1, "pedoman bertanya harus ada tepat satu kali di prompt sistem")
        return found[0]

    def test_the_prompt_carries_every_point_of_the_guideline(self):
        text = self.prompt_text()
        for point in (
            "sulit\ndibatalkan",  # hanya bila sulit dibatalkan
            "lebih dari satu jalur wajar",
            "JANGAN menanyakan hal yang bisa kamu cari sendiri",
            "TIDAK boleh dijalankan\nsebelum pengguna menjawab",
            "Not now",
            "jelaskan langkah berikutnya",
            'tone "danger"',
        ):
            self.assertIn(point, text)


if __name__ == "__main__":
    unittest.main()
