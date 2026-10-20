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
            raise ValueError(f"pengaturan tidak dikenal: {key}")
        low, high = BOUNDS[key]
        if isinstance(value, bool) or not isinstance(value, int) or not low <= value <= high:
            raise ValueError(f"{key} harus bilangan bulat {low}-{high}")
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
