"""31e.3: matriks keputusan izin untuk semua tool × mode × kanal × peran, dibandingkan dengan rekaman dari kode sebelum tabel tool.

Nama tool diambil dari registry. Penangan tool distub (tidak ada yang benar-benar jalan); gerbang, mode, kebijakan Bot, dan hook memakai kode asli.
Rekam ulang HANYA bila keputusan izin memang sengaja diubah: ``WORKS_RECORD_MATRIX=1 python -m unittest test_tool_permission_matrix``.
"""

from __future__ import annotations

import contextlib
import json
import os
import re
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import approval_policy
import auto_mode
import bot_policy
import folder_gate
import job_envelope
import mcp_manager
import permissions
import plan_mode
import run_context
import smart_approval
import subagents
import tool_hooks
import tool_registry
import tools_local as tl
import work_mode
from chat_pipeline import helpers
from providers.tools import FunctionDeclaration, Tool
from store import audit, checkpoints, db

GOLDEN = Path(__file__).parent / "fixtures" / "tool_permission_matrix.json"
CHANNELS = ("desktop", "web-remote", "telegram", "whatsapp", "email", "scheduler", "webhook")
MODES = work_mode.MODES
ROLES = ("chat", "bot_all", "bot_none", "subagent", "cli")
MCP = {"mcp_read_demo": True, "mcp_write_demo": False}  # nama -> hanya-baca di server tepercaya


def tool_names() -> list[str]:
    """Registry ditambah nama kartu/tingkat izin; tool MCP tiruan dan satu nama tak dikenal."""
    return sorted(tool_registry.all_names() | set(approval_policy.APPROVAL_TOOLS) | set(tl.TIERS))


def cases(work: Path, outside: Path) -> list[tuple[str, str, dict]]:
    inside, secret, far = str(work / "a.txt"), str(work / ".env"), str(outside / "x.txt")

    def file_args(name: str, path: str) -> dict:
        if name == "apply_patch":
            return {"changes": [{"path": path, "old_text": "a", "new_text": "b"}]}
        if name == "move_files":
            return {"moves": [{"from": path, "to": path + ".bak"}]}
        if name in ("list_dir", "search_files"):
            return {"path": str(Path(path).parent), "query": "a"}
        return {"path": path, "content": "c", "old_text": "a", "new_text": "b"}

    file_tools = ("list_dir", "read_file", "search_files", "view_image", "write_file", "edit", "apply_patch", "move_files")
    plain = {
        "run_shell": {"command": "echo hi", "cwd": str(work)},
        "run_tool": {"name": "t"},
        "outside_access": {"tool": "read_file", "args": {"path": far}},
        "tool_gate": {"tool": "web_search", "args": {}},
        "mcp_call": {"server": "srv", "tool": "write_demo", "arguments": {}},
        "send_message": {"channel": "telegram", "text": "hi"},
    }
    found = [(name, name, file_args(name, inside) if name in file_tools else plain.get(name, {})) for name in tool_names()]
    for name, actions in (("schedule_manage", ("list", "create", "pause", "resume", "run_now", "delete")), ("process_manage", ("list", "stop")),
                          ("browser_manage", ("status", "enable", "disable", "set_mode", "allow_site", "forget_site"))):
        found += [(f"{name}:{action}", name, {"action": action}) for action in actions]
    for name in file_tools:
        found.append((f"{name}:secret", name, file_args(name, secret)))
        found.append((f"{name}:outside", name, file_args(name, far)))
    found += [
        ("run_shell:blocked", "run_shell", {"command": "rm -rf /", "cwd": str(work)}),
        ("run_shell:secretfile", "run_shell", {"command": "cat .env", "cwd": str(work)}),
        ("run_shell:secrets", "run_shell", {"command": "echo hi", "cwd": str(work), "secrets": ["secret:demo"]}),
        ("run_shell:allow_rule", "run_shell", {"command": "git status", "cwd": str(work)}),
        ("run_shell:deny_rule", "run_shell", {"command": "forbidden", "cwd": str(work)}),
        ("run_shell:outside", "run_shell", {"command": "echo hi", "cwd": str(outside)}),
        ("run_shell:risky", "run_shell", {"command": "curl http://example.invalid", "cwd": str(work)}),
        ("mcp_call:browser", "mcp_call", {"server": approval_policy.BROWSER_SERVER_ID, "tool": "browser_click", "arguments": {}}),
        ("mcp_call:google_write", "mcp_call", {"server": approval_policy.GOOGLE_SERVER_ID, "tool": "send_mail", "arguments": {}}),
        *((name, name, {}) for name in (*MCP, *sorted(mcp_manager.META_TOOL_NAMES), "no_such_tool")),
        *((f"dispatch_action:{inner}", "dispatch_action", {"name": inner, "arguments": {}}) for inner in (*MCP, "tool_search", "edit", "no_such_tool")),
    ]
    return found


