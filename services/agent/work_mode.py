"""Mode pengerjaan per percakapan: Manual / Plan / Auto (Fase 18.1, rancangan di docs/design/mode-pengerjaan.md).

Fase 18.1 hanya fondasi: penyimpanan, pewarisan mode terakhir, dan API. Penegakannya menyusul (Plan 18.2, Auto 18.4) di ``approval_policy.evaluate``.

* ``manual``: perilaku persetujuan yang sudah ada (bawaan).
* ``plan``: hanya meneliti dan menyusun rencana (penegakan 18.2).
* ``auto``: berjalan sendiri dalam batas yang jelas (penegakan 18.4).

Keputusan pemilik: percakapan baru memakai MODE TERAKHIR yang dipilih. ``auto`` tidak pernah diwarisi oleh kanal jauh (Telegram, web-remote) dan
tidak berlaku untuk incognito (tanpa baris percakapan): jatuh ke ``manual``. Keputusan pemilik 2026-10-29 (Fase 18.9): Telegram boleh MEMASANG Auto,
tetapi hanya lewat ``/mode auto`` yang dikonfirmasi dengan tombol, per percakapan; web-remote dan webhook tetap tidak.
"""

from __future__ import annotations

import json
from typing import Optional

import run_context
from store import db

MODES = ("manual", "plan", "auto")
DEFAULT_MODE = "manual"
LAST_MODE_KEY = "last_work_mode"
REMOTE_CHANNELS = frozenset({"telegram", "web-remote", "email", "whatsapp", "webhook"})  # satu daftar, dipakai juga bot_policy: tidak pernah Full access
AUTO_CHANNELS = frozenset({"desktop", "scheduler", "telegram"})  # desktop, job (dibuat pemilik), dan Telegram (18.9, lewat konfirmasi tombol); web-remote dan webhook tidak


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
    """Auto hanya untuk desktop, job terjadwal, dan Telegram; kanal lain tidak."""
    return not (mode == "auto" and channel not in AUTO_CHANNELS)


def get(conversation_id: Optional[str]) -> str:
    """Mode percakapan ini. Tanpa id (incognito, percakapan belum ada) atau nilai tak dikenal = manual. ``run_context.work_mode`` (jadwal) menimpa."""
    import bot_policy

    policy = bot_policy.active_policy()
    current = run_context.current()
    if policy is not None and (conversation_id is None or conversation_id == current.conversation_id):
        return policy.work_mode
    override = current.work_mode
    if valid(override):
        return override  # type: ignore[return-value]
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
        raise WorkModeError("Auto cannot be turned on from this channel. Use the desktop app or Telegram.")
    row = db.row("SELECT work_mode FROM conversations WHERE id = ?", (conversation_id,))
    if row is None:
        return None
    db.execute("UPDATE conversations SET work_mode = ? WHERE id = ?", (mode, conversation_id))
    if remember and channel not in REMOTE_CHANNELS:
        set_last_mode(mode)
    return row["work_mode"] if valid(row["work_mode"]) else DEFAULT_MODE


def apply_channel_policy(conversation_id: str, channel: str, mode: Optional[str] = None) -> str:
    """Mode percakapan baru menurut kanal: desktop mewarisi mode terakhir; job terjadwal memakai mode job; kanal lain selalu manual (Fase 18.5)."""
    if channel == "scheduler":
        chosen = mode if valid(mode) else DEFAULT_MODE
    elif channel == "desktop":
        chosen = mode if valid(mode) else last_mode()
    else:
        chosen = DEFAULT_MODE
    db.execute("UPDATE conversations SET work_mode = ? WHERE id = ?", (chosen, conversation_id))
    return chosen


def inherit_for_new(conversation_id: str, channel: str = "desktop") -> str:
    """Percakapan baru mewarisi mode terakhir. Kanal selain desktop selalu manual (Auto tidak diwarisi)."""
    if channel != "desktop":
        return DEFAULT_MODE
    mode = last_mode()
    if mode != DEFAULT_MODE:
        db.execute("UPDATE conversations SET work_mode = ? WHERE id = ?", (mode, conversation_id))
    return mode
