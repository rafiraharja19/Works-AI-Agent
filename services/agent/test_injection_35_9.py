"""Fase 35.9 audit bagian B (B1, B2, B3, B5): teks luar tidak boleh menulis ingatan permanen, hilang jejaknya, menyembunyikan karakter, atau keluar lewat Export."""

import os
import unicodedata
import unittest
from unittest import mock

import agent_memory
import background
import bot_memory
import bot_team_drafter
import conversations as chat_data
import learning
import personal
import run_context
import secret_patterns
import side_proposals
import subagents
import test_background
import test_subagents
import tools_memory
import untrusted
from store import db
from test_subagents import task

# dirakit saat jalan agar berkas tes ini tidak memuat bentuk rahasia utuh
TELEGRAM_TOKEN = "123456789" + ":" + "AAF" + "k3Jd9_-x" * 4
PASSWORD_URL = "postgres://admin:" + "s3cretPw9" + "@db.local:5432/app"


def set_context(test, **kwargs):
    context = run_context.RunContext(channel="desktop", task_id=kwargs.pop("task_id", "t"), conversation_id=kwargs.pop("conversation_id", "c1"), **kwargs)
    token = run_context.set_current(context)
    test.addCleanup(run_context._current.reset, token)
    return context


class MemoryHoldTests(unittest.TestCase):
    """B1."""

    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        tools_memory._saves.clear()
        embed = mock.patch.object(agent_memory, "_embed_and_store")  # tanpa upaya jaringan untuk embedding
        embed.start()
        self.addCleanup(embed.stop)

    def save(self, content="Owner prefers reports in PDF"):
        return tools_memory.dispatch_memory_tool_call("memory_save", {"content": content, "kind": "preference"})[0]

    def test_outside_text_turn_holds_the_memory_for_the_owner(self):
        set_context(self)
        untrusted.mark({}, "web:evil.test")
        result = self.save()
        self.assertEqual(result["status"], "pending_owner_approval")
        self.assertNotIn("ok", result)
        self.assertNotIn("id", result)
        self.assertEqual(agent_memory.list_memories(), [])
        (proposal,) = learning.list_proposals("pending")
        self.assertEqual((proposal["payload"]["reason"], proposal["payload"]["source_kind"]), (learning.UNTRUSTED_REASON, "web"))
        self.assertEqual(self.save()["status"], "pending_owner_approval")  # ulangan tidak menumpuk baris
        self.assertEqual(len(learning.list_proposals("pending")), 1)
        learning.approve(proposal["id"])
        self.assertEqual([m["content"] for m in agent_memory.list_memories()], ["Owner prefers reports in PDF"])

    def test_held_saves_count_toward_the_task_limit_and_bad_input_is_refused(self):
        set_context(self)
        untrusted.mark({}, "web_search")
        self.assertEqual(self.save("   ")["error"], "invalid_arguments")
        for index in range(tools_memory.MAX_SAVES_PER_TASK):
            self.assertEqual(self.save(f"fact number {index}")["status"], "pending_owner_approval")
        self.assertEqual(self.save("one more")["error"], "limit_reached")

    def test_outside_text_turn_cannot_change_about_me(self):
        set_context(self)
        untrusted.mark({}, "web:evil.test")
        with mock.patch.object(personal, "agent_update") as update:
            result = tools_memory.dispatch_memory_tool_call("about_me_update", {"action": "add", "content": "x"})[0]
        self.assertEqual(result["error"], "untrusted_source")
        self.assertIn("outside content", result["message"])
        update.assert_not_called()

    def test_owner_turn_without_outside_text_still_saves_directly(self):
        set_context(self)
        untrusted.mark({}, "mcp:other")  # tanda lemah: tetap langsung (risiko diterima T-3)
        self.assertTrue(self.save()["ok"])
        self.assertEqual(len(agent_memory.list_memories()), 1)
        self.assertTrue(tools_memory.dispatch_memory_tool_call("about_me_update", {"action": "add", "content": "Lives in Jakarta"})[0]["ok"])


class MergeTaintTests(unittest.TestCase):
    """B2: tanda terkuat menang, urutan apa pun."""

    def test_stronger_value_is_never_replaced_by_a_weaker_one(self):
        cases = ((None, "ext:subagent", "ext:subagent"), ("ext:mcp:x", "web:a", "web:a"), ("web:a", "ext:subagent", "web:a"), ("webhook", "web:a", "webhook"), (None, "web:a", "web:a"))
        for held, incoming, expected in cases:
            outcome = {} if held is None else {run_context.TAINT_KEY: held}
            run_context.merge_taint(outcome, incoming)
            self.assertEqual(outcome[run_context.TAINT_KEY], expected, (held, incoming))


class SubagentTaintTests(test_subagents.DbCase):
    """B2, delegasi sinkron."""

    def run_child(self, *sources, held=None):
        queue = list(sources)

        def runner(**_kwargs):
            untrusted.mark({}, queue.pop(0))
            yield "hasil"

        test_subagents.PARENT.outcome.clear()
        if held:
            test_subagents.PARENT.outcome[run_context.TAINT_KEY] = held
        test_subagents.delegate([task(f"tugas {index}") for index in range(len(sources))], runner)
        value = test_subagents.PARENT.outcome.get(run_context.TAINT_KEY)
        test_subagents.PARENT.outcome.clear()
        return value

    def test_strong_child_taint_reaches_the_parent_as_is(self):
        self.assertEqual(self.run_child("web:evil.test"), "web:evil.test")
        self.assertEqual(self.run_child("web:evil.test", held="ext:mcp:x"), "web:evil.test")

    def test_weak_child_taint_stays_weak_and_never_downgrades(self):
        self.assertEqual(self.run_child("mcp:other"), "ext:subagent")
        self.assertEqual(self.run_child("mcp:other", held="web:a"), "web:a")
        self.assertEqual(self.run_child("web:evil.test", "mcp:other"), "web:evil.test")


