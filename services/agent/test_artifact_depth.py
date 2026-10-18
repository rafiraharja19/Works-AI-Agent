"""Tes kedalaman kartu interaktif (Phase 146, tanpa jaringan).

Jalankan: GEMINI_API_KEY=x python -m unittest test_artifact_depth (dari Backend/ai)
"""

import json
import re
import unittest

from prompt_builder import DYNAMIC_SYSTEM_INSTRUCTION
from schemas import AskUserQuestionItem, CarouselArtifact
from tools_ask_user_question import ASK_USER_QUESTION


def _carousel_example() -> dict:
    match = re.search(r'<artifact type="carousel">\n(.*?)\n</artifact>', DYNAMIC_SYSTEM_INSTRUCTION, re.DOTALL)
    assert match, "contoh carousel tidak ditemukan"
    return json.loads(match.group(1))


class CarouselGuidanceTests(unittest.TestCase):
    def test_example_uses_all_supported_slide_fields_and_validates(self):
        data = _carousel_example()
        first = data["slides"][0]
        for field in ("stepNumber", "title", "content", "estimatedTime", "checklist", "warning", "codeBlock"):
            self.assertIn(field, first)
        CarouselArtifact.model_validate(data)
        self.assertGreaterEqual(len(first["content"].split()), 50)

    def test_prompt_states_depth_relevance_and_intro_rules(self):
        normalized = " ".join(DYNAMIC_SYSTEM_INSTRUCTION.split())
        for fragment in (
            "60-180 kata (maksimal 300)",
            'BUKAN generik ("Langkah 1", "Persiapan")',
            "Slide pertama = tujuan + prasyarat",
            "SATU kalimat utuh",
        ):
            self.assertIn(fragment, normalized)


class AskUserGuidanceTests(unittest.TestCase):
    def test_prompt_follows_claude_style_question_quality(self):
        normalized = DYNAMIC_SYSTEM_INSTRUCTION.replace("\n", " ")
        for fragment in (
            "KUALITAS PERTANYAAN (pendekatan Claude.ai)",
            '"description" WAJIB (15-40 kata)',
            "(Direkomendasikan)",
            "Tanyakan HANYA hal yang benar-benar mengubah jawabanmu",
        ):
            self.assertIn(fragment, normalized)

    def test_tool_declaration_keeps_original_shape(self):
        # Phase 151: `description` opsi dijadikan required (Phase 146) membuat model meratakan struktur `questions` pada
        # pipeline asli; deklarasi dikembalikan ke bentuk awal dan kedalaman diatur lewat blok prompt.
        params = ASK_USER_QUESTION.parameters.model_dump(exclude_none=True)
        option_schema = params["properties"]["questions"]["items"]["properties"]["options"]["items"]
        self.assertEqual(option_schema["required"], ["label"])

    def test_legacy_option_without_description_still_validates(self):
        item = AskUserQuestionItem.model_validate(
            {"question": "Pilih?", "header": "Pilihan", "multiSelect": False, "options": [{"label": "A"}, {"label": "B"}]}
        )
        self.assertEqual(len(item.options), 2)


if __name__ == "__main__":
    unittest.main()
