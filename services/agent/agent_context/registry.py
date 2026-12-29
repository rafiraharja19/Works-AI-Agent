"""Katalog tunggal (31e.8a, §4.6): tool sesuai kebutuhan, tool MCP, skill, dan panduan.

Katalog tidak punya aturan izin sendiri. Ia diturunkan dari daftar tool yang benar-benar ditawarkan (sudah disaring Bot, profil subagen,
mode Plan, kanal, dan sakelar); hanya pintu katalog MCP malas yang diurai lagi, lewat penyaring Plan dan Bot yang sama.
Tidak ada panggilan ke server MCP: yang dibaca hanya registri tool yang sedang tersambung.
Modul ini pemakai paling atas: modul yang diimpornya tidak boleh mengimpornya balik (lingkaran impor, ``test_import_cycles``).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import AbstractSet, Any, Iterable, Optional

import bot_policy
import mcp_manager
import plan_mode
import plugin_store
import run_context
import skills_store
import tool_registry
import tools_open
from agent_context import loader
from bot_memory import neutralize

MAX_SUMMARY = 240


@dataclass(frozen=True)
class Entry:
    name: str
    summary: str
    origin: str  # "works" | "mcp" | "skill"
    kind: str  # "tool" | "skill" | "guide"
    permission: str  # nama tool yang diperiksa penjaga sebelum entri ini dipakai
    server: str = ""  # nama server MCP
    plugin: str = ""  # plugin asal skill atau server
    keywords: str = ""  # kata kunci pencarian (Indonesia dan Inggris), hanya milik Works

    @property
    def third_party(self) -> bool:
        """Ringkasan ini data pihak lain (MCP, skill, plugin), bukan instruksi."""
        return self.origin != "works"


def _line(text: Any) -> str:
    return " ".join(str(text or "").split())[:MAX_SUMMARY]


def _declarations(tools: Iterable[Any]) -> dict[str, Any]:
    return {d.name: d for tool in tools if tool for d in getattr(tool, "function_declarations", None) or []}


def _behind_mcp_door() -> dict[str, Any]:
    """Semua tool MCP tersambung, disaring seperti bila ditawarkan satu per satu (mode Plan, kebijakan Bot)."""
    tools = plan_mode.filter_tools([tool for tool in [mcp_manager.manager.full_tool()] if tool], run_context.current().conversation_id)
    policy = bot_policy.active_policy()
    return _declarations(tools if policy is None else bot_policy.filter_tool_objects(tools, policy))


def reachable(tools: Iterable[Any]) -> dict[str, Any]:
    """Deklarasi yang boleh dijalankan ``use_tool``: yang ditawarkan giliran ini plus MCP di balik pintu malas."""
    declarations = _declarations(tools)
    if declarations.keys() & mcp_manager.META_TOOL_NAMES:
        return {**_behind_mcp_door(), **declarations}
    return declarations


def _mcp_entries(declarations: dict[str, Any], plugins: list[dict[str, Any]]) -> list[Entry]:
    meta = mcp_manager.META_TOOL_NAMES
    if declarations.keys() & meta:  # katalog malas; subagen tidak pernah punya pintu ini
        reachable = _behind_mcp_door()
    else:
        connected = mcp_manager.manager.tool_names() - meta
        reachable = {name: d for name, d in declarations.items() if name in connected}
    entries = []
    for name, declaration in reachable.items():
        info = mcp_manager.manager.classify(name)
        if info is None:  # server putus sejak daftar disusun
            continue
        server = info["server"]
        plugin = next((p["name"] for p in plugins if server in p["installed_servers"]), "")
        summary = str(declaration.description or "").removeprefix(f"[MCP:{server}]")
        entries.append(Entry(name, _line(neutralize(summary)), "mcp", "tool", name, server=server, plugin=plugin))
    return entries


def _skill_entries(skill_names: Optional[AbstractSet[str]]) -> list[Entry]:
    policy = bot_policy.active_policy()
    rows = skills_store.model_visible_skills(allowed_names=None if policy is None else policy.allowed_skills)
    entries = []
    for row in rows:
        if skill_names is not None and row["name"] not in skill_names:
            continue
        origin = str(row.get("origin") or "")
        plugin = origin.removeprefix("plugin:").partition("@")[0] if origin.startswith("plugin:") else ""
        entries.append(Entry(row["name"], _line(neutralize(row["description"])), "skill", "skill", "use_skill", plugin=plugin))
    return entries


def build(offered: Iterable[Any], *, skill_names: Optional[AbstractSet[str]] = None) -> list[Entry]:
    """Katalog giliran berjalan. Panggil di dalam ``run_context`` giliran itu dengan ``Tool`` yang ditawarkan kepada model.

    ``skill_names``: batas tambahan subagen yang hanya dipinjami ``use_skill`` untuk skill profilnya.
    """

    declarations = _declarations(offered)
    entries = []
    for name, declaration in declarations.items():
        row = tool_registry.TOOLS.get("render_*" if name in tool_registry.RENDER_TOOL_NAMES else name)
        if row is not None and not row.core and "mcp_meta" not in row.marks.split():
            entries.append(Entry(name, _line(declaration.description), "works", "tool", name, keywords=row.keywords))
    entries += _mcp_entries(declarations, plugin_store.list_plugins())
    if "use_skill" in declarations:
        entries += _skill_entries(skill_names)
    if "open" in declarations:
        for feature in tools_open.available(declarations, run_context.current().channel):
            rule = loader.RULES[f"guides/{feature}"]
            entries.append(Entry(feature, rule.summary, "works", "guide", "open", keywords=" ".join(rule.keywords)))
    return entries
