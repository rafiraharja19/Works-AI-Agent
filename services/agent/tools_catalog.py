"""Layar Tools (15.8-g): satu daftar untuk semua tool (bawaan, server MCP, buatan agent/pemilik) dengan tingkat izin dan status, plus pengajuan tool dari form.

Tool dari form memakai jalur ``create_tool`` yang SAMA dengan tool buatan agent (``tool_authoring._submit``): kuota, deteksi tool mirip, antrean ``skill_requests``, gerbang
deterministik, tes di kontainer, penilai, lalu kartu persetujuan dengan izin manifest dan versi terhash. Tidak ada jalur pintas untuk pemilik: pengajuan dari form tetap menunggu
persetujuan di Knowledge > Tools.
"""

from __future__ import annotations

from typing import Any

import mcp_manager
import subagents
import tool_authoring
from store import audit, db

BUILTIN_DESCRIPTIONS = {
    "web_search": "Search the web and images.",
    "calculate": "Exact arithmetic.",
    "read_file": "Read a text file in an allowed folder.",
    "list_dir": "List an allowed folder.",
    "search_files": "Search files by name or content in allowed folders.",
    "memory_search": "Search long-term memory.",
    "session_search": "Search past conversations.",
    "memory_save": "Save a memory (audited, at most 5 per task).",
    "use_skill": "Load an approved skill's instructions.",
    "write_file": "Write a file (always asks you first).",
    "edit": "Replace text in a file (always asks you first).",
    "apply_patch": "Apply several text replacements across files (always asks you first).",
    "run_shell": "Run a shell command (always asks you first).",
}
FORM_FIELDS = ("name", "description", "code", "tests", "functions", "requirements", "network", "env", "mounts", "memory_mb", "timeout_seconds")


class ToolFormError(ValueError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


def list_all() -> dict[str, Any]:
    """``{items, counts}``; tiap item: name, source (builtin|mcp|authored), tier, approval, status, description, detail."""
    items: list[dict[str, Any]] = []
    for entry in subagents.catalog():
        if entry["source"] == "builtin":
            items.append({"name": entry["name"], "source": "builtin", "tier": entry.get("tier"), "approval": bool(entry.get("approval")), "status": "available", "description": BUILTIN_DESCRIPTIONS.get(entry["name"], ""), "detail": ""})
        elif entry["source"] == "mcp":
            info = mcp_manager.manager.classify(entry["name"]) or {}
            items.append({"name": entry["name"], "source": "mcp", "tier": entry.get("tier"), "approval": bool(entry.get("approval")), "status": "available", "description": "", "detail": f"MCP server {info.get('server', '')}".strip()})
    for tool in db.rows("SELECT name FROM registry_items WHERE kind = 'tool' ORDER BY name"):  # supervisor/ tidak boleh diimpor di luar router pemiliknya: baca tabelnya langsung
        versions = db.rows("SELECT version, status FROM registry_versions WHERE name = ? ORDER BY version DESC", (tool["name"],))
        active = next((v for v in versions if v["status"] == "aktif"), None)  # status registry memakai istilah Indonesia: aktif, kandidat, diganti, ditarik, ditolak
        waiting = any(v["status"] == "kandidat" for v in versions)
        items.append({
            "name": tool["name"],
            "source": "authored",
            "tier": "exec",
            "approval": True,
            "status": "active" if active else ("waiting" if waiting else "inactive"),
            "description": "",
            "detail": f"Version {active['version']}" if active else "",
        })
    counts: dict[str, int] = {}
    for item in items:
        counts[item["source"]] = counts.get(item["source"], 0) + 1
    return {"items": items, "counts": counts}


def submit_from_form(form: dict[str, Any]) -> dict[str, Any]:
    """Ajukan tool baru lewat jalur ``create_tool``. Mengembalikan hasil pengajuan atau melempar ``ToolFormError`` dengan pesan dari gerbang yang sama."""
    args = {key: form[key] for key in FORM_FIELDS if form.get(key) not in (None, "", [])}
    result = tool_authoring._submit(args, "create")
    if result.get("error"):
        raise ToolFormError(str(result["error"]), str(result.get("message") or "The tool could not be submitted."))
    try:
        audit.record("tool_form", "admin", "asked", summary=f"ajukan tool {args.get('name')} dari form", detail={"request": result.get("request_id")}, actor="user")
    except Exception:  # noqa: BLE001
        pass
    return result
