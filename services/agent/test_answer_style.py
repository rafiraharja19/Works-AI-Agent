"""31c.4: gaya jawaban (Ringkas/Seimbang/Lengkap), satu resolver. ADR 31c 2.4."""

from __future__ import annotations

import os
import unittest
from unittest.mock import patch

from response_profile import resolve_answer_style
from test_prompt_layers import PromptHarness


class ResolverTableTest(unittest.TestCase):
    def test_every_level(self):
        # (pesan, bot, team, "Answer length", hasil)
        table = [
            ("Apa itu DNS?", None, None, None, "balanced"),
            ("Apa itu DNS?", None, "balanced", None, "balanced"),
            ("Apa itu DNS?", None, None, "terse", "short"),
            ("Apa itu DNS?", None, None, "brief", "short"),
            ("Apa itu DNS?", None, None, "standard", "balanced"),
            ("Apa itu DNS?", None, None, "detailed", "detailed"),
            ("Apa itu DNS?", None, "balanced", "detailed", "detailed"),  # K-7: balanced = ikuti
            ("Apa itu DNS?", None, "short", "detailed", "short"),
            ("Apa itu DNS?", None, "detailed", "brief", "detailed"),
            ("Apa itu DNS?", "short", "detailed", "detailed", "short"),
            ("Apa itu DNS?", "balanced", "detailed", "terse", "balanced"),
            ("Apa itu DNS?", "detailed", "short", "brief", "detailed"),
            ("Jelaskan DNS secara rinci", "short", "short", "brief", "detailed"),
            ("Jawab singkat: apa itu DNS?", "detailed", "detailed", "detailed", "short"),
        ]
        for message, bot, team, account, expected in table:
            with self.subTest(message=message, bot=bot, team=team, account=account):
                self.assertEqual(
                    resolve_answer_style(message, bot_style=bot, team_style=team, account_length=account), expected
                )


class BriefNegationTest(unittest.TestCase):
    """31c.10 (A5): penyangkalan dan permintaan meringkas dokumen bukan permintaan jawaban singkat."""

    def test_table(self):
        table = [
            ("Don't be brief", False),
            ("don't be brief, explain everything", False),
            ("Don’t keep it short.", False),
            ("Do not keep it short", False),
            ("Please don't make it too short", False),
            ("not too short please", False),
            ("No need to be concise here", False),
            ("jangan terlalu singkat", False),
            ("Jangan dibuat terlalu singkat ya", False),
            ("Jangan jawab singkat, jelaskan semuanya", False),
            ("Apa arti 'brief' dalam hukum?", False),
            ("What does \"concise\" mean?", False),
            ("apa arti kata singkat", False),
            ("Ringkas dokumen ini secara lengkap", False),
            ("Tolong ringkaskan laporan rapat tadi", False),
            ("Ringkas isi berkas ini", False),
            ("Jawab singkat: apa itu DNS?", True),
            ("Be brief", True),
            ("Keep it short, please", True),
            ("Jelaskan DNS dengan ringkas", True),
            ("Ringkas saja", True),
            ("Ringkas dokumen ini, singkat saja", True),
            ("Short answer please", True),
            ("Tidak perlu panjang-panjang", True),
            ("jangan terlalu detail", True),
            ("Not too detailed, thanks", True),
            ("Don't be long, keep it short", True),
        ]
        for message, short in table:
            with self.subTest(message):
                self.assertEqual(resolve_answer_style(message, account_length="detailed") == "short", short)


class PreferenceCacheIsolationTest(unittest.TestCase):
    """31c.10 (A6): mengganti basis data (tes) membuang cache blok preferensi."""

    def test_a_database_swap_drops_the_cached_block(self):
        import account_memory
        from store import db

        db.reset(":memory:")
        self.addCleanup(db.close)
        with patch.object(account_memory, "enabled", return_value=True):
            account_memory.AccountMemory().set("response_length", "brief")
            self.assertIn("brief", account_memory.preferences_block_for())
            db.reset(":memory:")
            self.assertEqual(account_memory.preferences_block_for(), "")


