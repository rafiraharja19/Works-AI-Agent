"""Pengaturan aplikasi umum (Fase 8-API-2). Saat ini: anggaran token per tugas (0 = tanpa batas)."""

from __future__ import annotations

import json
from typing import Any

from store import db

DEFAULTS: dict[str, Any] = {"max_tokens_per_task": 0}
BOUNDS: dict[str, tuple[int, int]] = {"max_tokens_per_task": (0, 50_000_000)}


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
    """Akses di luar folder izin lewat kartu (Fase 16b). Bawaan: aktif. Terpisah dari ``get_settings`` agar kontrak anggaran tidak berubah."""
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