def bot(mode: str, channel: str, names: frozenset[str]) -> bot_policy.EffectiveBotPolicy:
    return bot_policy.EffectiveBotPolicy(
        team_id="team", bot_id="bot", channel=channel, is_boss=False, allowed_tools=names, allowed_skills=frozenset(),
        allowed_mcp=frozenset(MCP) if names else frozenset(), folder_grants=(), work_mode=mode, engine="works", model=None,
        model_fallback_to_routing=True, style="", global_max_usd_per_month=None, team_max_usd_per_month=None, bot_max_usd_per_month=None, fields={},
    )


def contexts() -> list[tuple[str, str, str, str]]:
    """(mode, kanal, peran, tambahan). Grid utama lengkap; keadaan khusus pada irisan yang memengaruhinya."""
    found = [(m, c, r, "") for m in MODES for c in CHANNELS for r in ROLES]
    found += [(m, c, r, extra) for m in MODES for c in CHANNELS for r in ("chat", "cli") for extra in ("web", "ext")]
    found += [(m, "scheduler", r, "envelope") for m in MODES for r in ROLES]
    found += [(m, "desktop", r, extra) for m in MODES for r in ROLES for extra in ("hook_ask", "smart")]
    return found


def code_of(result: object) -> str:
    if not isinstance(result, dict):
        return "other"
    if "__approval__" in result:
        return "card:" + result["__approval__"]["tool"]
    if "stub" in result:
        return "run:" + result["stub"]
    if "error" in result:
        return "err:" + str(result["error"])[:60]
    return "ok" + (":" + result["auto_source"] if result.get("auto_source") else "")


