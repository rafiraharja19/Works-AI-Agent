"""Fase 31c.3 (ADR 31c §2.3): urutan lapisan system prompt yang benar-benar dikirim ke model, lewat jalur ``stream_response``."""

from __future__ import annotations

import asyncio
import os
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest import mock

import agent_memory
import context_usage
import personal
import project_instructions
import prompt_builder
import tools_local
from chat_pipeline import stream_response
from providers.common import CACHE_BOUNDARY
from router import classify_message
from schemas import ContextResult
from store import audit, bot_teams, bots, chat_data, db
from test_search_memory import fake_embedder

# Penanda tiap lapisan; snapshot = urutan kemunculannya (kemunculan ganda ikut terlihat).
MARKERS = {
    "rules": "QUALITY CONTRACT",
    "tools": "TOOLS FOR THE JOB",
    "persona": "PERSONA (",
    "soul": "<bot_soul",
    "project": "INSTRUKSI PROYEK",
    "user": "USER CONTEXT",
    "about": "TENTANG PENGGUNA",
    "prefs": "ACCOUNT PREFERENCES",
    "summary": "CONVERSATION SUMMARY",
    "BOUNDARY": CACHE_BOUNDARY,
    "route": "CURRENT ROUTING CONTEXT",
    "team_notes": "<team_notes team=",
    "bot_memory": "<bot_memory bot=",
    "files": "FILE CONTEXT",
    "response": "RESPONSE INSTRUCTIONS",
    "datetime": "CURRENT DATE AND TIME",
    "environment": "LINGKUNGAN KOMPUTER PENGGUNA",
}


def layers(text: str) -> list[str]:
    found: list[tuple[int, str]] = []
    for name, marker in MARKERS.items():
        start = text.find(marker)
        while start >= 0:
            found.append((start, name))
            start = text.find(marker, start + len(marker))
    return [name for _, name in sorted(found)]


