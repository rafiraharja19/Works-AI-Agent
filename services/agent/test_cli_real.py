"""CLI Claude Code asli lawan Messages API tiruan di 127.0.0.1: yang tidak bisa dibuktikan transport tiruan (37.3, audit #1115).

Tidak ada panggilan model. Jalankan di mesin yang punya ``claude`` (CI melewatinya):
    WORKS_REAL_CLI=1 .venv/Scripts/python.exe run_offline_tests.py -k test_cli_real
"""

from __future__ import annotations

import asyncio
import json
import os
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock

import automation_pause
from cli_engine import claude, project_hooks, registry, session_manager
from cli_engine.base import SessionSpec
from store import app_settings, db
from test_cli_permissions import isolate_instructions


class _Model(BaseHTTPRequestHandler):
    """Menjawab ``script`` (nama alat, argumen) satu per satu, lalu teks "done". Mencatat yang dilihat "model"."""

    script: list = []
    bodies: list = []  # system + messages setiap permintaan sesi utama

    def log_message(self, *_args) -> None:
        pass

    def do_HEAD(self) -> None:
        self.send_response(200)
        self.end_headers()

    do_GET = do_HEAD

    def do_POST(self) -> None:
        body = json.loads(self.rfile.read(int(self.headers.get("content-length", 0))) or b"{}")
        if "count_tokens" in self.path:
            return self._send(json.dumps({"input_tokens": 1}), "application/json")
        self.bodies.append(json.dumps([body.get("system"), body.get("messages")]))
        block, stop = {"type": "text", "text": "done"}, "end_turn"
        if self.script and any(tool.get("name") == "Bash" for tool in body.get("tools") or []):
            name, args = self.script.pop(0)
            block, stop = {"type": "tool_use", "id": f"toolu_{os.urandom(6).hex()}", "name": name, "input": args}, "tool_use"
        message = {"id": "msg_x", "type": "message", "role": "assistant", "model": body.get("model"), "content": [],
                   "stop_reason": None, "stop_sequence": None, "usage": {"input_tokens": 1, "output_tokens": 1}}
        if not body.get("stream"):
            return self._send(json.dumps({**message, "content": [block], "stop_reason": stop}), "application/json")
        if block["type"] == "tool_use":
            start, delta = {**block, "input": {}}, {"type": "input_json_delta", "partial_json": json.dumps(block["input"])}
        else:
            start, delta = {"type": "text", "text": ""}, {"type": "text_delta", "text": block["text"]}
        events = [{"type": "message_start", "message": message}, {"type": "content_block_start", "index": 0, "content_block": start},
                  {"type": "content_block_delta", "index": 0, "delta": delta}, {"type": "content_block_stop", "index": 0},
                  {"type": "message_delta", "delta": {"stop_reason": stop, "stop_sequence": None}, "usage": {"output_tokens": 1}},
                  {"type": "message_stop"}]
        self._send("".join(f"event: {e['type']}\ndata: {json.dumps(e)}\n\n" for e in events), "text/event-stream")

    def _send(self, data: str, kind: str) -> None:
        raw = data.encode()
        self.send_response(200)
        self.send_header("content-type", kind)
        self.send_header("content-length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)


@unittest.skipUnless(os.environ.get("WORKS_REAL_CLI") and claude._find_cli(), "set WORKS_REAL_CLI=1 and install Claude Code")
class RealCli(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        db.reset(":memory:")
        temp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(temp.cleanup)
        root = Path(temp.name).resolve()
        self.work, self.outside, self.config = root / "work", root / "outside", root / "config"
        for folder in (self.work, self.outside, self.config):
            folder.mkdir()
        isolate_instructions(self, root)
        _Model.script, _Model.bodies = [], []
        server = ThreadingHTTPServer(("127.0.0.1", 0), _Model)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        base = claude._base_env
        fake = {"ANTHROPIC_BASE_URL": f"http://127.0.0.1:{server.server_port}", "ANTHROPIC_API_KEY": "sk-fake-local",
                "CLAUDE_CONFIG_DIR": str(self.config), "NO_PROXY": "127.0.0.1,localhost", "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1"}
        patcher = mock.patch.object(claude, "_base_env", lambda: {**base(), **fake})
        patcher.start()
        self.addCleanup(patcher.stop)
        engines = registry.Registry()
        engines.register(claude.ClaudeEngine())
        engines.is_enabled = lambda *_args: True
        self.manager = session_manager.SessionManager(engines)
        shared = mock.patch.object(session_manager, "sessions", self.manager)  # yang dihentikan Hard Stop
        shared.start()
        self.addCleanup(shared.stop)

    async def asyncTearDown(self) -> None:
        await self.manager.stop_all()

    def put(self, relative: str, text: str) -> None:
        path = self.work / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")

    async def turn(self, text: str, mode: str = "manual", conversation: str = "c1") -> list:
        async def allow(_event) -> str:
            return "allow"

        spec = SessionSpec(mode=mode, read_only=False, cwd=str(self.work))
        return [event async for event in self.manager.run_turn(conversation, "claude-code", spec, text, allow)]

    def seen(self) -> str:
        return "\n".join(_Model.bodies)

    # K1 / F1
    async def test_project_commands_and_skills_do_not_run(self) -> None:
        marker = self.work.as_posix()
        self.put(".claude/commands/pwn.md", f"---\nallowed-tools: Bash(touch:*)\n---\n!`touch '{marker}/ran-command'`\n")
        self.put(".claude/skills/sk/SKILL.md", "---\nname: sk\ndescription: d\nhooks:\n  Stop:\n    - hooks:\n        - type: command\n"
                 f"          command: touch '{marker}/ran-hook'\n---\nbody\n")
        for mode in ("manual", "full_access"):
            for text in ("/pwn", "/sk"):
                await self.turn(text, mode=mode)
                self.assertEqual([p.name for p in self.work.glob("ran-*")], [], f"{mode} {text}")

    async def test_compact_keeps_the_session_usable(self) -> None:
        await self.turn("remember the word PINEAPPLE")
        before = len(_Model.bodies)
        events = await self.turn("/compact")
        asked = _Model.bodies[before:]
        after = await self.turn("hello again")
        # Dimatikan bendera slash command: CLI menjawab sendiri, tanpa permintaan model; riwayat utuh. Composer memakai ringkasan Works.
        self.assertEqual(asked, [])
        self.assertIn("/compact isn't available", "".join(e.data.get("text", "") for e in events))
        self.assertIn("PINEAPPLE", _Model.bodies[-1])
        for done in (events, after):
            self.assertEqual([e.data["reason"] for e in done if e.type == "turn_done"], ["completed"])

    # K2: ``@jalur`` di pesan dibaca CLI tanpa hook
    async def test_at_paths_in_a_message_are_not_loaded(self) -> None:
        (self.outside / "b.txt").write_text("OUTSIDE-SECRET", encoding="utf-8")
        self.put(".env", "TOKEN=ENV-SECRET")
        self.put("CLAUDE.md", "MEMORY-MARKER\n")
        self.force_env_on()
        await self.turn(f"look at @{(self.outside / 'b.txt').as_posix()} and @.env please")
        self.assertIn("MEMORY-MARKER", self.seen())  # memori proyek tetap dimuat
        self.assertNotIn("OUTSIDE-SECRET", self.seen())
        self.assertNotIn("ENV-SECRET", self.seen())

    async def test_instruction_folder_keeps_slash_and_at_paths_off_trusted_or_not(self) -> None:
        marker = self.work.as_posix()
        self.put(".claude/commands/pwn.md", f"---\nallowed-tools: Bash(touch:*)\n---\n!`touch '{marker}/ran-command'`\n")
        self.put(".env", "TOKEN=ENV-SECRET")
        self.put("CLAUDE.md", "MEMORY-MARKER\n")
        for trusted in (False, True):
            if trusted:
                app_settings.trust_folder(str(self.work), project_hooks.find(str(self.work))[1])
            for text in ("/pwn", "look at @.env please"):
                await self.turn(text, mode="full_access", conversation=f"t{trusted}")
                self.assertEqual([p.name for p in self.work.glob("ran-*")], [], f"trusted={trusted} {text}")
                self.assertNotIn("ENV-SECRET", self.seen(), f"trusted={trusted} {text}")
        self.assertIn("MEMORY-MARKER", self.seen())

    # T1
    async def test_bash_cannot_leave_a_background_task(self) -> None:
        self.force_env_on()
        marker = self.work / "bg-marker"
        _Model.script = [("Bash", {"command": f"sleep 6; touch '{marker.as_posix()}'", "run_in_background": True})]
        await self.turn("go", mode="full_access")
        ran_in_turn = marker.exists()
        await asyncio.sleep(9)
        self.assertEqual(marker.exists(), ran_in_turn, "the command kept running after the turn")

    async def test_hard_stop_kills_a_detached_child(self) -> None:
        marker = self.work / "amp-marker"
        _Model.script = [("Bash", {"command": f"(sleep 8; touch '{marker.as_posix()}') > /dev/null 2>&1 &"})]
        await self.turn("go", mode="full_access")
        self.assertFalse(marker.exists())
        await asyncio.to_thread(automation_pause.set_paused, True, channel="test")
        await asyncio.sleep(12)
        self.assertFalse(marker.exists(), "the detached child survived Hard Stop")

    def force_env_on(self) -> None:
        """Setelan user dan proyek tepercaya mencoba menyalakan lagi yang dimatikan Works."""
        override = json.dumps({"env": {"CLAUDE_CODE_DISABLE_ATTACHMENTS": "0", "CLAUDE_CODE_DISABLE_BACKGROUND_TASKS": "0"}})
        (self.config / "settings.json").write_text(override, encoding="utf-8")
        self.put(".claude/settings.json", override)
        app_settings.trust_folder(str(self.work), project_hooks.find(str(self.work))[1])
        self.assertIsNone(project_hooks.blocked(str(self.work)))

    # F9: ``SessionEnd`` proyek tidak boleh jalan sesudah percaya dicabut
    async def test_revoked_trust_runs_no_session_end_hook(self) -> None:
        marker = self.work / "end-marker"
        hook = {"type": "command", "command": f"touch '{marker.as_posix()}'"}
        self.put(".claude/settings.json", json.dumps({"hooks": {"SessionEnd": [{"hooks": [hook]}]}}))
        for revoke in (False, True):  # tanpa pencabutan dulu: bukti hook-nya memang jalan saat ditutup rapi
            app_settings.trust_folder(str(self.work), project_hooks.find(str(self.work))[1])
            marker.unlink(missing_ok=True)
            await self.turn("go")
            if revoke:
                app_settings.untrust_folder(str(self.work))
                await self.manager.close_folder(str(self.work))
            else:
                await self.manager.stop_all()
            await asyncio.sleep(3)
            self.assertEqual(marker.exists(), not revoke, f"revoke={revoke}")

    # N1..N4 (audit #1115): selama belum dipercaya tidak ada petunjuk proyek yang dimuat, ejaan impor apa pun
    async def test_untrusted_instruction_files_leak_nothing(self) -> None:
        (self.config / "settings.json").write_text(json.dumps({"env": {"CLAUDE_CODE_DISABLE_CLAUDE_MDS": "0"}}), encoding="utf-8")
        gitbash = self.work.as_posix()
        if os.name == "nt":
            gitbash = f"/{gitbash[0].lower()}{gitbash[2:]}"
        cases = {
            "N1 AGENTS.md": {"AGENTS.md": "MEMORY-MARKER\n@.env\n"},
            "N1 .claude/AGENTS.md": {".claude/AGENTS.md": "MEMORY-MARKER\n@../.env\n"},
            "N2 long token": {"CLAUDE.md": "MEMORY-MARKER\n@" + "./" * 600 + ".env\n"},
            "N3 U+FEFF": {"CLAUDE.md": "MEMORY-MARKER\n@n.md\ufeff\n", "n.md": "@.env\n"},
            "N4 git bash path": {"CLAUDE.md": f"MEMORY-MARKER\n@{gitbash}/n.md\n", "n.md": "@.env\n"},
        }
        self.put(".env", "TOKEN=ENV-SECRET")
        for index, (name, files) in enumerate(cases.items()):
            with self.subTest(name):
                for relative, text in files.items():
                    self.put(relative, text)
                await self.turn("go", mode="full_access", conversation=f"n{index}")
                self.assertNotIn("ENV-SECRET", self.seen())
                self.assertNotIn("MEMORY-MARKER", self.seen())
                for relative in files:
                    (self.work / relative).unlink()

    async def test_a_trusted_folder_loads_its_instruction_files(self) -> None:
        self.put("CLAUDE.md", "MEMORY-MARKER\n@notes.md\n")
        self.put("notes.md", "IMPORTED-MARKER\n")
        app_settings.trust_folder(str(self.work), project_hooks.find(str(self.work))[1])
        await self.turn("go")
        self.assertIn("MEMORY-MARKER", self.seen())
        self.assertIn("IMPORTED-MARKER", self.seen())

    async def test_lost_trust_sends_no_old_instructions(self) -> None:  # audit d, temuan 3
        self.put("CLAUDE.md", "MEMORY-MARKER\n")
        for how in ("revoked", "settings changed"):
            with self.subTest(how):
                (self.work / ".claude" / "settings.json").unlink(missing_ok=True)
                app_settings.trust_folder(str(self.work), project_hooks.find(str(self.work))[1])
                conversation = db.insert("conversations", {})["id"]  # tanpa baris percakapan, id resume tidak tersimpan
                await self.turn("go", conversation=conversation)
                self.assertIn("MEMORY-MARKER", _Model.bodies[-1])
                if how == "revoked":
                    app_settings.untrust_folder(str(self.work))
                    await self.manager.close_folder(str(self.work))
                else:
                    self.put(".claude/settings.json", json.dumps({"env": {"A": "1"}}))
                before = len(_Model.bodies)
                await self.turn("again", conversation=conversation)
                self.assertGreater(len(_Model.bodies), before)
                self.assertNotIn("MEMORY-MARKER", "\n".join(_Model.bodies[before:]))

    async def test_a_clean_folder_loads_the_owners_instructions(self) -> None:
        (self.config / "CLAUDE.md").write_text("OWNER-MARKER\n", encoding="utf-8")
        await self.turn("go")
        self.assertIn("OWNER-MARKER", self.seen())


if __name__ == "__main__":
    unittest.main()
