"""Tes komprehensif Fase 35.3c (TB-12 – TB-14, KO-8 / T-2): profil Boss per Team, keunikan, larangan keras, dan otonomi."""

from __future__ import annotations

import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi import HTTPException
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
    import bot_policy
    import main
    import remote_access
    import run_context
    from chat_pipeline.resume_response import _prepare_ask_user_response
    from schemas import AskUserQuestionAnswer, AskUserQuestionResponseRequest
    from store import audit, bot_teams, bots, db


class BotBossTests(unittest.TestCase):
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

        self.team_a = bot_teams.create_team(
            "alpha",
            "Alpha",
            default_work_mode="auto",
            allowed_tools=["read_file", "list_dir"],
        )
        self.team_b = bot_teams.create_team(
            "beta",
            "Beta",
            default_work_mode="manual",
            allowed_tools=["read_file"],
        )
        self.boss_a = bots.get_team_boss(self.team_a["id"])
        self.boss_b = bots.get_team_boss(self.team_b["id"])
        assert self.boss_a is not None and self.boss_b is not None

        self.member_a = bots.create_bot(
            self.team_a["id"],
            "aardvark",
            "Aardvark",
            role_tag="backend",
            soul="Build backend features.",
            memory="member-a-secret-note",
        )
        self.member_b = bots.create_bot(
            self.team_b["id"],
            "writer",
            "Writer",
            role_tag="writer",
            soul="Write docs.",
            memory="member-b-secret-note",
        )
        self.client = TestClient(main.app)

    # --- siklus hidup, SOUL bawaan, keunikan & ensure_team_boss ----------------------------------------------------

    def test_seed_umum_and_new_team_have_single_boss_with_default_soul(self) -> None:
        umum_boss = bots.get_team_boss("umum")
        self.assertIsNotNone(umum_boss)
        self.assertTrue(umum_boss["is_boss"])
        self.assertEqual(umum_boss["name"], "Boss General")
        self.assertEqual(
            db.scalar("SELECT count(*) FROM bots WHERE team_id = 'umum' AND is_boss = 1 AND archived = 0"),
            1,
        )

        self.assertEqual(self.boss_a["name"], "Boss Alpha")
        soul = bots.get_bot_doc(self.boss_a["id"], "soul")
        self.assertIsNotNone(soul)
        text = soul["content"]
        self.assertIn("Boss Alpha", text)
        self.assertIn("notes", text.lower())
        self.assertIn("interrupt", text.lower())
        self.assertIn("permission cards", text.lower())
        self.assertIn("other teams", text.lower())

        # Pastikan tepat 1 Boss aktif per Team baru
        self.assertEqual(
            db.scalar("SELECT count(*) FROM bots WHERE team_id = ? AND is_boss = 1 AND archived = 0", (self.team_a["id"],)),
            1,
        )

    def test_owner_can_edit_boss_name_avatar_and_soul_but_not_is_boss_or_add_second_boss(self) -> None:
        updated = bots.update_bot(
            self.boss_a["id"],
            name="Chief Alpha",
            avatar_kind="preset",
            avatar_ref="bot-01",
        )
        self.assertEqual(updated["name"], "Chief Alpha")
        self.assertEqual(updated["avatar_kind"], "preset")
        self.assertEqual(updated["avatar_ref"], "bot-01")
        self.assertTrue(updated["is_boss"])

        soul = bots.set_bot_doc(self.boss_a["id"], "soul", "Custom orchestrator soul.", source="owner")
        self.assertEqual(soul["content"], "Custom orchestrator soul.")
        self.assertEqual(soul["version"], 2)

        with self.assertRaisesRegex(ValueError, "is_boss_immutable"):
            bots.update_bot(self.boss_a["id"], is_boss=False)

        with self.assertRaisesRegex(ValueError, "boss_already_exists"):
            bots.create_bot(self.team_a["id"], "second-boss", "Second Boss", is_boss=True)

    def test_ensure_team_boss_heals_missing_boss_and_handles_slug_collision(self) -> None:
        # Idempotent ketika Boss aktif sudah ada
        self.assertEqual(bot_teams.ensure_team_boss(self.team_a["id"])["id"], self.boss_a["id"])
        self.assertEqual(bot_teams.ensure_all_team_bosses(), [])

        # Simulasikan data rusak: hapus Boss aktif dan pakai slug 'boss' oleh anggota biasa
        db.execute("DELETE FROM bots WHERE id = ?", (self.boss_a["id"],))
        bots.create_bot(self.team_a["id"], "boss", "Squatter Member", is_boss=False)
        self.assertIsNone(bots.get_team_boss(self.team_a["id"]))

        created_ids = bot_teams.ensure_all_team_bosses()
        self.assertEqual(len(created_ids), 1)
        healed = bots.get_team_boss(self.team_a["id"])
        self.assertIsNotNone(healed)
        self.assertEqual(healed["id"], created_ids[0])
        self.assertTrue(healed["is_boss"])
        self.assertTrue(healed["slug"].startswith("boss-"))
        self.assertEqual(healed["name"], "Boss Alpha")
        self.assertTrue(bots.get_bot_doc(healed["id"], "soul")["content"])

        # Tim arsip dilewati oleh ensure_all_team_bosses dan ditolak oleh ensure_team_boss
        empty_team = bot_teams.create_team("temp-arch", "Temp Arch")
        bot_teams.archive_team(empty_team["id"])
        db.execute("DELETE FROM bots WHERE team_id = ? AND is_boss = 1", (empty_team["id"],))
        self.assertEqual(bot_teams.ensure_all_team_bosses(), [])
        with self.assertRaisesRegex(ValueError, "team_archived"):
            bot_teams.ensure_team_boss(empty_team["id"])
        with self.assertRaisesRegex(ValueError, "team_not_found"):
            bot_teams.ensure_team_boss("does-not-exist")

    def test_unarchiving_second_boss_is_rejected_cleanly(self) -> None:
        # Buat Boss terarsip di tim (mensimulasikan riwayat) lalu pastikan unarchive gagal 409/boss_already_exists
        db.execute(
            """
            INSERT INTO bots (id, team_id, slug, name, role_tag, is_boss, archived, inherit_global)
            VALUES ('old-boss-a', ?, 'old-boss', 'Old Boss', 'boss', 1, 1, 0)
            """,
            (self.team_a["id"],),
        )
        with self.assertRaisesRegex(ValueError, "boss_already_exists"):
            bots.update_bot("old-boss-a", archived=False)

    # --- urutan daftar bot & endpoint GET /api/bot-teams/{team_id}/boss ---------------------------------------------

    def test_bot_lists_always_place_boss_first_regardless_of_alphabet(self) -> None:
        # Member "Aardvark" lebih awal secara alfabet daripada "Boss Alpha"
        listed_store = bots.list_bots(team_id=self.team_a["id"])
        self.assertTrue(listed_store[0]["is_boss"])
        self.assertEqual(listed_store[0]["id"], self.boss_a["id"])
        self.assertEqual(listed_store[1]["name"], "Aardvark")

        res_bots = self.client.get(f"/api/bots?team_id={self.team_a['id']}")
        self.assertEqual(res_bots.status_code, 200)
        self.assertTrue(res_bots.json()["bots"][0]["is_boss"])

        res_team = self.client.get(f"/api/bot-teams/{self.team_a['id']}")
        self.assertEqual(res_team.status_code, 200)
        self.assertTrue(res_team.json()["bots"][0]["is_boss"])
        self.assertTrue(res_team.json()["team"]["bots"][0]["is_boss"])

        res_teams = self.client.get("/api/bot-teams")
        self.assertEqual(res_teams.status_code, 200)
        alpha = next(t for t in res_teams.json()["teams"] if t["id"] == self.team_a["id"])
        self.assertTrue(alpha["bots"][0]["is_boss"])

    def test_get_team_boss_endpoint_and_remote_isolation(self) -> None:
        self.assertFalse(remote_access.is_allowed("GET", f"/api/bot-teams/{self.team_a['id']}/boss"))
        res = self.client.get(f"/api/bot-teams/{self.team_a['id']}/boss")
        self.assertEqual(res.status_code, 200, res.text)
        body = res.json()
        self.assertEqual(body["boss"]["id"], self.boss_a["id"])
        self.assertTrue(body["boss"]["is_boss"])
        self.assertEqual(body["autonomy"]["mode"], "auto_dispatch_guarded")
        self.assertTrue(body["policy"]["is_boss"])
        self.assertIn("Boss Alpha", body["docs"]["soul"]["content"])
        self.assertNotIn("memory", body["docs"])

        self.assertEqual(self.client.get("/api/bot-teams/missing-team/boss").status_code, 404)

    # --- larangan hapus / arsip / pindah / duplikat ----------------------------------------------------------------

    def test_boss_delete_archive_move_and_duplicate_rules(self) -> None:
        bots.set_bot_doc(self.boss_a["id"], "memory", "SENSITIVE-BOSS-MEMORY", source="owner")

        r_arch = self.client.delete(f"/api/bots/{self.boss_a['id']}")
        self.assertEqual(r_arch.status_code, 409)
        self.assertEqual(r_arch.json()["detail"]["code"], "boss_cannot_be_deleted")

        r_hard = self.client.delete(f"/api/bots/{self.boss_a['id']}?hard=true")
        self.assertEqual(r_hard.status_code, 409)
        self.assertEqual(r_hard.json()["detail"]["code"], "boss_cannot_be_deleted")

        r_patch_arch = self.client.patch(f"/api/bots/{self.boss_a['id']}", json={"archived": True})
        self.assertEqual(r_patch_arch.status_code, 409)
        self.assertEqual(r_patch_arch.json()["detail"]["code"], "boss_cannot_be_deleted")

        r_move = self.client.post(f"/api/bots/{self.boss_a['id']}/move", json={"target_team_id": self.team_b["id"]})
        self.assertEqual(r_move.status_code, 400)
        self.assertEqual(r_move.json()["detail"]["code"], "boss_cannot_move")

        r_dup = self.client.post(
            f"/api/bots/{self.boss_a['id']}/duplicate",
            json={"target_team_id": self.team_b["id"], "slug": "alpha-clone", "name": "Alpha Clone"},
        )
        self.assertEqual(r_dup.status_code, 201, r_dup.text)
        clone = r_dup.json()["bot"]
        self.assertFalse(clone["is_boss"])
        self.assertEqual(clone["role_tag"], "umum")
        self.assertEqual(bots.get_bot_doc(clone["id"], "memory")["content"], "")

    # --- TB-14: guard Boss↔Boss & lintas Team + audit_log ----------------------------------------------------------

    def test_tb14_boss_delegation_same_team_member_allowed_cross_team_and_boss_blocked_with_audit(self) -> None:
        # Diizinkan: Boss Tim A -> anggota Tim A
        caller, target = bot_policy.validate_boss_delegation(self.boss_a["id"], self.member_a["id"])
        self.assertEqual(caller["id"], self.boss_a["id"])
        self.assertEqual(target["id"], self.member_a["id"])
        bot_policy.assert_boss_can_target(self.boss_a, self.member_a)

        # Ditolak: Boss Tim A -> Boss Tim A (self)
        with self.assertRaises(bot_policy.BotPolicyError) as ctx_self:
            bot_policy.validate_boss_delegation(self.boss_a["id"], self.boss_a["id"])
        self.assertEqual(ctx_self.exception.status_code, 403)
        self.assertEqual(ctx_self.exception.code, "cross_team_boss_forbidden")

        # Ditolak: Boss Tim A -> anggota Tim B
        with self.assertRaises(bot_policy.BotPolicyError) as ctx_cross_member:
            bot_policy.validate_boss_delegation(self.boss_a["id"], self.member_b["id"])
        self.assertEqual(ctx_cross_member.exception.status_code, 403)
        self.assertEqual(ctx_cross_member.exception.code, "cross_team_boss_forbidden")

        # Ditolak: Boss Tim A -> Boss Tim B
        with self.assertRaises(bot_policy.BotPolicyError) as ctx_cross_boss:
            bot_policy.validate_boss_delegation(self.boss_a["id"], self.boss_b["id"])
        self.assertEqual(ctx_cross_boss.exception.status_code, 403)
        self.assertEqual(ctx_cross_boss.exception.code, "cross_team_boss_forbidden")

        entries = audit.recent(limit=20, tool="bot_boss:delegation")
        self.assertEqual(len(entries), 3)
        reasons = {entry["detail"] for entry in entries}
        joined = " ".join(str(r) for r in reasons)
        self.assertIn("self_target", joined)
        self.assertIn("cross_team", joined)
        # Audit metadata-only: tidak membocorkan isi MEMORY/SOUL
        self.assertNotIn("member-a-secret-note", joined)
        self.assertNotIn("member-b-secret-note", joined)
        self.assertNotIn("Build backend features", joined)

        # Fail-closed: bot tidak ada / terarsip
        with self.assertRaises(bot_policy.BotPolicyError) as ctx_missing:
            bot_policy.validate_boss_delegation(self.boss_a["id"], "nonexistent")
        self.assertEqual(ctx_missing.exception.status_code, 404)

        bots.archive_bot(self.member_a["id"])
        with self.assertRaises(bot_policy.BotPolicyError) as ctx_arch:
            bot_policy.validate_boss_delegation(self.boss_a["id"], self.member_a["id"])
        self.assertEqual(ctx_arch.exception.status_code, 403)
        self.assertEqual(ctx_arch.exception.code, "bot_archived")

    # --- KO-8 / T-2: Boss tidak pernah bisa memutuskan approval ----------------------------------------------------

    def test_ko8_boss_and_bots_cannot_decide_approvals(self) -> None:
        # Pemilik tanpa konteks bot diizinkan
        bot_policy.assert_can_decide_approval("user", approval_id="pending-1")
        bot_policy.assert_can_decide_approval("owner", approval_id="pending-1")

        # Boss via actor_bot ditolak
        with self.assertRaises(bot_policy.BotPolicyError) as ctx_boss:
            bot_policy.assert_can_decide_approval(
                "user",
                actor_bot=self.boss_a,
                approval_id="pending-worker-1",
                target_bot_id=self.member_a["id"],
            )
        self.assertEqual(ctx_boss.exception.status_code, 403)
        self.assertEqual(ctx_boss.exception.code, "boss_approval_forbidden")

        # Bot anggota biasa ditolak
        with self.assertRaises(bot_policy.BotPolicyError) as ctx_member:
            bot_policy.assert_can_decide_approval("agent", actor_bot=self.member_a, approval_id="pending-worker-2")
        self.assertEqual(ctx_member.exception.status_code, 403)
        self.assertEqual(ctx_member.exception.code, "bot_approval_forbidden")

        # Boss aktif di run_context ditolak oleh guard maupun _prepare_ask_user_response
        boss_policy = bot_policy.resolve(self.team_a["id"], self.boss_a["id"], channel="desktop")
        req = AskUserQuestionResponseRequest(
            pending_id="pending-worker-3",
            answers=[AskUserQuestionAnswer(question="Approval", selected=["approve"])],
        )
        token = run_context.set_current(run_context.RunContext(channel="desktop", bot_policy=boss_policy))
        try:
            with self.assertRaises(HTTPException) as ctx_http:
                _prepare_ask_user_response(req)
            self.assertEqual(ctx_http.exception.status_code, 403)
            self.assertEqual(ctx_http.exception.detail["code"], "boss_approval_forbidden")
        finally:
            run_context._current.reset(token)

        entries = audit.recent(limit=20, tool="bot_boss:approval_decision")
        self.assertEqual(len(entries), 3)
        self.assertTrue(all(e["decision"] == "denied" for e in entries))

    # --- TB-13: matriks otonomi & larangan tool tulis langsung -----------------------------------------------------

    def test_tb13_boss_autonomy_matrix_and_no_full_access_from_templates(self) -> None:
        # None policy fail-closed
        none_auto = bot_policy.boss_autonomy_mode(None)
        self.assertEqual(none_auto.mode, "approval_per_dispatch")
        self.assertFalse(none_auto.auto_dispatch)
        self.assertTrue(none_auto.require_dispatch_approval)

        for work_mode, expected_mode, auto_dispatch, req_dispatch, req_risky in (
            ("plan", "approval_per_dispatch", False, True, True),
            ("manual", "approval_per_dispatch", False, True, True),
            ("auto", "auto_dispatch_guarded", True, False, True),
            ("full_access", "auto_dispatch_full", True, False, False),
        ):
            bot_teams.update_team(self.team_a["id"], default_work_mode=work_mode)
            policy = bot_policy.resolve(self.team_a["id"], self.boss_a["id"], channel="desktop")
            result = bot_policy.boss_autonomy_mode(policy)
            self.assertEqual(result.mode, expected_mode, f"mode mismatch for {work_mode}")
            self.assertIs(result.auto_dispatch, auto_dispatch)
            self.assertIs(result.require_dispatch_approval, req_dispatch)
            self.assertIs(result.require_risky_action_approval, req_risky)

        # full_access di kanal milik orang lain (email) tidak pernah mendapat otonomi penuh
        bot_teams.update_team(self.team_a["id"], default_work_mode="full_access")
        remote_policy = bot_policy.resolve(self.team_a["id"], self.boss_a["id"], channel="email")
        remote_auto = bot_policy.boss_autonomy_mode(remote_policy)
        self.assertNotEqual(remote_auto.mode, "auto_dispatch_full")
        self.assertFalse(remote_auto.auto_dispatch)
        self.assertTrue(remote_auto.require_dispatch_approval)

        # Tidak ada tool tulis langsung ke bots/bot_teams/bot_docs di katalog tool global
        enabled = bot_policy.global_enabled_tools()
        for forbidden in ("update_bot", "delete_bot", "move_bot", "update_bot_team", "delete_bot_team", "set_bot_doc"):
            self.assertNotIn(forbidden, enabled)

        # Proposal & impor markdown tidak pernah menghasilkan full_access
        with self.assertRaisesRegex(ValueError, "full_access_forbidden_in_proposal"):
            bots.create_bot_proposal(
                "config_diff",
                self.team_a["id"],
                {"work_mode_override": "full_access"},
                target_bot_id=self.member_a["id"],
                proposer_bot_id=self.boss_a["id"],
            )

        md = (
            "---\n"
            'schema: "works-bot-team/v1"\n'
            'slug: "imported-boss-test"\n'
            'name: "Imported Boss Test"\n'
            'default_work_mode: "full_access"\n'
            "---\n"
        )
        res_imp = self.client.post("/api/bot-teams/import-markdown", json={"markdown": md})
        self.assertEqual(res_imp.status_code, 201, res_imp.text)
        self.assertEqual(res_imp.json()["team"]["default_work_mode"], "auto")
        self.assertIn("default_work_mode_downgraded:full_access->auto", res_imp.json()["warnings"])


if __name__ == "__main__":
    unittest.main()
