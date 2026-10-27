"""Mode pengerjaan per percakapan: Manual / Plan / Auto (Fase 18.1, rancangan di docs/design/mode-pengerjaan.md).

Fase 18.1 hanya fondasi: penyimpanan, pewarisan mode terakhir, dan API. Penegakannya menyusul (Plan 18.2, Auto 18.4) di ``approval_policy.evaluate``.

* ``manual``: perilaku persetujuan yang sudah ada (bawaan).
* ``plan``: hanya meneliti dan menyusun rencana (penegakan 18.2).
* ``auto``: berjalan sendiri dalam batas yang jelas (penegakan 18.4).

Keputusan pemilik: percakapan baru memakai MODE TERAKHIR yang dipilih. ``auto`` tidak pernah diwarisi atau dipasang untuk kanal jauh (Telegram, web-remote) dan
tidak berlaku untuk incognito (tanpa baris percakapan): jatuh ke ``manual``.
"""

from __future__ import annotations

import json
from typing import Optional

from store import db

MODES = ("manual", "plan", "auto")
DEFAULT_MODE = "manual"
LAST_MODE_KEY = "last_work_mode"
REMOTE_CHANNELS = frozenset({"telegram", "web-remote"})


class WorkModeError(ValueError):
    pass


def valid(mode: object) -> bool:
    return isinstance(mode, str) and mode in MODES


def last_mode() -> str:
    """Mode yang terakhir dipilih pemilik di desktop (bawaan manual)."""
    row = db.row("SELECT value FROM app_settings WHERE key = ?", (LAST_MODE_KEY,))
    if row is None:
        return DEFAULT_MODE
    try:
        value = json.loads(row["value"]) if isinstance(row["value"], str) else row["value"]
    except ValueError:
        return DEFAULT_MODE
    return value if valid(value) else DEFAULT_MODE


def set_last_mode(mode: str) -> None:
    if not valid(mode):
        raise WorkModeError("Unknown mode.")
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (LAST_MODE_KEY, json.dumps(mode), db.now_iso()),
    )


def allowed_for_channel(mode: str, channel: str) -> bool:
    """Kanal jauh tidak boleh memakai Auto."""
    return not (mode == "auto" and channel in REMOTE_CHANNELS)


def get(conversation_id: Optional[str]) -> str:
    """Mode percakapan ini. Tanpa id (incognito, percakapan belum ada) atau nilai tak dikenal = manual."""
    if not conversation_id:
        return DEFAULT_MODE
    row = db.row("SELECT work_mode FROM conversations WHERE id = ?", (conversation_id,))
    mode = row["work_mode"] if row else None
    return mode if valid(mode) else DEFAULT_MODE


def set_mode(conversation_id: str, mode: str, *, channel: str = "desktop", remember: bool = True) -> Optional[str]:
    """Pasang mode percakapan. Mengembalikan mode sebelumnya (None bila percakapan tidak ada). ``remember`` = jadi mode terakhir untuk percakapan baru."""
    if not valid(mode):
        raise WorkModeError("Unknown mode.")
    if not allowed_for_channel(mode, channel):
        raise WorkModeError("Auto cannot be turned on from a remote channel. Use the desktop app.")
    row = db.row("SELECT work_mode FROM conversations WHERE id = ?", (conversation_id,))
    if row is None:
        return None
    db.execute("UPDATE conversations SET work_mode = ? WHERE id = ?", (mode, conversation_id))
    if remember and channel not in REMOTE_CHANNELS:
        set_last_mode(mode)
    return row["work_mode"] if valid(row["work_mode"]) else DEFAULT_MODE


def inherit_for_new(conversation_id: str, channel: str = "desktop") -> str:
    """Percakapan baru mewarisi mode terakhir. Kanal jauh selalu manual; Auto yang diwarisi di kanal jauh turun ke manual."""
    if channel in REMOTE_CHANNELS:
        return DEFAULT_MODE
    mode = last_mode()
    if mode != DEFAULT_MODE:
        db.execute("UPDATE conversations SET work_mode = ? WHERE id = ?", (mode, conversation_id))
    return mode
