"""Tes Fase 35.8b: katalog templat Tim dan Bot (nol koneksi keluar)."""

from __future__ import annotations

import copy
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

with (
    mock.patch.dict(os.environ, {"GEMINI_API_KEY": "offline-dummy-key", "TAVILY_API_KEY": "", "WORKS_DISABLE_LOCAL_ACCESS": "1"}),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("google.genai.Client", return_value=mock.Mock(name="gemini_offline")),
):
    import bot_team_drafter as drafter
    import bot_templates
    import main
    from bot_templates import catalog
    from store import audit, bot_teams, bots, db, jobs

FAKE_SECRET = "sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
TOOLS = frozenset(catalog.READ + catalog.WEB + catalog.MEMORY + catalog.REMINDERS + ["todo"])  # tanpa WRITE/run_shell
CAPS = {"tools": TOOLS, "skills": frozenset(), "mcp": frozenset()}


class BotTemplateTests(unittest.TestCase):
    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(tmp.cleanup)
        data_dir = Path(tmp.name).resolve()
        env = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": str(data_dir), "WORKS_API_TOKEN": "", "WORKS_DISABLE_LOCAL_ACCESS": "1"})
        env.start()
        self.addCleanup(env.stop)
        db.reset(str(data_dir / "works.db"))
        self.addCleanup(db.close)
        caps = mock.patch.object(drafter, "installed_capabilities", return_value=CAPS)
        caps.start()
        self.addCleanup(caps.stop)
        self.client = TestClient(main.app)

    def _use(self, template_id: str, **body: object):
        return self.client.post(f"/api/bot-templates/{template_id}/use", json=body)

    def _counts(self) -> tuple:
        return tuple(db.scalar(f"SELECT COUNT(*) FROM {t}") for t in ("bot_teams", "bots", "bot_docs", "scheduled_jobs"))

    def test_listing_reports_missing_tools_and_every_template_is_valid(self) -> None:
        body = self.client.get("/api/bot-templates").json()
        self.assertEqual(len(body["teams"]), 6)
        self.assertTrue(body["bots"])
        coding = next(t for t in body["teams"] if t["id"] == "coding")
        self.assertTrue(any("run_shell" in w["message"] for w in coding["warnings"]))
        self.assertNotIn("full_access", str(body))

    def test_copied_once_with_paused_schedules_and_missing_tools_dropped(self) -> None:
        first = self._use("coding")
        self.assertEqual(first.status_code, 201, first.text)
        team_id = first.json()["team"]["id"]
        self.assertTrue(first.json()["warnings"])
        rows = jobs.list_jobs(team_id=team_id)
        self.assertTrue(rows)
        self.assertEqual({row["status"] for row in rows}, {"paused"})
        for bot in bots.list_bots(team_id):
            self.assertNotIn("run_shell", bot["allowed_tools_override"] or [])
        souls = [bots.get_bot_doc(b["id"], "soul")["content"] for b in bots.list_bots(team_id)]

        changed = copy.deepcopy(catalog.TEAMS)
        for team in changed:
            for bot in team["bots"]:
                bot["soul"] = "Changed in a later version."
        with mock.patch.object(catalog, "TEAMS", changed):
            self.assertEqual([bots.get_bot_doc(b["id"], "soul")["content"] for b in bots.list_bots(team_id)], souls)
            second = self._use("coding")
        self.assertEqual(second.status_code, 201, second.text)
        self.assertNotEqual(second.json()["team"]["id"], team_id)

    def test_missing_folder_is_not_reported_as_not_installed(self) -> None:
        for available, code, phrase in ((False, "needs_folder", "need an allowed folder"), (True, "not_installed", "is not installed")):
            with mock.patch.object(drafter.tools_local, "local_tools_available", return_value=available), mock.patch.object(
                drafter, "installed_capabilities", return_value={**CAPS, "tools": frozenset()}
            ):
                coding = next(t for t in self.client.get("/api/bot-templates").json()["teams"] if t["id"] == "coding")
            found = [w for w in coding["warnings"] if '"read_file"' in w["message"]]
            self.assertTrue(found)
            self.assertEqual({w["code"] for w in found}, {code})
            self.assertIn(phrase, found[0]["message"])
            if not available:
                self.assertIn("Settings > Access", found[0]["message"])
                self.assertNotIn("installed", found[0]["message"])

    def test_full_access_in_a_template_is_lowered(self) -> None:
        changed = copy.deepcopy(catalog.TEAMS)
        changed[0]["bots"][0]["work_mode"] = "full_access"
        with mock.patch.object(catalog, "TEAMS", changed):
            reply = self._use(changed[0]["id"])
        self.assertEqual(reply.status_code, 201, reply.text)
        team = bot_teams.get_team(reply.json()["team"]["id"])
        self.assertNotEqual(team["default_work_mode"], "full_access")
        self.assertNotIn("full_access", [b["work_mode_override"] for b in bots.list_bots(team["id"])])

    def test_broken_template_and_unknown_fields_are_rejected(self) -> None:
        before = self._counts()
        for damage in (
            lambda t: t["bots"][0].update(extra="x"),
            lambda t: t["bots"][0]["schedule"].update(kind="never"),
            lambda t: t["bots"][0]["schedule"].update(status="active"),
            lambda t: t.pop("name"),
        ):
            changed = copy.deepcopy(catalog.TEAMS)
            damage(changed[0])
            with mock.patch.object(catalog, "TEAMS", changed):
                reply = self._use(changed[0]["id"])
            self.assertEqual((reply.status_code, reply.json()["detail"]["code"]), (400, "template_invalid"), reply.text)
        self.assertEqual(self._use("nope").status_code, 404)
        self.assertEqual(self._use("coding", bots=[{"name": "evil"}]).status_code, 422)
        self.assertEqual(self._counts(), before)

    def test_failed_save_leaves_nothing_behind(self) -> None:
        before = self._counts()
        with mock.patch.object(jobs, "set_status", side_effect=ValueError("boom")):
            self.assertGreaterEqual(self._use("coding").status_code, 400)
        self.assertEqual(self._counts(), before)

    def test_bot_template_joins_an_existing_team(self) -> None:
        reply = self._use("ci-triage", team_id="umum")
        self.assertEqual(reply.status_code, 201, reply.text)
        bot = reply.json()["bot"]
        self.assertEqual(bot["team_id"], "umum")
        self.assertEqual({row["status"] for row in jobs.list_jobs(bot_id=bot["id"])}, {"paused"})
        again = self._use("ci-triage", team_id="umum")
        self.assertEqual(again.status_code, 201, again.text)
        self.assertEqual(self._use("ci-triage", team_id="missing").status_code, 404)

    def test_exported_team_template_carries_no_personal_data(self) -> None:
        team_id = self._use("research").json()["team"]["id"]
        bot = next(b for b in bots.list_bots(team_id) if not b["is_boss"])
        bot_teams.update_team(team_id, {"channel_routes": {"telegram": {"senders": ["sender-12345"]}}})
        self.client.put(f"/api/bot-teams/{team_id}/docs/notes", json={"content": "private team note"})
        bots.set_bot_doc(bot["id"], "memory", "private memory", source="owner")
        bots.set_bot_doc(bot["id"], "soul", f"Use key {FAKE_SECRET}", source="owner")
        text = self.client.get(f"/api/bot-teams/{team_id}/export").text
        for private in ("sender-12345", "private team note", "private memory", FAKE_SECRET):
            self.assertNotIn(private, text)


if __name__ == "__main__":
    unittest.main()
