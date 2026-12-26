"""Semat memori (31e.9c): yang disemat selalu dikirim ke model. Hanya fungsi store; agent tidak punya tool untuk menyemat."""

from __future__ import annotations

import hashlib

from store import db


def line_key(line: str) -> str:
    """Kunci satu baris MEMORY Bot atau catatan Team. Baris yang disunting mendapat kunci lain."""
    return hashlib.sha256(" ".join(line.split()).encode("utf-8")).hexdigest()


def pin(scope_kind: str, scope_id: str, item_key: str) -> None:
    """``("global", "", id memori)``, ``("bot", bot_id, line_key)``, atau ``("team", team_id, line_key)``."""
    db.execute("INSERT OR IGNORE INTO memory_pins (scope_kind, scope_id, item_key) VALUES (?, ?, ?)", (scope_kind, scope_id, item_key))


def unpin(scope_kind: str, scope_id: str, item_key: str) -> None:
    db.execute("DELETE FROM memory_pins WHERE scope_kind = ? AND scope_id = ? AND item_key = ?", (scope_kind, scope_id, item_key))


def keys(scope_kind: str, scope_id: str) -> set[str]:
    return {row["item_key"] for row in db.rows("SELECT item_key FROM memory_pins WHERE scope_kind = ? AND scope_id = ?", (scope_kind, scope_id))}
