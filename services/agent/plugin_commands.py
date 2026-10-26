"""Slash command dari plugin (15.8-f): ``/<plugin>:<command> argumen`` diperluas menjadi prompt dari ``commands/<command>.md``. Tidak ada eksekusi: hasilnya hanya teks pesan pengguna."""

from __future__ import annotations

import re
from typing import Any, Optional

import plugin_extras
import plugin_store

CALL_RE = re.compile(r"^/([a-z0-9][a-z0-9-]{0,14}):([a-z0-9][a-z0-9-]{0,31})(?:\s+(.*))?$", re.DOTALL)
MAX_ARGUMENT_CHARS = 4000


def list_commands() -> list[dict[str, Any]]:
    """Command semua plugin terpasang: ``[{plugin, name, command, description, argument_hint}]``."""
    out: list[dict[str, Any]] = []
    for plugin in plugin_store.list_plugins():
        live = plugin_store.plugins_dir() / plugin["name"]
        for command in plugin_extras.read_commands(live):
            out.append({"plugin": plugin["name"], "name": command["name"], "command": f"/{plugin['name']}:{command['name']}", "description": command["description"], "argument_hint": command["argument_hint"]})
    return out


def expand(text: str) -> Optional[dict[str, str]]:
    """``{command, prompt}`` bila ``text`` memanggil command plugin terpasang; None bila bukan (pesan dikirim apa adanya)."""
    match = CALL_RE.match((text or "").strip())
    if not match:
        return None
    plugin, name, arguments = match.group(1), match.group(2), (match.group(3) or "")[:MAX_ARGUMENT_CHARS]
    if plugin_store.get(plugin) is None:
        return None
    live = plugin_store.plugins_dir() / plugin
    for command in plugin_extras.read_commands(live):
        if command["name"] == name:
            return {"command": f"/{plugin}:{name}", "prompt": plugin_extras.expand(command["body"], arguments)}
    return None
