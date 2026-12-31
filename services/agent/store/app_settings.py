"""Pengaturan aplikasi umum (Fase 8-API-2). Saat ini: anggaran token per tugas (0 = tanpa batas)."""

from __future__ import annotations

import json
from typing import Any, Optional

from store import audit, db

DEFAULTS: dict[str, Any] = {"max_tokens_per_task": 0, "max_usd_per_month": None}
BOUNDS: dict[str, tuple[int, int]] = {"max_tokens_per_task": (0, 50_000_000)}
MAX_USD_PER_MONTH = 1_000_000  # batas atas wajar; None = tanpa batas. Belum ditegakkan, hanya ditampilkan (8.2c)


def get_settings() -> dict[str, Any]:
    settings = dict(DEFAULTS)
    for row in db.rows("SELECT key, value FROM app_settings"):
        if row["key"] in DEFAULTS:
            try:
                settings[row["key"]] = json.loads(row["value"]) if isinstance(row["value"], str) else row["value"]
            except ValueError:
                pass
    return settings


def update_settings(changes: dict[str, Any]) -> dict[str, Any]:
    clean: dict[str, Any] = {}
    for key, value in changes.items():
        if key not in DEFAULTS:
            raise ValueError(f"unknown setting: {key}")
        if key == "max_usd_per_month":
            if value is not None and (isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 <= value <= MAX_USD_PER_MONTH):
                raise ValueError(f"{key} must be null or a number from 0 to {MAX_USD_PER_MONTH}")
            clean[key] = value
            continue
        low, high = BOUNDS[key]
        if isinstance(value, bool) or not isinstance(value, int) or not low <= value <= high:
            raise ValueError(f"{key} must be an integer from {low} to {high}")
        clean[key] = value
    with db.transaction():
        for key, value in clean.items():
            db.execute(
                "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
                (key, json.dumps(value), db.now_iso()),
            )
    return get_settings()


def max_tokens_per_task() -> int:
    return int(get_settings()["max_tokens_per_task"] or 0)


OUTSIDE_ACCESS_KEY = "outside_access"


def outside_access_enabled() -> bool:
    """Akses di luar folder izin lewat kartu (Fase 16b). Bawaan: aktif bila kunci belum pernah disimpan (nilai yang pernah disimpan pengguna tidak diubah; 3.2). Terpisah dari ``get_settings`` agar kontrak anggaran tidak berubah."""
    row = db.row("SELECT value FROM app_settings WHERE key = ?", (OUTSIDE_ACCESS_KEY,))
    if row is None:
        return True
    try:
        value = json.loads(row["value"]) if isinstance(row["value"], str) else row["value"]
    except ValueError:
        return False  # baris rusak: tertutup, bukan terbuka (21.7-2b, G-15)
    if isinstance(value, bool):
        return value
    if isinstance(value, int) and value in (0, 1):  # set_outside_access menyimpan 1/0
        return bool(value)
    return False


def set_outside_access(enabled: bool) -> None:
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (OUTSIDE_ACCESS_KEY, json.dumps(1 if enabled else 0), db.now_iso()),
    )


CONTEXT_PROFILE_KEY = "ai.context_profile"  # 31e.11c2: di luar ``DEFAULTS``, hanya ditulis rute agent-instructions


def context_profile() -> str:
    row = db.row("SELECT value FROM app_settings WHERE key = ?", (CONTEXT_PROFILE_KEY,))
    return "lean" if row and row["value"] == json.dumps("lean") else "classic"


def set_context_profile(profile: str) -> None:
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (CONTEXT_PROFILE_KEY, json.dumps(profile), db.now_iso()),
    )


# --- percaya per folder (37.3) ------------------------------------------------------------------------------------------------------
# Tidak masuk ``DEFAULTS``/``UI_DEFAULTS``: rute pengaturan umum menolak kunci ini; hanya rute ``project-trust`` yang menulisnya.
TRUSTED_FOLDERS_KEY = "engine.trusted_folders"


def trusted_folders() -> dict[str, str]:
    """``{jalur kanonik: sha256 isi settings yang disetujui}``. Baris rusak = tidak ada yang dipercaya."""
    row = db.row("SELECT value FROM app_settings WHERE key = ?", (TRUSTED_FOLDERS_KEY,))
    try:
        data = json.loads(row["value"]) if row else {}
    except (ValueError, TypeError):
        return {}
    return data if isinstance(data, dict) else {}


