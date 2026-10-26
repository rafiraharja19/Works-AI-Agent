"""Tool ``plugins_list`` (15.8-f): daftar plugin terpasang beserta komponennya. Hanya baca; tanpa jalur berkas, tanpa isi skrip, tanpa konfigurasi server."""

from __future__ import annotations

from typing import Any

import run_context
import untrusted
from providers.tools import FunctionDeclaration, Tool
from store import db

PLUGINS_LIST = FunctionDeclaration(
    name="plugins_list",
    description="Daftar plugin yang terpasang di Works: nama, versi, deskripsi, serta skill, server MCP, slash command (/plugin:perintah), dan jumlah hook-nya. Hanya untuk melihat; tidak memasang atau mengubah apa pun.",
    parameters={"type": "OBJECT", "properties": {}},
)
PLUGINS_TOOL = Tool(function_declarations=[PLUGINS_LIST])
PLUGINS_TOOL_NAMES = {"plugins_list"}


def available() -> bool:
    try:
        return bool(db.scalar("SELECT count(*) FROM plugins"))
    except Exception:  # noqa: BLE001
        return False


def dispatch_plugins_tool_call(name: str, args: dict[str, Any]) -> tuple[dict[str, Any], None]:
    if name != "plugins_list":
        return {"error": "unknown_tool", "message": f"Unknown tool: {name}"}, None
    if run_context.current().subagent:
        return {"error": "not_available", "message": "Subagents cannot list plugins."}, None
    import plugin_commands
    import plugin_store

    commands: dict[str, list[str]] = {}
    for item in plugin_commands.list_commands():
        commands.setdefault(item["plugin"], []).append(item["command"])
    plugins = []
    for plugin in plugin_store.list_plugins():
        hooks = db.rows("SELECT enabled FROM tool_hooks WHERE plugin = ?", (plugin["name"],))
        plugins.append({
            "name": plugin["name"],
            "version": plugin["version"],
            "description": plugin["description"],
            "skills": list(plugin["installed_skills"]),
            "mcp_servers": list(plugin["installed_servers"]),
            "commands": commands.get(plugin["name"], []),
            "hooks": {"total": len(hooks), "enabled": sum(1 for row in hooks if row["enabled"])},
        })
    return untrusted.mark({"plugins": plugins}, "plugins"), None  # deskripsi berasal dari pembuat plugin
