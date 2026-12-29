"""31e.7b: kata kunci yang menyiapkan fitur, dan catatan apa yang dikirim."""

import os
import unittest
from unittest import mock

import conversations
import response_telemetry
import run_context
import tool_registry
import tools_open
from agent_context import loader, selector
from fixtures.selector_cases import NEGATIVE, POSITIVE
from store import db
from test_agent_context_lean import LEAN, build

ALL = tools_open.ARTIFACT_GUIDES + tuple(tool_registry.FEATURE_TOOLS)


class SelectorTest(unittest.TestCase):
    def test_sixty_each(self):
        self.assertEqual((len(POSITIVE), len(NEGATIVE)), (60, 60))

    def test_clear_requests_prepare_the_feature(self):
        missed = [(want, message, got) for want, message in POSITIVE if want not in (got := selector.select(message, ALL))]
        self.assertEqual(missed, [])

    def test_ordinary_messages_prepare_nothing(self):
        wrong = [(message, got) for message in NEGATIVE if (got := selector.select(message, ALL))]
        # Salah siap yang diketahui: "show ... recipe author" terbaca sebagai permintaan resep.
        self.assertEqual(wrong, [("Show some respect to the recipe author, he said.", ["recipe"])])

    def test_a_code_function_is_not_a_plot(self):
        for message in ("Buat fungsi Python yang menghitung rata-rata", "write a function that sorts a list"):
            self.assertEqual(selector.select(message, ALL), [], message)

    def test_dont_forget_is_a_request_not_a_prohibition(self):
        for message in ("jangan lupa ingatkan aku jam 8", "don't forget to remind me at 8"):
            self.assertEqual(selector.select(message, ALL), ["reminder"], message)
        for message in ("mau beli game baru", "Ajari saya membaca grafik fungsi linear."):
            self.assertEqual(selector.select(message, ALL), [], message)

    def test_at_most_three_and_only_available(self):
        message = "buatkan grafik, buatkan kuis, buatkan diagram, buatkan resep"
        self.assertEqual(selector.select(message, ALL), ["chart", "quiz", "diagram"])
        self.assertEqual(selector.select(message, ["recipe"]), ["recipe"])

    def test_code_and_quoted_text_are_not_scanned(self):
        self.assertEqual(selector.select("apa arti ini?\n```\nbuatkan kuis\n```\n> remind me later", ALL), [])

    def test_every_feature_has_keywords(self):
        self.assertEqual([name for name in ALL if not loader.RULES[f"guides/{name}"].keywords], [])


class PreparedPromptTest(unittest.TestCase):
    def setUp(self):
        patch = mock.patch.dict(os.environ, LEAN)
        patch.start()
        self.addCleanup(patch.stop)

    def _build(self, message, *, channel="desktop", tool_names=("open", "schedule_manage"), **kwargs):
        token = run_context.set_current(run_context.RunContext(channel=channel))
        self.addCleanup(run_context._current.reset, token)
        return build(message, tool_names=list(tool_names), **kwargs)

    def test_guide_lands_in_changing_part(self):
        result = self._build("buatkan kuis tentang planet")
        stable, changing = result.system_instruction[: result.stable_prefix_chars], result.system_instruction[result.stable_prefix_chars:]
        self.assertIn(loader.text("guides/quiz"), changing)
        self.assertIn(loader.text("guides/artifact"), changing)
        self.assertNotIn(loader.text("guides/quiz"), stable)

    def test_not_for_unavailable_channel_or_untrusted_origin(self):
        for channel in ("telegram", "scheduler", "email"):
            with self.subTest(channel):
                self.assertNotIn(loader.text("guides/quiz"), self._build("buatkan kuis", channel=channel).system_instruction)
        self.assertNotIn(loader.text("guides/quiz"), self._build("buatkan kuis", tool_names=()).system_instruction)

    def test_history_is_not_scanned(self):
        result = self._build("lanjutkan", history=[{"role": "user", "content": "buatkan kuis"}])
        self.assertNotIn(loader.text("guides/quiz"), result.system_instruction)

    def test_record_has_names_only(self):
        result = self._build("buatkan kuis tentang RAHASIA")
        telemetry = response_telemetry.ResponseTelemetry(request_id="r")
        telemetry.record_prompt(result.system_instruction, result.contents)
        telemetry.record_tools(["open", "schedule_manage"])
        telemetry.record_tool_call("open", {"name": "chart"})
        telemetry.record_tool_call("open", {"name": "RAHASIA"})
        log = telemetry.message_usage()["context_log"]
        self.assertEqual((log["profile"], log["prepared"], log["opened"]), ("lean", ["quiz"], ["chart"]))
        self.assertEqual(log["tools"], ["open", "schedule_manage"])
        self.assertIn("core/answer", log["rules"])
        self.assertFalse([name for name in log["rules"] if name.startswith("classic/")])
        self.assertNotIn("RAHASIA", str(log))


class StoredRecordTest(unittest.TestCase):
    def test_context_log_is_saved_with_the_answer(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        telemetry = response_telemetry.ResponseTelemetry(request_id="r")
        telemetry.record_tools(["open"])
        telemetry.record_tool_call("open", {"name": "quiz"})
        cid = db.insert("conversations", {})["id"]
        saved = conversations.insert_message(cid, "assistant", "hai", usage=telemetry.message_usage())
        stored = db.row("SELECT context_log FROM messages WHERE id = ?", (saved["id"],))["context_log"]
        self.assertEqual(stored, {"opened": ["quiz"], "tools": ["open"]})


if __name__ == "__main__":
    unittest.main()