def _save_trusted(folders: dict[str, str]) -> None:
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (TRUSTED_FOLDERS_KEY, json.dumps(folders), db.now_iso()),
    )


def trust_folder(path: str, sha256: str) -> None:
    with db.transaction():
        _save_trusted({**trusted_folders(), audit.normalize(path): sha256})


def untrust_folder(path: str) -> bool:
    with db.transaction():
        folders = trusted_folders()
        if folders.pop(audit.normalize(path), None) is None:
            return False
        _save_trusted(folders)
    return True


# --- pengaturan tampilan (14b.B3d) ------------------------------------------------------------------------------------------------------

UI_DEFAULTS: dict[str, Any] = {
    "developer_mode": False,
    "auto_mode_warning_ack": False,
    "tool_activity_view": "collapsed",
    "notify_telegram": True,
    "automation_paused": False,
    "coding_rules": "off",
    "auto_continue_on_quota": True,
    "instruction_chars": 4000,  # 31c.5: batas per berkas AGENTS.md/CLAUDE.md
    "instruction_folders": 3,
    "suggest_next_message": False,  # 38.2q, SP-1: bawaan mati; mati = tidak ada panggilan model
}
UI_INT_RANGES = {"instruction_chars": (500, 16_000), "instruction_folders": (1, 8)}
UI_TOOL_ACTIVITY_VIEWS = ("collapsed", "expanded")
UI_CODING_RULES = ("off", "lite", "full", "ultra")
_UI_PREFIX = "ui."


def get_ui_settings() -> dict[str, Any]:
    settings = dict(UI_DEFAULTS)
    for row in db.rows("SELECT key, value FROM app_settings WHERE key LIKE ?", (_UI_PREFIX + "%",)):
        key = row["key"][len(_UI_PREFIX):]
        if key not in UI_DEFAULTS:
            continue
        try:
            value = json.loads(row["value"]) if isinstance(row["value"], str) else row["value"]
        except ValueError:
            continue
        if _valid_ui(key, value):
            settings[key] = _clamp_ui(key, value)
    return settings


def _clamp_ui(key: str, value: Any) -> Any:
    if key not in UI_INT_RANGES:
        return value
    low, high = UI_INT_RANGES[key]
    return min(max(value, low), high)


def _valid_ui(key: str, value: Any) -> bool:
    if key == "tool_activity_view":
        return value in UI_TOOL_ACTIVITY_VIEWS
    if key == "coding_rules":
        return value in UI_CODING_RULES
    if key in UI_INT_RANGES:
        return type(value) is int  # bool dan pecahan ditolak
    return isinstance(value, bool)


def update_ui_settings(changes: dict[str, Any]) -> dict[str, Any]:
    for key, value in changes.items():
        if key not in UI_DEFAULTS:
            raise ValueError(f"unknown setting: {key}")
        if not _valid_ui(key, value):
            raise ValueError(f"{key} has an invalid value")
    with db.transaction():
        for key, value in changes.items():
            db.execute(
                "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
                (_UI_PREFIX + key, json.dumps(_clamp_ui(key, value)), db.now_iso()),
            )
    return get_ui_settings()


def automation_paused() -> bool:
    """Henti darurat (22.6-b, K-14): jadwal, proactive, webhook, belajar latar, dan pesan masuk kanal menunggu. Hanya nilai ``true`` yang sah menjeda."""
    row = db.row("SELECT value FROM app_settings WHERE key = ?", (_UI_PREFIX + "automation_paused",))
    if row is None:
        return False
    try:
        return (json.loads(row["value"]) if isinstance(row["value"], str) else row["value"]) is True
    except ValueError:
        return False


def automation_paused_since() -> Optional[str]:
    """Waktu terakhir ``automation_paused`` diubah (untuk teks "Paused since" di Settings); None bila tidak sedang dijeda."""
    if not automation_paused():
        return None
    row = db.row("SELECT updated_at FROM app_settings WHERE key = ?", (_UI_PREFIX + "automation_paused",))
    return row["updated_at"] if row else None


def telegram_notifications_enabled() -> bool:
    """Saklar global notifikasi Telegram (14b.21k); bawaan nyala. Pilihan kanal per tugas tetap, saklar ini hanya membisukan kanal ``telegram``."""
    return bool(get_ui_settings()["notify_telegram"])


def auto_continue_on_quota_enabled() -> bool:
    """Sakelar auto-continue saat kuota habis <= 24 jam (31b.6); bawaan aktif."""
    return bool(get_ui_settings()["auto_continue_on_quota"])