class PromptPerProfileTest(unittest.TestCase):
    MESSAGE = "Jelaskan apa itu DNS"
    NEUTRAL = "Apa itu DNS?"

    def _prompt(self, style=None, message=NEUTRAL, env=None, **kwargs):
        import prompt_builder
        from context_manager import ContextResult
        from router import classify_message

        if style is not None:
            kwargs["answer_style"] = style
        with patch.dict(os.environ, env or {}), patch.object(prompt_builder, "_format_datetime_line", return_value="T"):
            return prompt_builder.build_prompt(
                message, classify_message(message), ContextResult(recent_history=[]), **kwargs
            )

    def test_lengkap_is_byte_identical_to_old_behaviour(self):
        for env in ({}, {"AI_DEPTH_POLICY": "legacy"}):
            with self.subTest(env=env):
                self.assertEqual(
                    self._prompt("detailed", env=env).system_instruction, self._prompt(env=env).system_instruction
                )

    def test_balanced_and_short_add_block_in_stable_part(self):
        from prompt_builder import CACHE_BOUNDARY

        for style, title in (("balanced", "ANSWER STYLE: BALANCED"), ("short", "ANSWER STYLE: CONCISE")):
            with self.subTest(style=style):
                text = self._prompt(style, persona_text="PERSONA-X", account_preferences_text="PREFS-X").system_instruction
                self.assertIn(title, text)
                self.assertLess(text.index("PERSONA-X"), text.index(title))
                self.assertLess(text.index("PREFS-X"), text.index(title))
                self.assertLess(text.index(title), text.index(CACHE_BOUNDARY))

    def test_beginner_rule_only_in_lengkap(self):
        env = {"AI_DEPTH_POLICY": "legacy"}
        self.assertIn("Assume the user is a beginner", self._prompt("detailed", env=env).system_instruction)
        for style in ("balanced", "short"):
            for current in (env, {}):
                with self.subTest(style=style, env=current):
                    text = self._prompt(style, message=self.MESSAGE, env=current).system_instruction
                    for phrase in ("Assume the user is a beginner", "Assume a beginner", "a beginner needs",
                                   "a beginner understand", "Short answers are the exception"):
                        self.assertNotIn(phrase, text)
                    self.assertIn("- Do not reveal chain-of-thought.", text)

    def test_length_profile_per_style(self):
        length = {s: self._prompt(s, message=self.MESSAGE).response_plan.length_profile
                  for s in ("short", "balanced", "detailed")}
        self.assertEqual(length, {"short": "brief", "balanced": "standard", "detailed": "detailed"})

    def test_high_risk_is_never_shortened(self):
        message = "Berapa dosis paracetamol untuk anak demam?"
        for style in ("short", "balanced"):
            with self.subTest(style=style):
                self.assertEqual(
                    self._prompt(style, message=message).system_instruction,
                    self._prompt(message=message).system_instruction,
                )

    def test_profile_does_not_weaken_rules(self):
        text = self._prompt("short").system_instruction
        block = text[text.index("ANSWER STYLE: CONCISE"):]
        for phrase in ("safety", "tool", "SOUL", "persona"):
            self.assertIn(phrase, block[:900])


class TurnStyleTest(unittest.TestCase):
    """Jalur chat: "Answer length" tersimpan -> resolver -> Bot/Team."""

    def test_account_length_respects_memory_switch(self):
        import account_memory
        import response_profile

        class Memory:
            def active_values(self):
                return {"response_length": "terse"}

        with patch.object(account_memory, "AccountMemory", Memory):
            with patch.object(account_memory, "enabled", return_value=True):
                self.assertEqual(response_profile.account_length(), "terse")
            with patch.object(account_memory, "enabled", return_value=False):
                self.assertIsNone(response_profile.account_length())

    def test_preference_line_is_dropped_when_overridden(self):
        from account_memory import drop_answer_length, render_preferences_block

        block = render_preferences_block({"response_length": "brief", "tone": "casual"})
        dropped = drop_answer_length(block)
        self.assertNotIn("brief answers", dropped)
        self.assertIn("casual tone", dropped)


if __name__ == "__main__":
    unittest.main()


class ChatPathTest(PromptHarness):
    """Jalur ``stream_response`` sungguhan: setelan tersimpan -> prompt yang dikirim ke model."""

    def setUp(self):
        super().setUp()
        # Harness offline menandai semua request legacy, sehingga preferensi akun mati; nyalakan.
        memory_on = patch("account_memory.enabled", return_value=True)
        memory_on.start()
        self.addCleanup(memory_on.stop)

    def prompt(self, conversation, **kwargs) -> str:
        return self.send(conversation, **kwargs)["system_instruction"]

    def test_no_setting_is_balanced_and_bot_team_override(self):
        from account_memory import AccountMemory
        from store import bot_teams, bots

        plain = self.conversation()
        self.assertIn("ANSWER STYLE: BALANCED", self.prompt(plain))

        AccountMemory().set("response_length", "detailed")
        self.assertNotIn("ANSWER STYLE", self.prompt(plain))
        team_chat = self.conversation(self.team["id"], self.team_bot["id"])
        self.assertNotIn("ANSWER STYLE", self.prompt(team_chat))  # Team bawaan "balanced" = ikuti

        bot_teams.update_team(self.team["id"], {"default_style": "short"})
        self.assertIn("ANSWER STYLE: CONCISE", self.prompt(team_chat))
        bots.update_bot(self.team_bot["id"], style_override="balanced")
        self.assertIn("ANSWER STYLE: BALANCED", self.prompt(team_chat))

    def test_terse_stays_and_is_dropped_when_bot_overrides(self):
        from account_memory import AccountMemory
        from store import bots

        AccountMemory().set("response_length", "terse")
        self.assertIn("TERSE STYLE", self.prompt(self.conversation()))
        bots.update_bot(self.solo_bot["id"], style_override="detailed")
        self.assertNotIn("TERSE STYLE", self.prompt(self.conversation("umum", self.solo_bot["id"])))
