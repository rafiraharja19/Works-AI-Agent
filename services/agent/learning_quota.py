"""Kuota panggilan pembelajaran latar (Fase 15.3-f; dipakai pembelajaran latar 15.4).

Sejak 1.9.0 (permintaan pemilik 2026-10-30) bawaannya **tanpa batas** (``UNLIMITED = -1``): ``try_consume`` tetap mencatat pemakaian ke ``learning_usage`` (supaya Usage
menampilkan angkanya) tetapi tidak pernah menolak. Angka positif = batas per hari (hari UTC); ``try_consume`` memakai satu jatah secara atomik dan mengembalikan False
bila habis, jadi pemanggil melewati pekerjaan latar tanpa galat. Batas disimpan di ``app_settings`` (``learning_daily_limit``); 0 = pembelajaran latar mati.
Jatah hanya untuk pekerjaan latar; jawaban chat tidak pernah memakainya.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

from store import db

UNLIMITED = -1
DEFAULT_LIMIT = UNLIMITED
MAX_LIMIT = 10_000
SETTING_KEY = "learning_daily_limit"


def _today() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def limit() -> int:
    row = db.row("SELECT value FROM app_settings WHERE key = ?", (SETTING_KEY,))
    if row:
        try:
            value = json.loads(row["value"]) if isinstance(row["value"], str) else row["value"]
            if isinstance(value, int) and not isinstance(value, bool) and (value == UNLIMITED or 0 <= value <= MAX_LIMIT):
                return value
        except ValueError:
            pass
    return DEFAULT_LIMIT


def set_limit(value: Any) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or not (value == UNLIMITED or 0 <= value <= MAX_LIMIT):
        raise ValueError(f"limit must be -1 (no limit) or an integer from 0 to {MAX_LIMIT}")
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (SETTING_KEY, json.dumps(value), db.now_iso()),
    )
    return value


def used_today() -> int:
    row = db.row("SELECT calls FROM learning_usage WHERE day = ?", (_today(),))
    return int(row["calls"]) if row else 0


def check() -> bool:
    """21.5 (A10): masih ada jatah? Tidak memakai apa pun; pakai ``record()`` SETELAH panggilan model berhasil."""
    cap = limit()
    return cap == UNLIMITED or used_today() < cap


def record() -> None:
    """Catat satu pemakaian (panggilan model yang berhasil)."""
    with db.transaction():
        db.execute(
            "INSERT INTO learning_usage (day, calls) VALUES (?, 1) ON CONFLICT (day) DO UPDATE SET calls = calls + 1",
            (_today(),),
        )


def try_consume() -> bool:
    """Pakai satu jatah hari ini; False bila batas tercapai atau pembelajaran dimatikan (batas 0). Tanpa batas (-1) selalu True dan tetap tercatat."""
    cap = limit()
    with db.transaction():
        if cap != UNLIMITED and used_today() >= cap:
            return False
        db.execute(
            "INSERT INTO learning_usage (day, calls) VALUES (?, 1) ON CONFLICT (day) DO UPDATE SET calls = calls + 1",
            (_today(),),
        )
    return True


def status() -> dict[str, Any]:
    cap = limit()
    return {"day": _today(), "used": used_today(), "limit": cap, "unlimited": cap == UNLIMITED}
