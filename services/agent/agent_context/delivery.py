"""Aturan tetap untuk agen di luar prompt chat: berkas peran + protokol yang diikutinya.

Pemakai sekarang hanya subagen. 37.4b (mesin CLI), 39.2b (worker), dan 39.5c (Boss) memakai fungsi yang sama; pengiriman ke mesin CLI
(kanal per agen, catatan penerimaan) ditambahkan di 37.4b.
"""

from __future__ import annotations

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
