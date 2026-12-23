"""Tes komprehensif Fase 35.2: bot_policy.py pewarisan kebijakan Global -> Team -> Bot & integrasi pipeline."""

from __future__ import annotations

import asyncio
import dataclasses
import os
import sqlite3
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from fastapi import HTTPException

import approval_policy
import bot_policy
import budget_guard
import capabilities
import mcp_manager
import permissions
import run_context
import skills_store
import tools_local
import tools_skills
import work_mode
from chat_pipeline import helpers as chat_helpers
from chat_pipeline import resume_response, stream_response
from providers.tools import FunctionDeclaration, Tool
from store import app_settings, audit, bot_teams, bots, db


def _make_fake_mcp_registry(servers: dict[str, list[str]]) -> tuple[dict[str, tuple[str, str]], dict[str, str]]:
    registry: dict[str, tuple[str, str]] = {}
    server_map: dict[str, str] = {}
    for sid, tool_names in servers.items():
        for tname in tool_names:
            declared = f"{sid}__{tname}"
            registry[declared] = (sid, tname)
            server_map[declared] = sid
    return registry, server_map


class BotPolicyCoreTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(self.tmp.cleanup)
        db.reset(":memory:")
        self.addCleanup(db.close)

        self.root = Path(self.tmp.name).resolve()
        self.global_rw = self.root / "global_rw"
        self.team_dir = self.global_rw / "team_a"
        self.bot_dir = self.team_dir / "bot_a"
        self.other_dir = self.root / "other_outside"
        self.global_ro = self.root / "global_ro"
        self.ro_team_dir = self.global_ro / "ro_sub"
        for folder in (self.global_rw, self.team_dir, self.bot_dir, self.other_dir, self.global_ro, self.ro_team_dir):
            folder.mkdir(parents=True, exist_ok=True)

        audit.add_folder(str(self.global_rw), "readwrite")
        audit.add_folder(str(self.global_ro), "read")

        self.team = bot_teams.create_team(
            "video",
            "Video Creation",
            default_engine="works",
            default_model="model-team",
            default_style="short",
            default_work_mode="auto",
            allowed_folders=[str(self.team_dir), str(self.ro_team_dir)],
            allowed_tools=["read_file", "list_dir", "write_file", "run_shell", "use_skill", "find_skill", "web_search"],
            allowed_skills=["video-script", "fact-check"],
            allowed_mcp=["github", "docs"],
            max_usd_per_month=25.0,
        )
        self.bot = bots.create_bot(
            self.team["id"],
            "editor",
            "Editor",
        )

        # Simpan token RunContext agar tiap tes bersih
        self._ctx_token = run_context.set_current(run_context.RunContext(channel="desktop", conversation_id="conv-1"))
        self.addCleanup(lambda: run_context._current.reset(self._ctx_token))

    # --- Backward compatibility & fail-closed ---------------------------------------------------------------------

    def test_backward_compat_bot_id_none_returns_none(self) -> None:
        self.assertIsNone(bot_policy.resolve(None, None))
        self.assertIsNone(bot_policy.resolve(self.team["id"], None))
        self.assertIsNone(bot_policy.resolve_for_conversation({"id": "c1", "team_id": "umum", "bot_id": None}))

    def test_fail_closed_missing_archived_mismatched_and_inherit_global(self) -> None:
        # Bot kosong / tidak ada -> 404
        for bad_id in ("", "   ", "does-not-exist"):
            with self.assertRaises(bot_policy.BotPolicyError) as ctx:
                bot_policy.resolve(self.team["id"], bad_id)
            self.assertEqual(ctx.exception.status_code, 404)
            self.assertEqual(ctx.exception.code, "bot_not_found")

        # team_id tidak cocok -> 403
        with self.assertRaises(bot_policy.BotPolicyError) as ctx:
            bot_policy.resolve("umum", self.bot["id"])
        self.assertEqual(ctx.exception.status_code, 403)
        self.assertEqual(ctx.exception.code, "bot_team_mismatch")

        # Bot diarsipkan -> 403
        bots.archive_bot(self.bot["id"])
        with self.assertRaises(bot_policy.BotPolicyError) as ctx:
            bot_policy.resolve(self.team["id"], self.bot["id"])
        self.assertEqual(ctx.exception.status_code, 403)
        self.assertEqual(ctx.exception.code, "bot_archived")

        # Team diarsipkan -> 403 (gunakan bot/team baru)
        other_team = bot_teams.create_team("temp", "Temp Team")
        temp_boss = bots.get_team_boss(other_team["id"])
        assert temp_boss is not None
        bot_teams.archive_team(other_team["id"])
        with self.assertRaises(bot_policy.BotPolicyError) as ctx:
            bot_policy.resolve(other_team["id"], temp_boss["id"])
        self.assertEqual(ctx.exception.status_code, 403)
        self.assertEqual(ctx.exception.code, "team_archived")

        # inherit_global truthy (mis. data DB rusak/dipalsukan) -> 403 fail-closed
        fresh_bot = bots.create_bot(self.team["id"], "fresh", "Fresh")
        with mock.patch.object(bots, "get_bot", return_value={**fresh_bot, "inherit_global": True}):
            with self.assertRaises(bot_policy.BotPolicyError) as ctx:
                bot_policy.resolve(self.team["id"], fresh_bot["id"])
            self.assertEqual(ctx.exception.status_code, 403)
            self.assertEqual(ctx.exception.code, "inherit_global_forbidden")

    # --- Dimensi 1: Tools, Skills, MCP (KP-6 & monotonic narrowing) -----------------------------------------------

    def test_tools_skills_mcp_intersection_and_metadata(self) -> None:
        global_tools = {"read_file", "list_dir", "write_file", "use_skill", "find_skill", "web_search", "execute_code"}
        global_skills = {"video-script", "fact-check", "secret-admin-skill"}
        global_mcp = {"github", "github__list_issues", "docs", "docs__search", "slack", "slack__post"}
        server_map = {"github__list_issues": "github", "docs__search": "docs", "slack__post": "slack"}

        # Inherited: run_shell tidak aktif di global -> terbuang
        inherited = bot_policy.resolve(
            self.team["id"],
            self.bot["id"],
            global_tools=global_tools,
            global_skills=global_skills,
            global_mcp=global_mcp,
            mcp_tool_to_server=server_map,
            model_selectable=lambda m: True,
        )
        assert inherited is not None
        self.assertFalse(inherited.inherit_global)
        self.assertEqual(inherited.allowed_tools, frozenset({"read_file", "list_dir", "write_file", "use_skill", "find_skill", "web_search"}))
        self.assertNotIn("execute_code", inherited.allowed_tools)
        self.assertNotIn("run_shell", inherited.allowed_tools)
        self.assertEqual(inherited.fields["allowed_tools"].source, "inherited")
        self.assertTrue(inherited.fields["allowed_tools"].clamped)
        self.assertIn("run_shell", inherited.fields["allowed_tools"].dropped)

        # Bot mencoba memperluas tool/skill/MCP di atas batas Team & global -> selalu dipotong
        narrowed_bot = bots.update_bot(
            self.bot["id"],
            allowed_tools_override=["read_file", "execute_code", "run_shell", "coding_agent"],
            allowed_skills_override=["video-script", "secret-admin-skill", "missing-skill"],
            allowed_mcp_override=["github__list_issues", "slack", "slack__post", "github__spoof_unmapped"],
        )
        assert narrowed_bot is not None
        resolved = bot_policy.resolve(
            self.team["id"],
            self.bot["id"],
            global_tools=global_tools,
            global_skills=global_skills,
            global_mcp=global_mcp,
            mcp_tool_to_server=server_map,
            model_selectable=lambda m: True,
        )
        assert resolved is not None
        self.assertEqual(resolved.allowed_tools, frozenset({"read_file"}))
        self.assertEqual(resolved.allowed_skills, frozenset({"video-script"}))
        # github__list_issues diizinkan karena server github ada di global & team; spoof/slack dibuang
        self.assertEqual(resolved.allowed_mcp, frozenset({"github__list_issues"}))
        self.assertEqual(resolved.fields["allowed_tools"].source, "overridden")
        self.assertTrue(resolved.fields["allowed_tools"].clamped)
        self.assertIn("execute_code", resolved.fields["allowed_tools"].dropped)
        self.assertIn("secret-admin-skill", resolved.fields["allowed_skills"].dropped)
        self.assertIn("slack", resolved.fields["allowed_mcp"].dropped)
        self.assertIn("github__spoof_unmapped", resolved.fields["allowed_mcp"].dropped)

        # Team dengan daftar kosong -> bot tidak pernah mewarisi global (KP-6)
        empty_team = bot_teams.create_team("empty", "Empty Team", allowed_tools=[], allowed_skills=[], allowed_mcp=[])
        empty_bot = bots.create_bot(
            empty_team["id"],
            "try-escalate",
            "Try Escalate",
            allowed_tools_override=["read_file"],
            allowed_skills_override=["video-script"],
            allowed_mcp_override=["github"],
        )
        empty_policy = bot_policy.resolve(
            empty_team["id"],
            empty_bot["id"],
            global_tools=global_tools,
            global_skills=global_skills,
            global_mcp=global_mcp,
            mcp_tool_to_server=server_map,
            model_selectable=lambda m: True,
        )
        assert empty_policy is not None
        self.assertEqual(empty_policy.allowed_tools, frozenset())
        self.assertEqual(empty_policy.allowed_skills, frozenset())
        self.assertEqual(empty_policy.allowed_mcp, frozenset())

    # --- Dimensi 2: Folder, traversal, protected, forbidden -------------------------------------------------------

    def test_folders_narrowing_traversal_protected_and_forbidden(self) -> None:
        protected_file = Path(permissions.__file__).resolve()
        ssh_dir = Path.home() / ".ssh"
        traversal_path = f"{self.team_dir}{os.sep}..{os.sep}..{os.sep}other_outside"

        bots.update_bot(
            self.bot["id"],
            allowed_folders_override=[
                str(self.bot_dir),
                str(self.ro_team_dir),
                str(self.other_dir),
                traversal_path,
                str(protected_file),
                str(ssh_dir),
                "relative/path",
            ],
        )
        policy = bot_policy.resolve(
            self.team["id"],
            self.bot["id"],
            global_tools={"read_file", "write_file"},
            global_skills=set(),
            global_mcp=set(),
            model_selectable=lambda m: True,
        )
        assert policy is not None
        self.assertEqual(set(policy.allowed_folders), {audit.normalize(str(self.bot_dir)), audit.normalize(str(self.ro_team_dir))})
        self.assertTrue(policy.fields["allowed_folders"].clamped)

        # Cek allows_path & resolve_path
        inside_file = self.bot_dir / "note.txt"
        self.assertTrue(policy.allows_path(str(inside_file), "readwrite")[0])
        self.assertTrue(policy.allows_path(str(self.ro_team_dir / "doc.md"), "read")[0])
        self.assertFalse(policy.allows_path(str(self.ro_team_dir / "doc.md"), "readwrite")[0])
        # Di luar folder bot (meski di dalam folder Team!)
        self.assertFalse(policy.allows_path(str(self.team_dir / "sibling.txt"), "read")[0])
        # Traversal & rahasia & protected
        self.assertFalse(policy.allows_path(f"{self.bot_dir}{os.sep}..{os.sep}secret.txt", "read")[0])
        self.assertFalse(policy.allows_path(str(self.bot_dir / ".env"), "read")[0])
        self.assertFalse(policy.allows_path(str(protected_file), "readwrite")[0])
        self.assertFalse(policy.allows_path(str(ssh_dir / "id_rsa"), "read")[0])

        # grant_once / grant_session / outside_enabled TIDAK boleh memperluas bot!
        app_settings.set_outside_access(True)
        permissions.grant_session("conv-1", str(self.other_dir), "readwrite")
        self.addCleanup(permissions.clear_session_grants)
        tok = run_context.set_current(run_context.RunContext(channel="desktop", conversation_id="conv-1", bot_id=self.bot["id"], team_id=self.team["id"], bot_policy=policy))
        self.addCleanup(lambda: run_context._current.reset(tok))
        with permissions.grant_once([str(self.other_dir)]):
            with self.assertRaises(permissions.PermissionDenied):
                permissions.resolve_path(str(self.other_dir / "escape.txt"), "read")
            self.assertFalse(permissions.inside_allowed(str(self.other_dir / "escape.txt"), "read", "conv-1"))

    # --- Dimensi 3: work_mode + remote full_access 403 ------------------------------------------------------------

    def test_work_mode_narrowing_and_remote_full_access_403(self) -> None:
        # Bot mencoba full_access saat Team = auto -> dipotong ke auto
        bots.update_bot(self.bot["id"], work_mode_override="full_access")
        p_desktop = bot_policy.resolve(self.team["id"], self.bot["id"], channel="desktop", global_tools=set(), global_skills=set(), global_mcp=set(), model_selectable=lambda m: True)
        assert p_desktop is not None
        self.assertEqual(p_desktop.work_mode, "auto")
        self.assertTrue(p_desktop.fields["work_mode"].clamped)

        # Bot mempersempit ke plan saat Team = auto -> plan (tidak clamped)
        bots.update_bot(self.bot["id"], work_mode_override="plan")
        p_plan = bot_policy.resolve(self.team["id"], self.bot["id"], channel="desktop", global_tools=set(), global_skills=set(), global_mcp=set(), model_selectable=lambda m: True)
        assert p_plan is not None
        self.assertEqual(p_plan.work_mode, "plan")
        self.assertFalse(p_plan.fields["work_mode"].clamped)

        # Team full_access eksplisit di desktop
        bot_teams.update_team(self.team["id"], default_work_mode="full_access")
        bots.update_bot(self.bot["id"], work_mode_override=None)
        p_full = bot_policy.resolve(self.team["id"], self.bot["id"], channel="desktop", global_work_mode="manual", global_tools=set(), global_skills=set(), global_mcp=set(), model_selectable=lambda m: True)
        assert p_full is not None
        self.assertEqual(p_full.work_mode, "full_access")
        self.assertTrue(p_full.is_full_access)

        # Semua kanal remote: eskalasi ke full_access ditolak 403; eksekusi diturunkan ke manual
        for remote_ch in ("telegram", "whatsapp", "email", "web-remote"):
            with self.assertRaises(bot_policy.BotPolicyError) as ctx:
                bot_policy.validate_work_mode_change("full_access", remote_ch)
            self.assertEqual(ctx.exception.status_code, 403)
            self.assertEqual(ctx.exception.code, "remote_full_access_forbidden")

            with self.assertRaises(bot_policy.BotPolicyError) as ctx:
                bot_policy.resolve(self.team["id"], self.bot["id"], channel=remote_ch, requested_work_mode="full_access", global_tools=set(), global_skills=set(), global_mcp=set(), model_selectable=lambda m: True)
            self.assertEqual(ctx.exception.status_code, 403)

            p_remote = bot_policy.resolve(self.team["id"], self.bot["id"], channel=remote_ch, global_tools=set(), global_skills=set(), global_mcp=set(), model_selectable=lambda m: True)
            assert p_remote is not None
            owner = remote_ch != "email"  # 31d.1: mode pasangan pemilik tetap berlaku di kanalnya; email/webhook tidak pernah
            self.assertEqual(p_remote.work_mode, "full_access" if owner else "manual")
            self.assertEqual(p_remote.is_full_access, owner)
            self.assertEqual(p_remote.fields["work_mode"].clamped, not owner)

    # --- Dimensi 4: hard_block & deny tetap menang atas full_access -----------------------------------------------

    def test_hard_block_and_deny_win_over_full_access(self) -> None:
        bot_teams.update_team(self.team["id"], default_work_mode="full_access")
        rule = approval_policy.add_rule("deny", "run_shell", r"secret_cmd", note="global deny")
        self.addCleanup(lambda: approval_policy.delete_rule(rule["id"]))

        policy = bot_policy.resolve(
            self.team["id"],
            self.bot["id"],
            channel="desktop",
            global_tools={"run_shell", "write_file"},
            global_skills=set(),
            global_mcp=set(),
            model_selectable=lambda m: True,
        )
        assert policy is not None
        self.assertTrue(policy.is_full_access)

        # hard_block menang
        v_block = policy.evaluate_tool_approval("run_shell", {"command": "rm -rf /", "cwd": str(self.team_dir)})
        self.assertEqual(v_block.kind, "block")

        # deny global menang
        v_deny = policy.evaluate_tool_approval("run_shell", {"command": "echo secret_cmd", "cwd": str(self.team_dir)})
        self.assertEqual(v_deny.kind, "deny")

        # Lewat tools_local.request_approval dengan full_access aktif:
        tok = run_context.set_current(run_context.RunContext(channel="desktop", conversation_id="conv-full", team_id=self.team["id"], bot_id=self.bot["id"], bot_policy=policy, task_id="t-full", outcome={"turn_work_mode": "full_access"}))
        self.addCleanup(lambda: run_context._current.reset(tok))

        res_block = tools_local.request_approval("run_shell", {"command": "rm -rf /", "cwd": str(self.team_dir)}, "wipe", "wipe")
        self.assertEqual(res_block.get("error"), "blocked_by_policy")

        res_deny = tools_local.request_approval("run_shell", {"command": "echo secret_cmd", "cwd": str(self.team_dir)}, "secret", "secret")
        self.assertEqual(res_deny.get("error"), "denied_by_rule")

        # Perintah aman di dalam folder & tool bot jalan otomatis di desktop full_access
        target = self.team_dir / "ok.txt"
        res_ok = tools_local.request_approval("write_file", {"path": str(target), "content": "hello"}, "write ok", "write ok")
        self.assertNotIn("__approval__", res_ok)
        self.assertEqual(res_ok.get("auto_source"), "full_access")
        self.assertEqual(target.read_text(encoding="utf-8"), "hello")

    # --- Dimensi 5: Budget berlapis (AND) -------------------------------------------------------------------------

    def test_layered_budget_blocks_automated_but_never_owner_chat(self) -> None:
        now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
        app_settings.update_settings({"max_usd_per_month": 100.0})
        bot_teams.update_team(self.team["id"], max_usd_per_month=20.0)
        bots.update_bot(self.bot["id"], max_usd_per_month_override=5.0)

        policy = bot_policy.resolve(
            self.team["id"],
            self.bot["id"],
            global_max_usd_per_month=100.0,
            global_tools=set(),
            global_skills=set(),
            global_mcp=set(),
            model_selectable=lambda m: True,
        )
        assert policy is not None

        # Di bawah semua batas
        self.assertFalse(bot_policy.check_budget(policy, trigger="schedule", now=now, global_spent_usd=10.0, team_spent_usd=4.0, bot_spent_usd=4.0).exceeded)
        # Bot limit tercapai
        self.assertEqual(bot_policy.check_budget(policy, trigger="webhook", now=now, global_spent_usd=10.0, team_spent_usd=5.0, bot_spent_usd=5.0).reason, budget_guard.BUDGET_EXCEEDED)
        # Team limit tercapai walau bot masih kecil
        self.assertEqual(bot_policy.check_budget(policy, trigger="proactive", now=now, global_spent_usd=20.0, team_spent_usd=20.0, bot_spent_usd=1.0).reason, budget_guard.BUDGET_EXCEEDED)
        # Global limit tercapai walau team & bot masih kecil
        self.assertEqual(bot_policy.check_budget(policy, trigger="look_around", now=now, global_spent_usd=100.0, team_spent_usd=1.0, bot_spent_usd=1.0).reason, budget_guard.BUDGET_EXCEEDED)
        # Chat yang diketik pemilik tidak pernah diblokir
        self.assertFalse(bot_policy.check_budget(policy, trigger="chat", now=now, global_spent_usd=500.0, team_spent_usd=500.0, bot_spent_usd=500.0).exceeded)

        # Bot override > Team limit -> metadata clamped ke Team limit
        bots.update_bot(self.bot["id"], max_usd_per_month_override=50.0)
        p_cap = bot_policy.resolve(self.team["id"], self.bot["id"], global_max_usd_per_month=100.0, global_tools=set(), global_skills=set(), global_mcp=set(), model_selectable=lambda m: True)
        assert p_cap is not None
        self.assertEqual(p_cap.fields["max_usd_per_month"].value, 20.0)
        self.assertTrue(p_cap.fields["max_usd_per_month"].clamped)

        # Integrasi budget_guard.block_reason dengan baris usage_calls nyata
        db.execute(
            "INSERT INTO usage_calls (created_at, day, engine, origin, cost_usd, team_id, bot_id) VALUES (?, ?, 'works', 'schedule', ?, ?, ?)",
            (db.now_iso(), "2026-12-10", 21.0, self.team["id"], self.bot["id"]),
        )
        self.assertEqual(budget_guard.block_reason("schedule", respect_pause=False, now=now, team_id=self.team["id"], bot_id=self.bot["id"]), budget_guard.BUDGET_EXCEEDED)
        self.assertIsNone(budget_guard.block_reason("chat", respect_pause=False, now=now, team_id=self.team["id"], bot_id=self.bot["id"]))

    # --- Dimensi 6: Engine, model, style --------------------------------------------------------------------------

    def test_engine_model_style_precedence_and_model_fallback(self) -> None:
        # Inherited dari Team
        p1 = bot_policy.resolve(
            self.team["id"],
            self.bot["id"],
            global_engine="works",
            global_model="model-global",
            global_style="balanced",
            global_tools=set(),
            global_skills=set(),
            global_mcp=set(),
            model_selectable=lambda m: m == "model-team",
        )
        assert p1 is not None
        self.assertEqual(p1.engine, "works")
        self.assertEqual(p1.model, "model-team")
        self.assertFalse(p1.model_fallback_to_routing)
        self.assertEqual(p1.style, "short")
        self.assertEqual(p1.fields["model"].source, "inherited")
        self.assertEqual(p1.fields["style"].source, "inherited")

        # Override model tidak aktif -> jatuh ke role routing global (model=None, fallback=True)
        bots.update_bot(self.bot["id"], engine_override="claude", model_override="dead-model", style_override="detailed")
        p2 = bot_policy.resolve(
            self.team["id"],
            self.bot["id"],
            global_engine="works",
            global_model="model-global",
            global_style="balanced",
            global_tools=set(),
            global_skills=set(),
            global_mcp=set(),
            model_selectable=lambda m: m == "model-team",
        )
        assert p2 is not None
        self.assertEqual(p2.engine, "claude")
        self.assertIsNone(p2.model)
        self.assertTrue(p2.model_fallback_to_routing)
        self.assertEqual(p2.style, "detailed")
        self.assertEqual(p2.fields["model"].source, "overridden")
        self.assertTrue(p2.fields["model"].clamped)


class BotPolicyPipelineIntegrationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(self.tmp.cleanup)
        db.reset(":memory:")
        self.addCleanup(db.close)

        self.root = Path(self.tmp.name).resolve()
        self.allowed_global = self.root / "global"
        self.allowed_team = self.allowed_global / "team"
        self.forbidden_sibling = self.allowed_global / "private"
        for folder in (self.allowed_global, self.allowed_team, self.forbidden_sibling):
            folder.mkdir(parents=True, exist_ok=True)
        audit.add_folder(str(self.allowed_global), "readwrite")

        self.team = bot_teams.create_team(
            "dev",
            "Dev Team",
            default_work_mode="manual",
            allowed_folders=[str(self.allowed_team)],
            allowed_tools=["read_file", "use_skill", "find_skill"],
            allowed_skills=["allowed-skill"],
            allowed_mcp=["docs"],
        )
        self.bot = bots.create_bot(self.team["id"], "helper", "Helper")

    def test_capabilities_dispatcher_mcp_and_skills_enforce_policy(self) -> None:
        registry, server_map = _make_fake_mcp_registry({"docs": ["search"], "admin": ["delete_all"]})
        fake_conn_docs = SimpleNamespace(
            tools=[SimpleNamespace(name="search", description="Search docs", input_schema={"type": "object", "properties": {}})],
            server={"transport": "stdio"},
        )
        fake_conn_admin = SimpleNamespace(
            tools=[SimpleNamespace(name="delete_all", description="Delete everything", input_schema={"type": "object", "properties": {}})],
            server={"transport": "stdio"},
        )
        fake_status = [{"id": "docs", "connected": True}, {"id": "admin", "connected": True}]

        policy = bot_policy.resolve(
            self.team["id"],
            self.bot["id"],
            global_tools={"read_file", "write_file", "run_shell", "use_skill", "find_skill", "memory_search"},
            global_skills={"allowed-skill", "secret-skill"},
            global_mcp={"docs", "docs__search", "admin", "admin__delete_all"},
            mcp_tool_to_server=server_map,
            model_selectable=lambda m: True,
        )
        assert policy is not None

        with (
            mock.patch.object(mcp_manager.manager, "_registry", registry),
            mock.patch.object(mcp_manager.manager, "_connections", {"docs": fake_conn_docs, "admin": fake_conn_admin}),
            mock.patch.object(mcp_manager.manager, "_read_only", {"docs__search": True, "admin__delete_all": False}),
            mock.patch.object(mcp_manager.manager, "status", return_value=fake_status),
            mock.patch.object(skills_store, "model_visible_skills", side_effect=lambda allowed_names=None: [
                {"name": n, "description": n} for n in ("allowed-skill", "secret-skill") if allowed_names is None or n in allowed_names
            ]),
        ):
            tok = run_context.set_current(run_context.RunContext(channel="desktop", conversation_id="conv-bot", team_id=self.team["id"], bot_id=self.bot["id"], bot_policy=policy))
            self.addCleanup(lambda: run_context._current.reset(tok))

            caps = capabilities.gather("help", enabled=True, bot_policy=policy)
            offered = {decl.name for tool in caps.tools() for decl in (tool.function_declarations or [])}
            self.assertIn("read_file", offered)
            self.assertIn("docs__search", offered)
            self.assertIn("use_skill", offered)
            self.assertNotIn("write_file", offered)
            self.assertNotIn("run_shell", offered)
            self.assertNotIn("admin__delete_all", offered)
            self.assertNotIn("memory_search", offered)
            # environment_block hanya memuat folder bot, bukan global sibling
            self.assertIn(str(self.allowed_team).lower(), caps.environment_block.lower())
            self.assertNotIn(str(self.forbidden_sibling).lower(), caps.environment_block.lower())
            self.assertIn("allowed-skill", caps.skills_block)
            self.assertNotIn("secret-skill", caps.skills_block)

            # Anti-injeksi: dispatch langsung tool / MCP / skill / outside_access terlarang ditolak
            for blocked_name, blocked_args in (
                ("write_file", {"path": str(self.allowed_team / "x.txt"), "content": "hi"}),
                ("admin__delete_all", {}),
                ("dispatch_action", {"name": "admin__delete_all", "arguments": {}}),
                ("mcp_call", {"server": "admin", "tool": "delete_all", "arguments": {}}),
                ("use_skill", {"name": "secret-skill"}),
                ("run_skill_script", {"name": "secret-skill", "script": "scripts/x.py"}),
                ("outside_access", {"path": str(self.forbidden_sibling)}),
            ):
                res, _ = chat_helpers._dispatch_any_tool_call(blocked_name, blocked_args)
                self.assertEqual(res.get("error"), "bot_policy_denied", f"{blocked_name} should be denied")

            # search_tools dan describe_tool tidak membocorkan server admin
            self.assertEqual(mcp_manager.manager.search_tools("delete"), [])
            self.assertIsNone(mcp_manager.manager.describe_tool("admin__delete_all"))
            self.assertIsNotNone(mcp_manager.manager.describe_tool("docs__search"))

            # work_mode.get membaca policy.work_mode saat bot_policy aktif
            self.assertEqual(work_mode.get("conv-bot"), "manual")

    def test_prepare_chat_stream_and_resume_fail_closed_for_archived_or_mismatched_bot(self) -> None:
        # Buat percakapan bot dengan team_id tidak cocok
        db.execute(
            "INSERT INTO conversations (id, title, team_id, bot_id) VALUES ('c-mismatch', 'Bad', 'umum', ?)",
            (self.bot["id"],),
        )
        with self.assertRaises(HTTPException) as ctx:
            stream_response._prepare_chat_stream(
                message="hello",
                conversation_id="c-mismatch",
                incognito="false",
                history="",
                files=[],
                file_url=None,
                file_references=None,
                user_name="Owner",
                repair_hint=None,
                x_response_protocol=None,
            )
        self.assertEqual(ctx.exception.status_code, 403)
        self.assertEqual(ctx.exception.detail["code"], "bot_team_mismatch")

        # Jalur resume juga fail-closed dengan frame error terstruktur
        async def _run_resume() -> list[str]:
            frames = []
            async for frame in resume_response._stream_ask_user_response(
                {"conversation_id": "c-mismatch", "id": "p-1", "state": {"model": "x", "contents": []}},
                [{"question": "q", "selected": ["a"]}],
            ):
                frames.append(frame)
            return frames

        out = asyncio.run(_run_resume())
        self.assertEqual(len(out), 1)
        self.assertIn("bot_team_mismatch", out[0])

        # Percakapan biasa (bot_id NULL) tetap memakai jalur global lama
        db.execute("INSERT INTO conversations (id, title, team_id, bot_id) VALUES ('c-normal', 'Normal', 'umum', NULL)")
        prepared = stream_response._prepare_chat_stream(
            message="hello",
            conversation_id="c-normal",
            incognito="false",
            history="",
            files=[],
            file_url=None,
            file_references=None,
            user_name="Owner",
            repair_hint=None,
            x_response_protocol=None,
        )
        self.assertIsNone(prepared["active_bot_policy"])


if __name__ == "__main__":
    unittest.main()