class PromptHarness(unittest.TestCase):
    def setUp(self) -> None:
        db.reset(":memory:")
        self.addCleanup(db.close)
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        Path(folder.name, "AGENTS.md").write_text("Pakai pnpm di proyek ini.", encoding="utf-8")
        audit.add_folder(folder.name, "read")
        project_instructions.set_enabled(folder.name, True)
        personal.set_content("persona", "Santai dan langsung.", by="user")
        personal.set_content("about_me", "Saya mahasiswa teknik.", by="user")
        self.team = bot_teams.create_team("tim-alpha", "Tim Alpha")
        self.team_bot = bots.create_bot(self.team["id"], "analis-a", "Analis Alpha", soul="Riset teliti.", memory="format tabel")
        self.solo_bot = bots.create_bot("umum", "asisten", "Asisten", soul="Ramah.", memory="suka daftar")
        bot_teams.set_team_notes("umum", "Catatan umum.")
        bot_teams.set_team_notes(self.team["id"], "Catatan alpha.")
        for patcher in (
            mock.patch.dict(os.environ, {"WORKS_MEMORY_MAX_DISTANCE": "off"}),
            mock.patch.object(agent_memory, "_default_embedder", fake_embedder),
            mock.patch.object(tools_local, "local_tools_available", return_value=True),
            mock.patch.object(tools_local, "main_local_tools_available", return_value=True),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def conversation(self, team_id: str = "umum", bot_id: str | None = None) -> dict:
        cid = chat_data.create_conversation()["id"]
        db.execute("UPDATE conversations SET title = 'Uji', team_id = ?, bot_id = ?, running_summary = 'Ringkasan.' WHERE id = ?", (team_id, bot_id, cid))
        return db.row("SELECT * FROM conversations WHERE id = ?", (cid,))

    def send(self, conversation: dict, *, incognito: bool = False, agentic=None) -> dict:
        """Satu giliran; kembalikan kwargs ``generate_agentic_stream`` (system_instruction, tools, ...)."""
        captured: dict = {}

        def fake_agentic(**kwargs):
            captured.update(kwargs)
            return agentic(**kwargs) if agentic else iter(())

        def fake_gated(*, start, **_kwargs):
            yield from start()
            yield "ok"

        async def run() -> None:
            async for _ in stream_response._stream_chat_response(
                conversation=conversation, message="halo, cek rencana", user_name="Rafi", file_refs=[], file_context=None,
                temporary_file_paths=[], upload_candidates=[], incognito=incognito, client_history=None,
            ):
                pass

        with (
            mock.patch.object(stream_response, "generate_agentic_stream", side_effect=fake_agentic),
            mock.patch.object(stream_response, "gated_agentic_stream", side_effect=fake_gated),
            mock.patch.object(stream_response, "set_ai_status"),
            mock.patch.object(stream_response, "preferences_block_for", return_value="Jawab dalam bahasa Indonesia."),
            mock.patch.object(stream_response, "schedule_summary_refresh"),
            mock.patch.object(stream_response, "_maybe_generate_title"),
            mock.patch.object(stream_response, "web_search_configured", return_value=False),
        ):
            asyncio.run(run())
        return captured


class LayerOrderSnapshotTests(PromptHarness):
    maxDiff = None

    def snapshot(self, conversation: dict, **kwargs) -> list[str]:
        return layers(self.send(conversation, **kwargs)["system_instruction"])

    def test_snapshot_plain_chat(self) -> None:
        self.assertEqual(self.snapshot(self.conversation()), PLAIN)

    def test_snapshot_bot(self) -> None:
        self.assertEqual(self.snapshot(self.conversation("umum", self.solo_bot["id"])), BOT)

    def test_snapshot_bot_under_team(self) -> None:
        self.assertEqual(self.snapshot(self.conversation(self.team["id"], self.team_bot["id"])), BOT)

    def test_snapshot_incognito(self) -> None:
        self.assertEqual(self.snapshot(self.conversation(), incognito=True), INCOGNITO)

    def test_snapshot_resume(self) -> None:
        """Lanjutan kartu memakai ``system_instruction`` yang disimpan saat jeda, jadi lapisannya = lapisan yang disimpan."""
        saved: list[dict] = []

        def pausing(**kwargs):
            yield ("__paused__", "ask_user_question", {"questions": []}, {"model": "m", "system_instruction": kwargs["system_instruction"], "contents": []})

        with mock.patch.object(stream_response, "save_pending_tool_call", side_effect=lambda **kw: saved.append(kw["state"]) or "pending-1"):
            self.send(self.conversation(), agentic=pausing)
        self.assertEqual(layers(saved[0]["system_instruction"]), PLAIN)


_AFTER_BOUNDARY = ["route", "team_notes", "files", "response", "datetime"]
# ADR 31c bagian 2.3. Hanya blok lingkungan yang masih ditempel ``stream_response`` di belakang.
PLAIN = ["rules", "persona", "project", "user", "about", "prefs", "summary", "BOUNDARY", *_AFTER_BOUNDARY, "environment"]
BOT = ["rules", "persona", "soul", "project", "user", "about", "prefs", "summary", "BOUNDARY", "route", "team_notes", "bot_memory", "files", "response", "datetime"]
INCOGNITO = ["rules", "user", "summary", "BOUNDARY", "route", "files", "response", "datetime"]


class OwnerLayerTests(PromptHarness):
    """31c.3: persona dan instruksi proyek dirakit ``build_prompt``, bukan ditempel di belakang."""

    def test_persona_and_project_are_inside_the_cached_prefix_once(self) -> None:
        text = self.send(self.conversation())["system_instruction"]
        stable = text.split(CACHE_BOUNDARY)[0]
        for marker in ("PERSONA (", "TENTANG PENGGUNA", "INSTRUKSI PROYEK"):
            self.assertEqual((text.count(marker), stable.count(marker)), (1, 1), marker)

    def test_prompt_hash_changes_with_persona(self) -> None:
        def built(persona: str):
            return prompt_builder.build_prompt("halo", classify_message("halo"), ContextResult(recent_history=[]), persona_text=persona)

        self.assertNotEqual(built("PERSONA (a):\nsantai").prompt_hash, built("PERSONA (a):\nformal").prompt_hash)

    def test_context_usage_counts_each_owner_layer_once(self) -> None:
        seen: list[str] = []
        with mock.patch.object(context_usage, "estimate_tokens", side_effect=lambda text: seen.append(text) or 1):
            context_usage._baseline_sources("")
        system = max(seen, key=len)
        for marker in ("PERSONA (", "TENTANG PENGGUNA", "INSTRUKSI PROYEK"):
            self.assertEqual(system.count(marker), 1, marker)


class TimezoneLineTests(unittest.TestCase):
    """31c.3: zona prompt berasal dari ``schedule.local_tz()``, bukan offset yang ditanam."""

    def line(self, zone, *utc):
        instant = datetime(*utc, tzinfo=timezone.utc)

        class Clock(datetime):
            @classmethod
            def now(cls, tz=None):
                return instant.astimezone(tz)

        with mock.patch.dict(os.environ, {"WORKS_TIMEZONE": zone, "WORKS_UTC_OFFSET_HOURS": "9"}), \
                mock.patch.object(prompt_builder, "datetime", Clock):
            return prompt_builder._format_datetime_line()

    def test_named_zones_half_hour_and_dst(self):
        cases = [
            (("Asia/Jakarta", 2026, 1, 15, 0, 0), "Asia/Jakarta (UTC+07:00): Thursday, 15 January 2026 07:00"),
            (("Asia/Kolkata", 2026, 1, 15, 0, 0), "Asia/Kolkata (UTC+05:30): Thursday, 15 January 2026 05:30"),
            (("America/St_Johns", 2026, 1, 15, 12, 0), "America/St_Johns (UTC-03:30): Thursday, 15 January 2026 08:30"),
            (("America/New_York", 2026, 3, 8, 6, 59), "America/New_York (UTC-05:00): Sunday, 08 March 2026 01:59"),
            (("America/New_York", 2026, 3, 8, 7, 0), "America/New_York (UTC-04:00): Sunday, 08 March 2026 03:00"),
        ]
        for args, expected in cases:
            with self.subTest(args=args):
                self.assertEqual(self.line(*args), "Current date/time, " + expected)

    def test_unknown_zone_falls_back_to_os_zone(self):
        offset = datetime(2026, 1, 15, tzinfo=timezone.utc).astimezone().strftime("%z")
        self.assertIn(f"(UTC{offset[:3]}:{offset[3:5]})", self.line("Mars/Olympus", 2026, 1, 15, 0, 0))


if __name__ == "__main__":
    unittest.main()
