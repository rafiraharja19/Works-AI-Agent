"""Tes Fase 35.6d: draf Tim Bot dari deskripsi (model tiruan, nol koneksi keluar)."""

from __future__ import annotations

import json
import os
import subprocess
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

with (
    mock.patch.dict(os.environ, {"GEMINI_API_KEY": "offline-dummy-key", "TAVILY_API_KEY": "", "WORKS_DISABLE_LOCAL_ACCESS": "1"}),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("google.genai.Client", return_value=mock.Mock(name="gemini_offline")),
):
    import bot_policy
    import bot_team_drafter as drafter
    import budget_guard
    import main
    import remote_access
    from store import audit, bot_teams, bots, db

FAKE_SECRET = "sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
CAPS = {"tools": frozenset({"web_search", "todo"}), "skills": frozenset({"video-script"}), "mcp": frozenset()}


class TeamDraftTests(unittest.TestCase):
    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.data_dir = self.root / "works_data"
        self.videos = self.root / "videos"
        self.other = self.root / "other"
        for folder in (self.data_dir, self.videos, self.other):
            folder.mkdir()
        env = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": str(self.data_dir), "WORKS_API_TOKEN": "", "WORKS_DISABLE_LOCAL_ACCESS": "1"})
        env.start()
        self.addCleanup(env.stop)
        db.reset(str(self.data_dir / "works.db"))
        self.addCleanup(db.close)
        audit.add_folder(str(self.videos), "readwrite")
        caps = mock.patch.object(drafter, "installed_capabilities", return_value=CAPS)
        caps.start()
        self.addCleanup(caps.stop)
        self.client = TestClient(main.app)

    def _bot(self, **over: object) -> dict:
        return {"name": "Writer", "role_tag": "writer", "soul": "Write scripts.", "work_mode": "auto", "tools": ["web_search"], "folders": [str(self.videos)], **over}

    def _draft(self, *members: dict, **team: object) -> dict:
        return {"team": {"name": "Science Videos", **team}, "bots": list(members) or [self._bot()]}

    def _ask(self, reply: object, description: str = "Make science videos."):
        text = reply if isinstance(reply, str) else json.dumps(reply)
        with mock.patch.object(drafter, "_call_model", return_value=text):
            return self.client.post("/api/bot-teams/draft", json={"description": description})

    def _counts(self) -> tuple:
        return tuple(db.scalar(f"SELECT COUNT(*) FROM {table}") for table in ("bot_teams", "bots", "bot_docs", "audit_log"))

    def _save(self, draft: dict):
        return self.client.post("/api/bot-teams/from-draft", json={"draft": draft})

    def test_draft_cleans_untrusted_output_and_writes_nothing(self) -> None:
        before = self._counts()
        res = self._ask(
            "```json\n"
            + json.dumps(self._draft(self._bot(tools=["web_search", "premiere_mcp"], mcp=["ghost"], skills=["nope"], work_mode="Full access", engine="codex")))
            + "\n```"
        )
        self.assertEqual(res.status_code, 200, res.text)
        bot = res.json()["draft"]["bots"][0]
        self.assertEqual((bot["tools"], bot["mcp"], bot["skills"], bot["work_mode"], bot["engine"]), (["web_search"], [], [], "auto", "works"))
        self.assertNotIn("full_access", res.text)
        codes = [w["code"] for w in res.json()["warnings"]]
        self.assertEqual(codes.count("not_installed"), 3)
        self.assertIn("mode_lowered", codes)
        self.assertIn("engine_unavailable", codes)
        self.assertEqual(self._counts(), before)

    def test_protected_missing_and_traversal_folders_are_rejected(self) -> None:
        link = self.videos / "link"
        if os.name == "nt":
            subprocess.run(["cmd", "/c", "mklink", "/J", str(link), str(self.data_dir)], check=True, capture_output=True)
        else:
            os.symlink(self.data_dir, link)
        plain_file = self.videos / "notes.txt"
        plain_file.write_text("x", encoding="utf-8")
        bad = [str(plain_file), str(self.data_dir), str(link), str(self.videos / "missing"), f"{self.videos}{os.sep}..{os.sep}other", "\\\\server\\share", "relative/dir"]
        res = self._ask(self._draft(self._bot(folders=bad)))
        self.assertEqual(res.status_code, 200, res.text)
        self.assertEqual(res.json()["draft"]["bots"][0]["folders"], [])
        self.assertEqual([w["code"] for w in res.json()["warnings"]].count("folder_rejected"), len(bad))
        for folder in bad:
            with self.subTest(folder=folder):
                self.assertEqual(self._save(self._draft(self._bot(folders=[folder]))).status_code, 400)
        self.assertIsNone(drafter.check_folder("//server/share"))

    def test_folder_outside_allowed_list_is_kept_with_a_note_and_can_be_saved(self) -> None:
        res = self._ask(self._draft(self._bot(folders=[str(self.other)])))
        self.assertEqual([w["code"] for w in res.json()["warnings"]], ["folder_not_allowed_yet"])
        self.assertEqual(self._save(res.json()["draft"]).status_code, 201)

    def test_unreadable_or_oversized_output_is_a_friendly_error(self) -> None:
        for reply in ("not json", "[1]", self._draft(*[self._bot(name=f"B{i}") for i in range(9)]),
                      self._draft(self._bot(soul="x" * 9000)), self._draft(self._bot(is_boss=True)), "[" * 50_000, "x" * 200_000):
            with self.subTest(reply=str(reply)[:30]):
                res = self._ask(reply)
                self.assertEqual(res.status_code, 502, res.text)
                self.assertEqual(res.json()["detail"]["code"], "draft_unreadable")

    def test_model_failure_timeout_secret_and_budget(self) -> None:
        with mock.patch.object(drafter, "_call_model", side_effect=RuntimeError("private goal text")), self.assertLogs("bot_team_drafter", "WARNING") as logs:
            res = self.client.post("/api/bot-teams/draft", json={"description": "private goal text"})
        self.assertEqual(res.status_code, 503)
        self.assertNotIn("private goal", "\n".join(logs.output) + res.text)
        with mock.patch.object(drafter, "TIMEOUT_SECONDS", 0.05), mock.patch.object(drafter, "_call_model", side_effect=lambda *_: time.sleep(0.4) or "{}"):
            res = self.client.post("/api/bot-teams/draft", json={"description": "slow"})
        self.assertEqual(res.status_code, 504, res.text)
        with mock.patch.object(drafter, "_call_model") as call:
            for description in (f"use {FAKE_SECRET}", "y" * 2001, "   "):
                self.assertEqual(self.client.post("/api/bot-teams/draft", json={"description": description}).status_code, 400)
            with mock.patch.object(budget_guard, "exceeded", return_value=True):
                self.assertEqual(self.client.post("/api/bot-teams/draft", json={"description": "ok"}).status_code, 409)
        call.assert_not_called()

    def test_save_creates_team_boss_and_bots_within_team_limits(self) -> None:
        draft = self._draft(self._bot(avatar_ref="bot-avatar-04-bunny"), self._bot(name="Writer", work_mode="manual", tools=["todo"], folders=[]))
        res = self._save(draft)
        self.assertEqual(res.status_code, 201, res.text)
        team = bot_teams.get_team(res.json()["team"]["id"])
        self.assertEqual((team["default_work_mode"], team["allowed_tools"]), ("auto", ["todo", "web_search"]))
        members = bots.list_bots(team_id=team["id"])
        self.assertEqual(sorted(b["slug"] for b in members), ["boss", "writer", "writer-2"])
        self.assertEqual(sum(1 for b in members if b["is_boss"]), 1)
        writer = next(b for b in members if b["slug"] == "writer")
        policy = bot_policy.resolve(team["id"], writer["id"], channel="desktop", global_tools=CAPS["tools"], global_skills=CAPS["skills"], global_mcp=CAPS["mcp"])
        self.assertEqual((sorted(policy.allowed_tools), policy.work_mode, len(policy.folder_grants)), (["web_search"], "auto", 1))

    def test_save_accepts_old_and_new_avatar_ids(self) -> None:
        draft = self._draft(self._bot(avatar_ref="bot-avatar-25-panda"), self._bot(name="Writer", avatar_ref="bot-avatar-34-toadstool"))
        res = self._save(draft)
        self.assertEqual(res.status_code, 201, res.text)
        refs = {b["avatar_ref"] for b in bots.list_bots(team_id=res.json()["team"]["id"])}
        self.assertLessEqual({"bot-avatar-25-panda", "bot-avatar-34-toadstool"}, refs)

    def test_tampered_draft_is_rejected_at_save(self) -> None:
        before = self._counts()
        for bad in (
            self._bot(work_mode="full_access"),
            self._bot(tools=["run_shell"]),
            self._bot(is_boss=True),
            self._bot(avatar_ref="../../x"),
            self._bot(soul=f"key {FAKE_SECRET}"),
        ):
            res = self._save(self._draft(bad))
            self.assertEqual(res.status_code, 400, res.text)
        for draft in (self._draft(*[self._bot(name=f"B{i}") for i in range(9)]), self._draft(sidebar_order=1)):
            self.assertEqual(self._save(draft).status_code, 400)
        self.assertEqual(self._counts(), before)

    def test_save_is_atomic_and_a_second_save_adds_nothing(self) -> None:
        draft = self._draft(self._bot(), self._bot(name="Editor"))
        before = self._counts()
        real = bots.create_bot

        def fail_on_second(team_id: str, slug: str, name: str, **kwargs: object):
            if name == "Editor":
                raise ValueError("invalid_name")
            return real(team_id, slug, name, **kwargs)

        with mock.patch.object(bots, "create_bot", side_effect=fail_on_second):
            self.assertEqual(self._save(draft).status_code, 400)
        self.assertEqual(self._counts()[:3], before[:3])
        self.assertEqual(self._save(draft).status_code, 201)
        after = self._counts()
        self.assertEqual(self._save(draft).status_code, 409)
        self.assertEqual(self._counts()[:3], after[:3])

    def test_routes_are_local_only(self) -> None:
        for path in ("/api/bot-teams/draft", "/api/bot-teams/from-draft"):
            self.assertFalse(remote_access.is_allowed("POST", path), path)


if __name__ == "__main__":
    unittest.main()