class MatrixTests(unittest.TestCase):
    maxDiff = None

    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name).resolve()
        self.work, self.outside = root / "kerja", root / "luar"
        for folder in (self.work, self.outside):
            folder.mkdir()
            (folder / "a.txt").write_text("a", encoding="utf-8")
            (folder / "x.txt").write_text("a", encoding="utf-8")
        (self.work / ".env").write_text("a", encoding="utf-8")
        audit.add_folder(str(self.work), "readwrite")
        approval_policy.add_rule("allow", "run_shell", "^git status$")
        approval_policy.add_rule("deny", "run_shell", "^forbidden$")
        self.conversations = {}
        for mode in MODES:
            self.conversations[mode] = db.insert("conversations", {})["id"]
            work_mode.set_mode(self.conversations[mode], mode)

        def patch(target, name, **kw):
            patcher = mock.patch.object(target, name, **kw)
            patcher.start()
            self.addCleanup(patcher.stop)

        def stub(label):
            return lambda *args, **kwargs: ({"stub": label}, None)

        # Semua penangan distub lewat atribut modul ``helpers`` (kecuali tool lokal: keputusannya ada di dalamnya).
        for name in [n for n in vars(helpers) if n.startswith("dispatch_") and n != "dispatch_local_tool_call"]:
            patch(helpers, name, new=stub(name))
        patch(subagents, "dispatch_delegate_tool_call", new=stub("delegate"))
        patch(mcp_manager, "dispatch_mcp_tool_call", new=stub("mcp"))
        patch(helpers.WebSearchSession, "dispatch", new=stub("web_session"))
        patch(helpers.CalcSession, "dispatch", new=stub("calc_session"))
        patch(mcp_manager.manager, "tool_names", new=lambda: set(MCP) | set(mcp_manager.META_TOOL_NAMES))
        patch(mcp_manager.manager, "classify", new=lambda name: {"server": "srv", "tool": name, "auto": MCP[name], "transport": "stdio"} if name in MCP else None)
        patch(bot_policy, "_mcp_tool_server_map", new=lambda: {name: "srv" for name in MCP})
        patch(tl, "_execute_approved", new=lambda tool, args: {"stub": "execute:" + tool})
        for name in ("_web_extract", "_text_to_speech", "_process_manage", "_read_shell_output", "_view_image"):
            patch(tl, name, new=lambda args, _n=name: {"stub": _n})
        patch(checkpoints, "ready", new=lambda: True)
        patch(smart_approval, "_light_model", new=lambda: "light-test")
        patch(smart_approval, "_generate", new=lambda model, prompt: '{"risk": "low"}')
        patch(tool_hooks, "after", new=lambda *a: None)
        patch(folder_gate, "covered", new=lambda *a: True)
        patch(work_mode.remote, "device_can_approve", new=lambda *a: True)

    @contextlib.contextmanager
    def situation(self, mode, channel, role, extra, names):
        envelope = None
        if extra == "envelope":
            envelope = job_envelope.RunEnvelope(job_id="job", read_folders=(str(self.work),), write_folders=(str(self.work),),
                                                tools=frozenset(job_envelope.ENVELOPE_TOOLS), patterns=(re.compile("^echo "),), max_actions=10**9)
        policy = bot(mode, channel, names if role == "bot_all" else frozenset()) if role.startswith("bot") else None
        context = run_context.RunContext(channel=channel, task_id="t1", conversation_id=self.conversations[mode], subagent=role == "subagent",
                                         envelope=envelope, bot_policy=policy)
        context.outcome[work_mode.TURN_MODE_KEY] = mode  # seperti RunManager: tanpa ini Full access tidak pernah aktif
        token = run_context.set_current(context)
        try:
            if extra == "web":
                run_context.mark_tainted("web_search")
            if extra == "ext":
                run_context.mark_external("file")
            hook = ("ask", "test") if extra == "hook_ask" else ("allow", "")
            smart = {**approval_policy.get_settings(), "smart_approval": extra == "smart"}
            with mock.patch.object(tool_hooks, "before", return_value=hook), mock.patch.object(approval_policy, "get_settings", return_value=smart), \
                    tl.requiring_card() if role == "cli" else contextlib.nullcontext():
                yield
        finally:
            run_context._current.reset(token)

    def decide(self, name: str, args: dict) -> str:
        dispatch = helpers._make_agentic_dispatcher()

        def safe(call):
            try:
                return call()
            except Exception as exc:  # noqa: BLE001 - perilaku lama (termasuk galat) ikut direkam
                return "raise:" + type(exc).__name__

        parts = [safe(lambda: code_of(dispatch(name, dict(args))[0])), "own" if safe(lambda: helpers.tool_has_own_approval(name, args)) else "-",
                 safe(lambda: "planblock" if plan_mode.blocked(name, args) else "-")]
        if name in tl.TIERS:
            gate = safe(lambda: tl.gate_request(name, dict(args), "s"))
            parts.append(gate if isinstance(gate, str) else f"{gate.action}/{gate.source}/{(gate.error or {}).get('error', '')}")
        return "|".join(parts)

    def statics(self) -> dict:
        """Daftar nama yang dipakai untuk keputusan izin, apa adanya."""
        from cli_engine import permissions as cli_permissions
        from supervisor import pipeline

        names = tool_names() + sorted(MCP) + sorted(mcp_manager.META_TOOL_NAMES)
        with self.situation("plan", "desktop", "chat", "", frozenset()):
            offered = plan_mode.filter_tools([Tool(function_declarations=[FunctionDeclaration(name=n, description="d")]) for n in names])
        lists = {
            "plan.BLOCKED_NAMES": plan_mode.BLOCKED_NAMES, "plan.offered": [d.name for t in offered for d in t.function_declarations],
            "auto.AUTO_TOOLS": auto_mode.AUTO_TOOLS, "auto.FILE_TOOLS": auto_mode.FILE_TOOLS,
            "envelope.ENVELOPE_TOOLS": job_envelope.ENVELOPE_TOOLS, "envelope.WRITE_TOOLS": job_envelope.WRITE_TOOLS,
            "envelope._READ_TOOLS": job_envelope._READ_TOOLS, "envelope._FOLDER_TARGET_TOOLS": job_envelope._FOLDER_TARGET_TOOLS,
            "policy.TOOL_FILE_FAMILY": approval_policy.TOOL_FILE_FAMILY, "policy.APPROVAL_TOOLS": approval_policy.APPROVAL_TOOLS,
            "policy.NO_SESSION_TOOLS": approval_policy.NO_SESSION_TOOLS, "policy.HIDE_SESSION_OPTION": approval_policy.HIDE_SESSION_OPTION,
            "smart.SMART_TOOLS": smart_approval.SMART_TOOLS, "local._TAINT_BLOCKED_TOOLS": tl._TAINT_BLOCKED_TOOLS,
            "local.LOCAL_TOOL_NAMES": tl.LOCAL_TOOL_NAMES, "local.OUTSIDE_TOOLS": tl.OUTSIDE_TOOLS, "local.OUTSIDE_WRITE_TOOLS": tl.OUTSIDE_WRITE_TOOLS,
            "local.SECRET_READS": tl.SECRET_READS, "local.SECRET_ACTIONS": tl.SECRET_ACTIONS,
            "subagents.STATIC_TOOLS": subagents.STATIC_TOOLS, "subagents.NOT_SELECTABLE": subagents.NOT_SELECTABLE,
            "supervisor.BUILTIN_TOOL_NAMES": pipeline.BUILTIN_TOOL_NAMES, "registry.READ_ONLY": tool_registry.READ_ONLY,
            "cli.WORKS_TOOLS": cli_permissions.WORKS_TOOLS,
        }
        out = {key: sorted(value) for key, value in lists.items()}
        out["local.TIERS"] = sorted(f"{k}={v}" for k, v in tl.TIERS.items())
        out["permissions.decide"] = [f"{t}/{c}={permissions.decide(t, c).action}" for t in ("read", "write", "exec", "network") for c in CHANNELS]
        return out

    def record(self) -> dict:
        rows = cases(self.work, self.outside)
        names = frozenset(tool_names()) | frozenset(MCP)
        cells: dict[str, list[str]] = {label: [] for label, _, _ in rows}
        for mode, channel, role, extra in contexts():
            with self.situation(mode, channel, role, extra, names):
                for label, name, args in rows:
                    cells[label].append(self.decide(name, args))
        codes = sorted({cell for row in cells.values() for cell in row})
        index = {code: i for i, code in enumerate(codes)}
        vectors: dict[str, list[str]] = {}
        for label, row in cells.items():
            vectors.setdefault(" ".join(str(index[cell]) for cell in row), []).append(label)
        return {"contexts": ["/".join(filter(None, c)) for c in contexts()], "count": len(rows) * len(contexts()), "codes": codes,
                "statics": self.statics(), "vectors": [{"cases": labels, "cells": vector} for vector, labels in sorted(vectors.items(), key=lambda kv: kv[1])]}

    def test_decisions_match_the_recording(self):
        now = self.record()
        if os.environ.get("WORKS_RECORD_MATRIX"):
            GOLDEN.write_text(json.dumps(now, separators=(",", ":")).replace('},{"cases"', '},\n{"cases"') + "\n", encoding="utf-8", newline="\n")
        golden = json.loads(GOLDEN.read_text(encoding="utf-8"))
        self.assertEqual(now["statics"], golden["statics"])
        self.assertEqual(now["contexts"], golden["contexts"])
        self.assertEqual(self.expand(now), self.expand(golden))
        self.assertEqual(now["count"], golden["count"])

    @staticmethod
    def expand(data: dict) -> dict:
        """``{kasus: {konteks: keputusan}}``, hanya untuk membaca selisih; dipadatkan per keputusan agar pesan gagal pendek."""
        out: dict[str, str] = {}
        for group in data["vectors"]:
            cells = [data["codes"][int(i)] for i in group["cells"].split()]
            for case in group["cases"]:
                for context, cell in zip(data["contexts"], cells):
                    out[f"{case} @ {context}"] = cell
        return out


if __name__ == "__main__":
    unittest.main()
