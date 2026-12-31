"""Aturan tetap untuk agen di luar prompt chat: berkas peran + protokol yang diikutinya.

``standing_rules``: subagen; 39.2b (worker) dan 39.5c (Boss) memakai fungsi yang sama. ``engine_rules``: mesin CLI di chat (37.4b); kanal
pengirimannya milik adapter (Claude: ``append`` preset ``claude_code``).
"""

from __future__ import annotations

from typing import Sequence

import tool_registry

from agent_context.loader import render, text

_PROTOCOLS = {
    "bot": ("ask-owner",),
    "boss": ("handoff", "ask-owner"),
    "worker": ("report", "ask-owner"),
    "external-agent": ("report", "ask-owner"),
    "subagent": ("report",),  # subagen tidak bisa bertanya ke pemilik
}


def standing_rules(role: str, **values: object) -> str:
    """``values`` = isian berkas peran (``bot_name``, ``team_name`` untuk bot dan boss)."""
    return "\n\n".join([render(f"roles/{role}", **values), *(text(f"protocols/{name}") for name in _PROTOCOLS[role])])


def engine_rules(tool_names: Sequence[str]) -> str:
    """Blok untuk mesin CLI. ``tool_names`` = tool Works yang benar-benar ditawarkan ke sesi itu; blok tidak menyebut yang lain.

    Isinya hanya teks tetap dari ``rules/transport`` dan nama tool: tidak ada isi percakapan, memori, jalur, atau token.
    """
    parts = [text("transport/engine-base")]
    if tool_names:
        parts.append(f"{text('transport/engine-tools')} {', '.join(f'mcp__works__{name}' for name in tool_names)}.")
    if any(row.handler == "memory" for name, row in tool_registry.TOOLS.items() if name in tool_names):
        parts.append(text("transport/engine-memory"))
    if "use_skill" in tool_names:
        parts.append(text("transport/engine-skills"))
    return "\n\n".join(parts)