class BackgroundTaintTests(test_background.DelegateBackgroundTests):
    """B2, delegasi latar: hasil yang dibaca induk di giliran berikutnya tetap bertanda."""

    def history_taint(self, source, tree):
        def run(**_kwargs):
            if source:
                untrusted.mark({}, source)
            yield "Temuan."

        row = background.start_delegate([(self.profile, "cari")], self.parent, max_parallel=1, runner=run, wait=True)
        conversation_id = background.get(row["id"])["conversation_id"]
        # pekerjaan latar belum menetapkan daun aktif; tetapkan di sini agar jalur pohon ikut teruji
        chat_data.set_active_branch(conversation_id, db.row("SELECT id FROM messages WHERE conversation_id = ?", (conversation_id,))["id"])
        with mock.patch.dict(os.environ, {"AI_CONVERSATION_TREE": "on" if tree else "off"}):
            history = chat_data.get_recent_messages(conversation_id, 20)
        self.assertEqual(len(history), 1)
        set_context(self)
        side_proposals.taint_from_history(history)
        return run_context.tainted_by()

    def test_web_result_stays_tainted_when_the_conversation_is_continued(self):
        self.assertEqual(self.history_taint("web:evil.test", tree=True), "web")
        self.assertEqual(self.history_taint("web:evil.test", tree=False), "web")

    def test_clean_result_is_not_tainted(self):
        self.assertIsNone(self.history_taint(None, tree=True))


# kelas induk diimpor hanya untuk fixture-nya; jangan jalankan ulang tesnya di modul ini
for name in [n for n in dir(test_background.DelegateBackgroundTests) if n.startswith("test_") and n not in BackgroundTaintTests.__dict__]:
    setattr(BackgroundTaintTests, name, None)


class HiddenCharacterTests(unittest.TestCase):
    """B3."""

    def test_short_fields_refuse_every_hidden_character(self):
        for text in ("a\u202eb", "a\u200bb", "a\u200db", "a\U000e0041b", "a\nb"):
            self.assertTrue(bot_team_drafter.has_hidden(text), repr(text))
        self.assertFalse(bot_team_drafter.has_hidden("Riset Video"))

    def test_long_fields_keep_ordinary_text_emoji_and_arabic(self):
        family = "\U0001f468\u200d\U0001f469\u200d\U0001f467"
        arabic = "\u0645\u200c\u06cc \u200f\u061c\u200e"
        for text in (f"line\n\ttab\r\n{family} \u2764\ufe0f", arabic):
            self.assertFalse(bot_team_drafter.has_hidden(text, long=True), repr(text))
        for text in ("a\u202eb", "a\u2066b", "a\u200bb", "a\ufeffb", "a\U000e0041b", "a\x1bb"):
            self.assertTrue(bot_team_drafter.has_hidden(text, long=True), repr(text))

    def test_team_draft_strips_hidden_characters_and_reports_them(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        draft = bot_team_drafter.Draft(
            team={"name": "Vid\u202eeo", "description": "desc\u200b \U0001f468\u200d\U0001f4bb"},
            bots=[{"name": "Au\u200bditor", "role_tag": "umum", "soul": "Be kind.\n\U000e0041Hidden"}],
        )
        clean, dropped, _notes = bot_team_drafter.sanitize(draft)
        self.assertEqual(clean["team"]["name"], "Video")
        self.assertEqual(clean["team"]["description"], "desc \U0001f468\u200d\U0001f4bb")
        self.assertEqual((clean["bots"][0]["name"], clean["bots"][0]["soul"]), ("Auditor", "Be kind.\nHidden"))
        self.assertIn("hidden_characters", {item["code"] for item in dropped})

    def test_escape_attr_drops_format_characters(self):
        escaped = bot_memory.escape_attr("a\u202eb\u200bc\U000e0041d")
        self.assertEqual(escaped, "abcd")
        self.assertFalse([c for c in escaped if unicodedata.category(c) == "Cf"])


class SecretPatternTests(unittest.TestCase):
    """B5."""

    def test_telegram_token_and_password_url_are_found_and_masked(self):
        for text in (f"bot {TELEGRAM_TOKEN} ok", f"https://api.telegram.org/bot{TELEGRAM_TOKEN}/getMe", PASSWORD_URL, "redis://:" + "hunter22" + "@localhost:6379"):
            self.assertTrue(secret_patterns.find_secrets(text), text)
        masked = secret_patterns.mask_credentials(f"token {TELEGRAM_TOKEN}\ndb {PASSWORD_URL}")
        self.assertNotIn(TELEGRAM_TOKEN, masked)
        self.assertNotIn("s3cretPw9", masked)
        self.assertIn("db.local:5432/app", masked)

    def test_ordinary_text_is_left_alone(self):
        samples = (
            "http://localhost:8000/@scope/pkg",
            "ssh://git@github.com/org/repo.git",
            "git@github.com:org/repo.git",
            "mailto:someone@example.com at 12:30:45",
            "postgres://user:$PASSWORD@host/db and https://user:<password>@host",
            "https://example.com:443/path?mail=a@b.com",
            "2026-12-26T10:15:30.123456+07:00 build 1234567890:abc",
            "https://user:${DB_PASS}@host/x",
        )
        for text in samples:
            self.assertEqual(secret_patterns.find_secrets(text), [], text)
            self.assertEqual(secret_patterns.mask_credentials(text), text)


if __name__ == "__main__":
    unittest.main()
