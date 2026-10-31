"""Fase 21.2 (AB-04-01): rujukan file Gemini tidak menggagalkan giliran di adapter non-Gemini."""

import unittest

from providers.anthropic import to_anthropic_messages
from providers.messages import file_part, message, text_part, unavailable_file_text
from providers.openai_compat import to_openai_messages


def turn():
    return [message("user", [file_part("files/abc", "application/pdf"), text_part("ringkas lampiran ini")])]


class FilePartTests(unittest.TestCase):
    def test_openai_adapter_replaces_file_ref_with_a_note(self):
        out = to_openai_messages(turn(), None)
        content = out[-1]["content"]
        self.assertIsInstance(content, list)
        self.assertEqual(content[0], {"type": "text", "text": unavailable_file_text(file_part("files/abc", "application/pdf"))})
        self.assertNotIn("files/abc", str(out))  # URI Gemini tidak bocor ke provider lain

    def test_anthropic_adapter_replaces_file_ref_with_a_note(self):
        out = to_anthropic_messages(turn())
        blocks = out[-1]["content"]
        self.assertEqual(blocks[0]["type"], "text")
        self.assertIn("application/pdf", blocks[0]["text"])
        self.assertNotIn("files/abc", str(out))


if __name__ == "__main__":
    unittest.main()
