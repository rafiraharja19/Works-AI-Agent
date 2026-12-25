"""Prefiks prompt stabil (15.3-a): bagian yang sama antar-turn berada di depan; tanggal/jam di paling akhir supaya cache prefiks bisa dipakai."""

import re
import unittest
from datetime import datetime, timedelta, timezone
from unittest import mock

import prompt_builder
from prompt_builder import build_prompt
from schemas import ContextResult, FileContext, RouteResult

ROUTE_A = RouteResult(intent="general", complexity="standard", model="m")
ROUTE_B = RouteResult(intent="analysis", complexity="complex", model="m")
SUMMARY = "Pengguna sedang menyusun anggaran rumah tangga bulanan."
PREFS = "Jawab ringkas dan formal."
STORED = "- id f1: laporan.pdf (digest: laporan keuangan)"
DATE_RE = re.compile(r"Current date/time[^\n]*")


ZONE = timezone(timedelta(hours=7))

def build(message, route=ROUTE_A, *, summary=SUMMARY, user="Rafi", prefs=PREFS, stored=STORED, history=None, file_context=None, when=None):
    context = ContextResult(recent_history=history or [], current_intent="general", summary=summary)
    fixed = when or datetime(2026, 10, 25, 9, 30, tzinfo=ZONE)
    with mock.patch.object(prompt_builder, "datetime") as fake:
        fake.now.return_value = fixed
        return build_prompt(message=message, route=route, context=context, user_name=user, account_preferences_text=prefs, stored_files_text=stored, file_context=file_context)


def common_prefix(a: str, b: str) -> str:
    length = 0
    for left, right in zip(a, b):
        if left != right:
            break
        length += 1
    return a[:length]


class StablePrefixTests(unittest.TestCase):
    def test_date_and_time_come_last(self):  # C13-03
        text = build("Apa itu opportunity cost?").system_instruction
        match = DATE_RE.search(text)
        self.assertIsNotNone(match)
        self.assertEqual(text[match.end():].strip(), "")  # tidak ada apa pun sesudah baris tanggal
        self.assertEqual(len(DATE_RE.findall(text)), 1)

    def test_two_turns_with_different_messages_share_the_stable_prefix(self):  # C13-03
        first = build("Apa itu opportunity cost?")
        second = build("Bandingkan bunga majemuk dan bunga tunggal untuk tabungan 5 tahun", route=ROUTE_B)
        shared = common_prefix(first.system_instruction, second.system_instruction)
        self.assertGreaterEqual(len(shared), first.stable_prefix_chars)
        self.assertEqual(first.stable_prefix_chars, second.stable_prefix_chars)
        for expected in (prompt_builder.RICH_BASE_SYSTEM_PROMPT[:200], "Rafi", PREFS, SUMMARY, STORED):
            self.assertIn(expected, first.system_instruction[: first.stable_prefix_chars], expected)

    def test_the_clock_never_breaks_the_prefix(self):  # C13-03
        morning = build("Halo", when=datetime(2026, 10, 25, 9, 30, tzinfo=ZONE))
        evening = build("Halo", when=datetime(2026, 10, 26, 21, 5, tzinfo=ZONE))
        self.assertEqual(morning.system_instruction[: morning.stable_prefix_chars], evening.system_instruction[: evening.stable_prefix_chars])
        # Hanya baris tanggal yang berbeda di seluruh prompt untuk pesan yang sama.
        self.assertEqual(DATE_RE.sub("", morning.system_instruction), DATE_RE.sub("", evening.system_instruction))
        self.assertNotEqual(morning.system_instruction, evening.system_instruction)

    def test_turn_specific_sections_are_after_the_prefix(self):  # C13-03
        result = build("Apa itu opportunity cost?", file_context=FileContext(name="x.pdf", mime_type="application/pdf", available=True, instruction="ringkas"))
        text, boundary = result.system_instruction, result.stable_prefix_chars
        for header in ("CURRENT ROUTING CONTEXT", "FILE CONTEXT", "RESPONSE INSTRUCTIONS"):
            self.assertGreater(text.index(header), boundary, header)
        for header in ("USER CONTEXT", "ACCOUNT PREFERENCES", "CONVERSATION SUMMARY", "STORED FILES"):
            self.assertLess(text.index(header), boundary, header)

    def test_a_changed_summary_moves_only_the_part_after_it(self):  # C13-03
        a = build("Halo", summary="Ringkasan lama")
        b = build("Halo", summary="Ringkasan baru yang berbeda")
        shared = common_prefix(a.system_instruction, b.system_instruction)
        self.assertIn("USER CONTEXT", shared)
        self.assertIn(PREFS, shared)  # preferensi akun berada sebelum ringkasan

    def test_every_section_is_still_present_without_optional_inputs(self):  # C13-03
        text = build("Halo", summary=None, user=None, prefs="", stored="").system_instruction
        for header in ("USER CONTEXT", "CURRENT ROUTING CONTEXT", "CONVERSATION SUMMARY", "FILE CONTEXT", "RESPONSE INSTRUCTIONS"):
            self.assertIn(header, text)
        self.assertNotIn("ACCOUNT PREFERENCES", text)
        self.assertIn("User name: Not available", text)


class CodingRulesBlockTests(unittest.TestCase):  # 22.3-b
    @staticmethod
    def with_rules(text):
        context = ContextResult(recent_history=[], current_intent="general", summary=SUMMARY)
        fixed = datetime(2026, 10, 25, 9, 30, tzinfo=ZONE)
        with mock.patch.object(prompt_builder, "datetime") as fake:
            fake.now.return_value = fixed
            return build_prompt(message="Halo", route=ROUTE_A, context=context, user_name="Rafi", account_preferences_text=PREFS, stored_files_text=STORED, coding_rules_text=text)

    def test_empty_rules_leave_the_prompt_byte_identical(self):
        self.assertEqual(self.with_rules("").system_instruction, build("Halo").system_instruction)
        self.assertEqual(self.with_rules("").stable_prefix_chars, build("Halo").stable_prefix_chars)

    def test_rules_add_exactly_one_block_inside_the_stable_prefix(self):
        import coding_rules

        for level in ("lite", "full", "ultra"):
            text = coding_rules.block(level)
            base, result = build("Halo"), self.with_rules(text)
            self.assertEqual(result.system_instruction.count("CODING RULES (level: "), 1)
            self.assertEqual(result.system_instruction.count(text), 1)
            self.assertLess(result.system_instruction.index(text), result.stable_prefix_chars)
            self.assertEqual(result.system_instruction.replace("\n" + text + "\n", "", 1), base.system_instruction)
            self.assertEqual(result.stable_prefix_chars, base.stable_prefix_chars + len(text) + 2)

    def test_block_text_follows_the_level_and_off_is_empty(self):
        import coding_rules

        self.assertEqual(coding_rules.block("off"), "")
        self.assertEqual(coding_rules.block("bogus"), "")
        lite, full, ultra = (coding_rules.block(level) for level in ("lite", "full", "ultra"))
        self.assertIn("let the user pick", lite)
        self.assertIn("The best code is the code never written", full)
        self.assertIn("push back", ultra)
        for text in (lite, full, ultra):
            self.assertNotIn("/ponytail", text)  # bagian khusus Claude Code tidak ikut


if __name__ == "__main__":
    unittest.main()
