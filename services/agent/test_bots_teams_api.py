"""Tes komprehensif Fase 35.3: API CRUD Tim & Bot, override/reset, duplikat/pindah, ekspor/impor `.md`, dan impor `~/.orca/bots`."""

from __future__ import annotations

import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

_OFFLINE_ENV = {
    "GEMINI_API_KEY": "offline-dummy-key",
    "TAVILY_API_KEY": "",
    "WORKS_DISABLE_LOCAL_ACCESS": "1",
}

with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("google.genai.Client", return_value=mock.Mock(name="gemini_offline")),
):
    import main
    import permissions
    import remote_access
    from channels import CHANNEL_WEB_REMOTE, Principal
    from routers import bot_teams as bot_teams_router
    from store import audit, bot_teams, bots, db

FAKE_SECRET = "sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"


class BotsTeamsApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.data_dir = self.root / "works_data"
        self.data_dir.mkdir(parents=True, exist_ok=True)
        patcher = mock.patch.dict(
            os.environ,
            {"WORKS_DATA_DIR": str(self.data_dir), "WORKS_API_TOKEN": "", "WORKS_DISABLE_LOCAL_ACCESS": "1"},
        )
        patcher.start()
        self.addCleanup(patcher.stop)
        db.reset(str(self.data_dir / "works.db"))
        self.addCleanup(db.close)

        self.global_dir = self.root / "allowed_global"
        self.team_dir = self.global_dir / "team_video"
        self.bot_dir = self.team_dir / "bot_sub"
        self.outside_dir = self.root / "outside_dir"
        for folder in (self.global_dir, self.team_dir, self.bot_dir, self.outside_dir):
            folder.mkdir(parents=True, exist_ok=True)
        audit.add_folder(str(self.global_dir), "readwrite")

        self.client = TestClient(main.app)

    def _create_video_team(self, **overrides: object) -> dict:
        payload: dict = {
            "slug": "video",
            "name": "Video Creation",
            "description": "Team for video production.",
            "pinned": True,
            "sidebar_order": 5,
            "default_engine": "works",
            "default_model": "model-team",
            "default_style": "short",
            "default_work_mode": "auto",
            "allowed_folders": [str(self.team_dir)],
            "allowed_tools": ["read_file", "list_dir", "web_search"],
            "allowed_skills": ["video-script"],
            "allowed_mcp": ["github"],
            "max_usd_per_month": 30.0,
        }
        payload.update(overrides)
        res = self.client.post("/api/bot-teams", json=payload)
        self.assertEqual(res.status_code, 201, res.text)
        return res.json()

    def _as_remote(self):
        return mock.patch.object(
            bot_teams_router,
            "principal_for",
            return_value=Principal(CHANNEL_WEB_REMOTE, "dev-remote-1"),
        )

    # --- Settings (35.7) -------------------------------------------------------------------------------------------

    def test_policy_options_and_ignored_team_entries(self) -> None:
        options = self.client.get("/api/bot-policy-options")
        self.assertEqual(options.status_code, 200, options.text)
        self.assertIn("web_search", options.json()["tools"])
        self.assertIn(audit.normalize(str(self.global_dir)), options.json()["folders"])

        team = self._create_video_team(
            allowed_tools=["web_search", "not_a_tool"],
            allowed_folders=[str(self.team_dir), str(self.outside_dir)],
        )["team"]
        ignored = self.client.get(f"/api/bot-teams/{team['id']}").json()["ignored"]
        self.assertEqual(ignored["allowed_tools"], ["not_a_tool"])
        self.assertEqual(ignored["allowed_folders"], [str(self.outside_dir)])

    # --- remote allowlist ------------------------------------------------------------------------------------------

    def test_bot_and_team_routes_are_not_in_remote_allowlist(self) -> None:
        checks = [
            ("GET", "/api/bot-teams"),
            ("GET", "/api/bot-policy-options"),
            ("POST", "/api/bot-teams"),
            ("POST", "/api/bot-teams/import-markdown"),
            ("GET", "/api/bot-teams/umum"),
            ("PATCH", "/api/bot-teams/umum"),
            ("DELETE", "/api/bot-teams/umum"),
            ("GET", "/api/bot-teams/umum/docs/notes"),
            ("PUT", "/api/bot-teams/umum/docs/notes"),
            ("GET", "/api/bot-teams/umum/export"),
            ("POST", "/api/bot-teams/umum/import-orca"),
            ("GET", "/api/bots"),
            ("POST", "/api/bots"),
            ("GET", "/api/bots/boss-umum"),
            ("PATCH", "/api/bots/boss-umum"),
            ("DELETE", "/api/bots/boss-umum"),
            ("POST", "/api/bots/boss-umum/duplicate"),
            ("POST", "/api/bots/boss-umum/move"),
            ("GET", "/api/bots/boss-umum/docs/soul"),
            ("PUT", "/api/bots/boss-umum/docs/soul"),
            ("POST", "/api/bots/boss-umum/docs/soul/restore"),
            ("GET", "/api/bots/boss-umum/history"),
        ]
        for method, path in checks:
            with self.subTest(method=method, path=path):
                self.assertFalse(remote_access.is_allowed(method, path))

    # --- CRUD Tim Bot ----------------------------------------------------------------------------------------------

    def test_team_crud_ordering_notes_and_umum_protection(self) -> None:
        # Daftar awal hanya memuat umum
        listed = self.client.get("/api/bot-teams")
        self.assertEqual(listed.status_code, 200)
        teams = listed.json()["teams"]
        self.assertEqual([t["id"] for t in teams], ["umum"])
        self.assertEqual(teams[0]["boss_id"], "boss-umum")
        self.assertEqual(teams[0]["bot_count"], 1)
        self.assertEqual(teams[0]["non_boss_count"], 0)

        # Buat dua tim untuk uji urutan pinned & sidebar_order
        created = self._create_video_team(slug="video", name="Video", pinned=True, sidebar_order=2)
        team_id = created["team"]["id"]
        self.assertIsNotNone(created["boss"])
        self.assertTrue(created["boss"]["is_boss"])
        self._create_video_team(slug="coding", name="Coding", pinned=False, sidebar_order=1)

        # Duplikat slug -> 409; slug tak sah -> 400
        dup = self.client.post("/api/bot-teams", json={"slug": "video", "name": "Dup"})
        self.assertEqual(dup.status_code, 409)
        self.assertEqual(dup.json()["detail"]["code"], "team_slug_exists")
        bad = self.client.post("/api/bot-teams", json={"slug": "BAD SLUG!", "name": "Bad"})
        self.assertEqual(bad.status_code, 400)

        # Urutan: pinned DESC, sidebar_order ASC -> umum(0), video(2), coding(unpinned)
        ordered = self.client.get("/api/bot-teams").json()["teams"]
        self.assertEqual([t["slug"] for t in ordered], ["umum", "video", "coding"])

        # Detail & 404
        detail = self.client.get(f"/api/bot-teams/{team_id}")
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.json()["docs"]["notes"]["content"], "")
        self.assertEqual(self.client.get("/api/bot-teams/nonexistent").status_code, 404)

        # PATCH profil, budget, muted, quiet_hours, reset max_usd_per_month ke null
        patched = self.client.patch(
            f"/api/bot-teams/{team_id}",
            json={"name": "Video Studio", "muted": True, "quiet_hours": {"start": "22:00", "end": "07:00"}, "max_usd_per_month": None},
        )
        self.assertEqual(patched.status_code, 200, patched.text)
        t_data = patched.json()["team"]
        self.assertEqual(t_data["name"], "Video Studio")
        self.assertTrue(t_data["muted"])
        self.assertEqual(t_data["quiet_hours"], {"start": "22:00", "end": "07:00"})
        self.assertIsNone(t_data["max_usd_per_month"])

        # is_default tidak boleh diubah (422 karena extra="forbid")
        self.assertEqual(self.client.patch(f"/api/bot-teams/{team_id}", json={"is_default": True}).status_code, 422)

        # Proteksi tim umum
        res_del_umum = self.client.delete("/api/bot-teams/umum")
        self.assertEqual(res_del_umum.status_code, 409)
        self.assertEqual(res_del_umum.json()["detail"]["code"], "default_team_protected")
        res_arch_umum = self.client.patch("/api/bot-teams/umum", json={"archived": True})
        self.assertEqual(res_arch_umum.status_code, 409)
        self.assertEqual(res_arch_umum.json()["detail"]["code"], "default_team_protected")
        res_slug_umum = self.client.patch("/api/bot-teams/umum", json={"slug": "general-new"})
        self.assertEqual(res_slug_umum.status_code, 409)

        # Dokumen catatan tim + audit tanpa isi rahasia
        secret_note = "INTERNAL_TEAM_NOTE_VALUE_999"
        put_doc = self.client.put(f"/api/bot-teams/{team_id}/docs/notes", json={"content": secret_note})
        self.assertEqual(put_doc.status_code, 200)
        self.assertEqual(put_doc.json()["doc"]["version"], 2)
        got_doc = self.client.get(f"/api/bot-teams/{team_id}/docs/notes")
        self.assertEqual(got_doc.status_code, 200)
        self.assertEqual(got_doc.json()["doc"]["content"], secret_note)
        self.assertEqual(self.client.get(f"/api/bot-teams/{team_id}/docs/soul").status_code, 400)
        self.assertEqual(self.client.put(f"/api/bot-teams/{team_id}/docs/soul", json={"content": "x"}).status_code, 400)

        audit_rows = db.rows("SELECT tool, detail FROM audit_log WHERE tool LIKE 'bot_team:%'")
        self.assertTrue(audit_rows)
        for row in audit_rows:
            self.assertNotIn(secret_note, row["detail"] or "")

    def test_delete_team_blocks_active_bots_and_preserves_chat_history(self) -> None:
        team_id = self._create_video_team()["team"]["id"]
        bot_res = self.client.post("/api/bots", json={"team_id": team_id, "slug": "narrator", "name": "Narrator"})
        self.assertEqual(bot_res.status_code, 201)
        bot_id = bot_res.json()["bot"]["id"]

        # Sisipkan riwayat percakapan terkait tim ini
        db.execute(
            "INSERT INTO conversations (id, title, team_id, bot_id) VALUES ('conv-keep', 'Keep me', ?, ?)",
            (team_id, bot_id),
        )

        # Masih ada bot non-Boss aktif -> 409
        blocked = self.client.delete(f"/api/bot-teams/{team_id}")
        self.assertEqual(blocked.status_code, 409)
        self.assertEqual(blocked.json()["detail"]["code"], "team_has_active_bots")

        # Arsipkan bot non-Boss, lalu arsipkan tim
        self.assertEqual(self.client.delete(f"/api/bots/{bot_id}").status_code, 200)
        archived = self.client.delete(f"/api/bot-teams/{team_id}")
        self.assertEqual(archived.status_code, 200)
        self.assertTrue(archived.json()["archived"])

        # Tidak muncul di daftar default, muncul bila include_archived=true
        self.assertNotIn(team_id, [t["id"] for t in self.client.get("/api/bot-teams").json()["teams"]])
        self.assertIn(team_id, [t["id"] for t in self.client.get("/api/bot-teams?include_archived=true").json()["teams"]])

        # Hard delete tim juga mempertahankan riwayat chat
        hard = self.client.delete(f"/api/bot-teams/{team_id}?hard=true")
        self.assertEqual(hard.status_code, 200)
        self.assertTrue(hard.json()["deleted"])
        conv = db.row("SELECT id, team_id, bot_id FROM conversations WHERE id = 'conv-keep'")
        self.assertEqual(conv, {"id": "conv-keep", "team_id": team_id, "bot_id": bot_id})

    # --- CRUD Bot, override/reset, monotonic narrowing, Boss protection, duplicate/move -----------------------------

    def test_bot_crud_override_reset_and_monotonic_narrowing(self) -> None:
        team_id = self._create_video_team()["team"]["id"]

        # Tolak field is_boss & inherit_global dari API
        self.assertEqual(
            self.client.post("/api/bots", json={"team_id": team_id, "slug": "x", "name": "X", "is_boss": True}).status_code,
            422,
        )
        self.assertEqual(
            self.client.post("/api/bots", json={"team_id": team_id, "slug": "x", "name": "X", "inherit_global": True}).status_code,
            422,
        )

        # Tolak widening saat create
        widening_cases = [
            {"work_mode_override": "full_access"},
            {"max_usd_per_month_override": 99.0},
            {"allowed_tools_override": ["run_shell"]},
            {"allowed_skills_override": ["unknown-skill"]},
            {"allowed_mcp_override": ["slack"]},
            {"allowed_folders_override": [str(self.outside_dir)]},
            {"allowed_folders_override": [str(self.team_dir) + "/../outside_dir"]},
        ]
        for extra in widening_cases:
            with self.subTest(extra=extra):
                res = self.client.post("/api/bots", json={"team_id": team_id, "slug": "bad", "name": "Bad", **extra})
                self.assertEqual(res.status_code, 400, res.text)
                self.assertEqual(res.json()["detail"]["code"], "policy_widening_forbidden")

        # Create valid dengan override sempit
        res = self.client.post(
            "/api/bots",
            json={
                "team_id": team_id,
                "slug": "editor",
                "name": "Editor",
                "work_mode_override": "manual",
                "allowed_tools_override": ["read_file"],
                "allowed_folders_override": [str(self.bot_dir)],
                "max_usd_per_month_override": 10.0,
                "soul": "Edit videos cleanly.",
                "memory": "Private memory.",
            },
        )
        self.assertEqual(res.status_code, 201, res.text)
        bot_id = res.json()["bot"]["id"]
        policy = res.json()["policy"]
        self.assertEqual(policy["fields"]["work_mode"]["source"], "overridden")
        self.assertEqual(policy["fields"]["work_mode"]["value"], "manual")
        self.assertEqual(policy["fields"]["allowed_tools"]["source"], "overridden")
        self.assertEqual(policy["fields"]["allowed_tools"]["value"], ["read_file"])
        self.assertEqual(policy["fields"]["allowed_skills"]["source"], "inherited")

        # GET detail + filter list
        got = self.client.get(f"/api/bots/{bot_id}")
        self.assertEqual(got.status_code, 200)
        self.assertEqual(got.json()["docs"]["soul"]["content"], "Edit videos cleanly.")
        self.assertEqual(got.json()["docs"]["memory"]["content"], "Private memory.")
        self.assertEqual(self.client.get("/api/bots/missing-id").status_code, 404)

        listed = self.client.get(f"/api/bots?team_id={team_id}")
        self.assertEqual(listed.status_code, 200)
        self.assertEqual(len(listed.json()["bots"]), 2)  # Boss + Editor

        # PATCH reset field ke null -> kembali inherited
        reset = self.client.patch(
            f"/api/bots/{bot_id}",
            json={"work_mode_override": None, "allowed_tools_override": None, "max_usd_per_month_override": None},
        )
        self.assertEqual(reset.status_code, 200, reset.text)
        r_fields = reset.json()["policy"]["fields"]
        self.assertEqual(r_fields["work_mode"]["source"], "inherited")
        self.assertEqual(r_fields["work_mode"]["value"], "auto")
        self.assertEqual(r_fields["allowed_tools"]["source"], "inherited")
        self.assertEqual(sorted(r_fields["allowed_tools"]["value"]), ["list_dir", "read_file", "web_search"])
        self.assertEqual(r_fields["max_usd_per_month"]["source"], "inherited")

        # Tolak widening saat PATCH
        widen_patch = self.client.patch(f"/api/bots/{bot_id}", json={"allowed_tools_override": ["run_shell"]})
        self.assertEqual(widen_patch.status_code, 400)
        self.assertEqual(widen_patch.json()["detail"]["code"], "policy_widening_forbidden")

        # Dokumen SOUL/MEMORY + audit tanpa isi
        secret_mem = "PRIVATE_BOT_MEMORY_XYZ"
        put_mem = self.client.put(f"/api/bots/{bot_id}/docs/memory", json={"content": secret_mem, "summary": "note", "expected_version": 1})
        self.assertEqual(put_mem.status_code, 200)
        self.assertEqual(put_mem.json()["doc"]["version"], 2)
        self.assertEqual(self.client.get(f"/api/bots/{bot_id}/docs/memory").json()["doc"]["content"], secret_mem)
        self.assertEqual(self.client.get(f"/api/bots/{bot_id}/docs/notes").status_code, 400)

        for row in db.rows("SELECT detail FROM audit_log WHERE tool LIKE 'bot:%'"):
            self.assertNotIn(secret_mem, row["detail"] or "")

    def test_boss_protection_duplicate_and_move(self) -> None:
        team_a = self._create_video_team(slug="team-a", name="Team A")
        team_b = self._create_video_team(slug="team-b", name="Team B")
        team_a_id = team_a["team"]["id"]
        team_b_id = team_b["team"]["id"]
        boss_a_id = team_a["boss"]["id"]

        # Simpan MEMORY rahasia pada Boss A
        self.client.put(f"/api/bots/{boss_a_id}/docs/memory", json={"content": "Boss A private memory"})

        # Hapus Boss ditolak 409 boss_cannot_be_deleted
        del_boss = self.client.delete(f"/api/bots/{boss_a_id}")
        self.assertEqual(del_boss.status_code, 409)
        self.assertEqual(del_boss.json()["detail"]["code"], "boss_cannot_be_deleted")
        arch_boss = self.client.patch(f"/api/bots/{boss_a_id}", json={"archived": True})
        self.assertEqual(arch_boss.status_code, 409)
        self.assertEqual(arch_boss.json()["detail"]["code"], "boss_cannot_be_deleted")

        # Pindah Boss ditolak 400 boss_cannot_move
        move_boss = self.client.post(f"/api/bots/{boss_a_id}/move", json={"target_team_id": team_b_id})
        self.assertEqual(move_boss.status_code, 400)
        self.assertEqual(move_boss.json()["detail"]["code"], "boss_cannot_move")

        # Duplikat Boss ke Team B -> is_boss=0 dan MEMORY kosong, SOUL tersalin
        dup_boss = self.client.post(
            f"/api/bots/{boss_a_id}/duplicate",
            json={"target_team_id": team_b_id, "slug": "advisor", "name": "Advisor"},
        )
        self.assertEqual(dup_boss.status_code, 201, dup_boss.text)
        dup_id = dup_boss.json()["bot"]["id"]
        self.assertFalse(dup_boss.json()["bot"]["is_boss"])
        self.assertEqual(self.client.get(f"/api/bots/{dup_id}/docs/memory").json()["doc"]["content"], "")
        self.assertIn("Boss Team A", self.client.get(f"/api/bots/{dup_id}/docs/soul").json()["doc"]["content"])

        # Pindah bot non-Boss kembali ke Team A
        moved = self.client.post(f"/api/bots/{dup_id}/move", json={"target_team_id": team_a_id})
        self.assertEqual(moved.status_code, 200, moved.text)
        self.assertEqual(moved.json()["bot"]["team_id"], team_a_id)

        # Arsipkan tim lalu hapus bot biasa + boss
        self.assertEqual(self.client.delete(f"/api/bots/{dup_id}").status_code, 200)
        self.assertEqual(self.client.delete(f"/api/bot-teams/{team_a_id}").status_code, 200)
        self.assertEqual(self.client.delete(f"/api/bots/{boss_a_id}?hard=true").status_code, 200)

    # --- penolakan full_access dari kanal remote -------------------------------------------------------------------

    def test_remote_full_access_rejected_with_403(self) -> None:
        team_id = self._create_video_team(default_work_mode="full_access")["team"]["id"]
        bot_res = self.client.post(
            "/api/bots",
            json={"team_id": team_id, "slug": "runner", "name": "Runner", "work_mode_override": "full_access"},
        )
        self.assertEqual(bot_res.status_code, 201)
        bot_id = bot_res.json()["bot"]["id"]

        with self._as_remote():
            r1 = self.client.post("/api/bot-teams", json={"slug": "remote-fa", "name": "R", "default_work_mode": "full_access"})
            self.assertEqual(r1.status_code, 403)
            self.assertEqual(r1.json()["detail"]["code"], "remote_full_access_forbidden")

            r2 = self.client.patch(f"/api/bot-teams/{team_id}", json={"default_work_mode": "full_access"})
            self.assertEqual(r2.status_code, 403)
            self.assertEqual(r2.json()["detail"]["code"], "remote_full_access_forbidden")

            r3 = self.client.post("/api/bots", json={"team_id": team_id, "slug": "r-bot", "name": "R", "work_mode_override": "full_access"})
            self.assertEqual(r3.status_code, 403)
            self.assertEqual(r3.json()["detail"]["code"], "remote_full_access_forbidden")

            r4 = self.client.patch(f"/api/bots/{bot_id}", json={"work_mode_override": "full_access"})
            self.assertEqual(r4.status_code, 403)
            self.assertEqual(r4.json()["detail"]["code"], "remote_full_access_forbidden")

            r5 = self.client.post(f"/api/bots/{bot_id}/duplicate", json={"slug": "r-dup", "name": "RDup"})
            self.assertEqual(r5.status_code, 403)
            self.assertEqual(r5.json()["detail"]["code"], "remote_full_access_forbidden")

    # --- ekspor & impor templat .md --------------------------------------------------------------------------------

    def test_export_and_import_markdown_roundtrip_and_security(self) -> None:
        created = self._create_video_team(
            slug="studio",
            name="Studio",
            default_work_mode="full_access",
            channel_routes={"telegram": "chat-123"},
        )
        team_id = created["team"]["id"]
        self.client.put(f"/api/bot-teams/{team_id}/docs/notes", json={"content": "SECRET_TEAM_NOTES_123"})

        bot_res = self.client.post(
            "/api/bots",
            json={
                "team_id": team_id,
                "slug": "writer",
                "name": "Writer",
                "work_mode_override": "full_access",
                "allowed_tools_override": ["web_search"],
                "soul": "Write crisp scripts.\nUse ```python\nprint('hi')\n``` examples.",
                "memory": "TOP_SECRET_BOT_MEMORY_456",
            },
        )
        self.assertEqual(bot_res.status_code, 201)

        exported = self.client.get(f"/api/bot-teams/{team_id}/export")
        self.assertEqual(exported.status_code, 200)
        self.assertEqual(exported.headers["x-content-type-options"], "nosniff")
        md = exported.text

        # Pastikan tidak membocorkan MEMORY, catatan tim, folder lokal, kanal, maupun full_access
        self.assertNotIn("TOP_SECRET_BOT_MEMORY_456", md)
        self.assertNotIn("SECRET_TEAM_NOTES_123", md)
        self.assertNotIn(str(self.team_dir), md)
        self.assertNotIn("chat-123", md)
        self.assertNotIn("full_access", md)
        self.assertIn("Write crisp scripts.", md)

        # Round-trip impor dengan slug baru
        imp = self.client.post("/api/bot-teams/import-markdown", json={"markdown": md, "slug": "studio-copy"})
        self.assertEqual(imp.status_code, 201, imp.text)
        copy_team = imp.json()["team"]
        self.assertEqual(copy_team["slug"], "studio-copy")
        self.assertEqual(copy_team["default_work_mode"], "auto")
        self.assertEqual(copy_team["allowed_folders"], [])

        writer_copy = next(b for b in imp.json()["bots"] if b["slug"] == "writer")
        self.assertFalse(writer_copy["is_boss"])
        self.assertEqual(writer_copy["work_mode_override"], "auto")
        self.assertEqual(self.client.get(f"/api/bots/{writer_copy['id']}/docs/memory").json()["doc"]["content"], "")
        self.assertIn("```python", self.client.get(f"/api/bots/{writer_copy['id']}/docs/soul").json()["doc"]["content"])

        # Hand-crafted template dengan full_access, allowed_folders, dan memory -> diturunkan/diabaikan
        crafted = """---
schema: works-bot-team/v1
slug: crafted-team
name: Crafted Team
default_work_mode: full_access
allowed_folders: ["/etc"]
allowed_tools: ["web_search"]
---

## Bot: helper
- name: Helper
- work_mode_override: full_access
- allowed_folders_override: ["/etc"]
- memory: "should be ignored"

### SOUL
```markdown
Helpful soul.
```
"""
        imp2 = self.client.post("/api/bot-teams/import-markdown", json={"markdown": crafted})
        self.assertEqual(imp2.status_code, 201, imp2.text)
        self.assertEqual(imp2.json()["team"]["default_work_mode"], "auto")
        self.assertEqual(imp2.json()["team"]["allowed_folders"], [])
        self.assertIn("default_work_mode_downgraded:full_access->auto", imp2.json()["warnings"])
        self.assertIn("team_field_ignored:allowed_folders", imp2.json()["warnings"])
        helper = next(b for b in imp2.json()["bots"] if b["slug"] == "helper")
        self.assertEqual(helper["work_mode_override"], "auto")
        self.assertEqual(self.client.get(f"/api/bots/{helper['id']}/docs/memory").json()["doc"]["content"], "")

        # Path traversal slug ditolak
        trav = self.client.post("/api/bot-teams/import-markdown", json={"markdown": md, "slug": "../evil"})
        self.assertEqual(trav.status_code, 403)
        self.assertEqual(trav.json()["detail"]["code"], "path_traversal_forbidden")

        # Rahasia dalam SOUL ditolak
        secret_md = md.replace("Write crisp scripts.", f"Key is {FAKE_SECRET}")
        sec = self.client.post("/api/bot-teams/import-markdown", json={"markdown": secret_md, "slug": "sec-team"})
        self.assertEqual(sec.status_code, 400)
        self.assertEqual(sec.json()["detail"]["code"], "secret_detected_in_import")

    # --- impor ~/.orca/bots ----------------------------------------------------------------------------------------

    def test_import_orca_happy_path_and_secret_exclusion(self) -> None:
        team_id = self._create_video_team()["team"]["id"]
        orca_root = self.root / "fake_orca_bots"
        bot_dir = orca_root / "narrator"
        bot_dir.mkdir(parents=True)
        (bot_dir / "SOUL.md").write_text("You narrate videos warmly.\n", encoding="utf-8")
        (bot_dir / "profile.json").write_text(
            json.dumps({
                "name": "Orca Narrator",
                "role_tag": "narator",
                "description": "Imported narrator.",
                "work_mode": "full_access",
                "style": "short",
                "memory": "MUST_NOT_BE_IMPORTED",
                "api_key": FAKE_SECRET,
            }),
            encoding="utf-8",
        )
        (bot_dir / ".env").write_text(f"API_KEY={FAKE_SECRET}\n", encoding="utf-8")
        (bot_dir / "credentials.json").write_text(f'{{"token":"{FAKE_SECRET}"}}', encoding="utf-8")

        # Bot kedua dengan rahasia langsung di SOUL.md -> SOUL dilewati
        sec_dir = orca_root / "leaky"
        sec_dir.mkdir(parents=True)
        (sec_dir / "SOUL.md").write_text(f"Never leak {FAKE_SECRET}", encoding="utf-8")

        with mock.patch.object(bot_teams_router, "orca_bots_root", return_value=orca_root):
            res = self.client.post(f"/api/bot-teams/{team_id}/import-orca", json={"slug": "narrator"})
            self.assertEqual(res.status_code, 201, res.text)
            imported = res.json()["bot"]
            self.assertFalse(imported["is_boss"])
            self.assertFalse(imported["inherit_global"])
            self.assertEqual(imported["work_mode_override"], "manual")
            self.assertIn("work_mode_downgraded:full_access->manual", res.json()["warnings"])
            self.assertEqual(self.client.get(f"/api/bots/{imported['id']}/docs/soul").json()["doc"]["content"], "You narrate videos warmly.\n")
            self.assertEqual(self.client.get(f"/api/bots/{imported['id']}/docs/memory").json()["doc"]["content"], "")
            self.assertNotIn(FAKE_SECRET, res.text)

            res2 = self.client.post(f"/api/bot-teams/{team_id}/import-orca", json={"slug": "leaky"})
            self.assertEqual(res2.status_code, 201, res2.text)
            self.assertIn("soul_skipped_contains_secret", res2.json()["warnings"])
            leaky_id = res2.json()["bot"]["id"]
            self.assertEqual(self.client.get(f"/api/bots/{leaky_id}/docs/soul").json()["doc"]["content"], "")

    def test_import_orca_blocks_path_traversal_and_symlink_escape(self) -> None:
        team_id = self._create_video_team()["team"]["id"]
        orca_root = self.root / "fake_orca_bots"
        orca_root.mkdir(parents=True)
        secret_outside = self.outside_dir / "SOUL.md"
        secret_outside.write_text("OUTSIDE SECRET FILE", encoding="utf-8")

        with mock.patch.object(bot_teams_router, "orca_bots_root", return_value=orca_root):
            # Berbagai serangan path traversal
            for bad_slug in ("../outside_dir", "..\\outside_dir", "a/b", "/etc/passwd", "C:\\Windows", "good..bad"):
                with self.subTest(bad_slug=bad_slug):
                    res = self.client.post(f"/api/bot-teams/{team_id}/import-orca", json={"slug": bad_slug})
                    self.assertIn(res.status_code, (400, 403), f"{bad_slug}: {res.text}")
                    self.assertEqual(res.json()["detail"]["code"], "path_traversal_forbidden")

            # Symlink escape pada direktori bot (simulasi deterministik lintas OS/privilege Windows)
            link_dir = orca_root / "escape-dir"
            link_dir.mkdir()
            orig_is_link = permissions.is_link_like

            def fake_is_link(path: Path | str) -> bool:
                return Path(path).name == "escape-dir" or orig_is_link(path)

            with mock.patch.object(permissions, "is_link_like", side_effect=fake_is_link):
                res = self.client.post(f"/api/bot-teams/{team_id}/import-orca", json={"slug": "escape-dir"})
                self.assertEqual(res.status_code, 403, res.text)
                self.assertEqual(res.json()["detail"]["code"], "path_traversal_forbidden")

            # Symlink escape pada berkas SOUL.md
            file_link_bot = orca_root / "escape-file"
            file_link_bot.mkdir()
            (file_link_bot / "SOUL.md").write_text("ok", encoding="utf-8")

            def fake_file_link(path: Path | str) -> bool:
                return Path(path) == (file_link_bot / "SOUL.md") or orig_is_link(path)

            with mock.patch.object(permissions, "is_link_like", side_effect=fake_file_link):
                res = self.client.post(f"/api/bot-teams/{team_id}/import-orca", json={"slug": "escape-file"})
                self.assertEqual(res.status_code, 403, res.text)
                self.assertEqual(res.json()["detail"]["code"], "path_traversal_forbidden")

            # Uji symlink OS nyata bila lingkungan mengizinkan
            real_link = orca_root / "real-symlink"
            try:
                real_link.symlink_to(self.outside_dir, target_is_directory=True)
            except OSError:
                pass
            else:
                res = self.client.post(f"/api/bot-teams/{team_id}/import-orca", json={"slug": "real-symlink"})
                self.assertEqual(res.status_code, 403, res.text)
                self.assertEqual(res.json()["detail"]["code"], "path_traversal_forbidden")


if __name__ == "__main__":
    unittest.main()
