"""Pool kunci API per provider (Fase 15.3-e).

Sebuah provider boleh punya kunci utama (``providers.api_key_ref``) ditambah kunci tambahan (``providers.extra_key_refs``). Tiap panggilan
memakai kunci yang tersedia secara bergiliran (round-robin); bila sebuah kunci ditolak, panggilan yang sama langsung dicoba dengan kunci berikutnya:

* 429: kunci masuk cooldown (``Retry-After`` bila ada, selain itu 60 detik, maks 1 jam). Cooldown hanya di memori (hilang saat restart).
* 401 / 402: kunci DINONAKTIFKAN sampai pemilik memperbaikinya (tersimpan di ``provider_key_state``). Diaktifkan lagi otomatis saat rahasia
  bernama sama diubah di GUI, atau lewat ``POST /api/providers/{id}/keys/reset``.
* galat lain (5xx, jaringan): tidak mengubah status kunci dan tidak berpindah kunci.

Nilai kunci tidak pernah disimpan atau dicatat di sini; hanya referensi (``env:NAMA`` atau ``secret:nama``) dan alasan singkat.
"""

from __future__ import annotations

import json
import math
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from store import db

COOLDOWN_DEFAULT_SECONDS = 60.0
COOLDOWN_MAX_SECONDS = 3600.0
DISABLE_STATUSES = (401, 402)
MAX_KEYS = 50  # per provider, termasuk kunci utama (25.6, KB-1)
MAX_EXTRA_KEYS = MAX_KEYS - 1
STRATEGIES = ("round_robin", "priority")
DEFAULT_STRATEGY = "round_robin"

_cooldowns: dict[tuple[str, str], float] = {}
_rotation: dict[str, int] = {}
_metrics: dict[tuple[str, str], dict[str, Any]] = {}  # 25.6: per kunci, hanya di memori proses (hilang saat restart, seperti cooldown)
_lock = threading.RLock()  # cooldown dan rotasi diubah dari banyak thread (giliran paralel); satu kunci untuk semuanya (21.7-3, AB-04-05)


def _now() -> float:
    return time.monotonic()


def reset_memory() -> None:
    """Kosongkan cooldown dan penghitung rotasi (test, atau simulasi restart). Status nonaktif di DB tidak disentuh."""
    with _lock:
        _cooldowns.clear()
        _rotation.clear()
        _metrics.clear()


def refs_for(row: dict[str, Any]) -> list[str]:
    """Kunci utama lalu kunci tambahan, tanpa duplikat dan tanpa entri kosong."""
    refs = [row.get("api_key_ref")]
    try:
        extra = json.loads(row.get("extra_key_refs") or "[]")
    except ValueError:
        extra = []
    refs.extend(item for item in extra if isinstance(item, str))
    return list(dict.fromkeys(ref for ref in refs if ref))


def strategy_of(row: dict[str, Any]) -> str:
    value = row.get("key_strategy")
    return value if value in STRATEGIES else DEFAULT_STRATEGY


def has_pool(row: dict[str, Any]) -> bool:
    return len(refs_for(row)) > 1


# --- status ----------------------------------------------------------------------------------------------------------


def states(provider_id: str) -> dict[str, dict[str, str]]:
    """Kunci yang dinonaktifkan: ``{ref: {reason, at}}``."""
    return {
        row["ref"]: {"reason": row["disabled_reason"], "at": row["disabled_at"]}
        for row in db.rows("SELECT ref, disabled_reason, disabled_at FROM provider_key_state WHERE provider_id = ?", (provider_id,))
    }


def disable(provider_id: str, ref: str, reason: str) -> None:
    db.execute(
        "INSERT INTO provider_key_state (provider_id, ref, disabled_reason, disabled_at) VALUES (?, ?, ?, ?) "
        "ON CONFLICT (provider_id, ref) DO UPDATE SET disabled_reason = excluded.disabled_reason, disabled_at = excluded.disabled_at",
        (provider_id, ref, reason[:60], db.now_iso()),
    )


def reset(provider_id: str) -> None:
    """Aktifkan lagi semua kunci provider ini (nonaktif dan cooldown)."""
    db.execute("DELETE FROM provider_key_state WHERE provider_id = ?", (provider_id,))
    with _lock:
        for key in [key for key in _cooldowns if key[0] == provider_id]:
            _cooldowns.pop(key, None)


def on_secret_changed(secret_name: str) -> None:
    """Pemanggil balik ``secret_store.on_change``: mengganti nilai rahasia berarti pemilik memperbaiki kunci itu (baik `secret:` maupun `env:`)."""
    refs = (f"secret:{secret_name}", f"env:{secret_name.upper()}")
    try:
        db.execute("DELETE FROM provider_key_state WHERE ref IN (?, ?)", refs)
    except Exception:  # noqa: BLE001 - DB belum siap/ditutup: abaikan, jangan mengganggu penyimpanan rahasia
        pass
    with _lock:
        for key in [key for key in _cooldowns if key[1] in refs]:
            _cooldowns.pop(key, None)


def cooldown(provider_id: str, ref: str, seconds: Optional[float]) -> float:
    wait = COOLDOWN_DEFAULT_SECONDS if not seconds or seconds <= 0 else min(float(seconds), COOLDOWN_MAX_SECONDS)
    with _lock:
        _cooldowns[(provider_id, ref)] = _now() + wait
    return wait


def cooldown_remaining(provider_id: str, ref: str) -> float:
    with _lock:
        deadline = _cooldowns.get((provider_id, ref))
        if deadline is None:
            return 0.0
        remaining = deadline - _now()
        if remaining <= 0:
            _cooldowns.pop((provider_id, ref), None)
            return 0.0
        return remaining


def record_call(provider_id: str, ref: str) -> None:
    """Satu percobaan panggilan memakai kunci ini (termasuk yang ditolak dan berpindah ke kunci berikutnya)."""
    with _lock:
        _metrics.setdefault((provider_id, ref), {"calls": 0, "tokens": 0, "last_error_code": None})["calls"] += 1


def record_tokens(provider_id: str, ref: str, tokens: int) -> None:
    if isinstance(tokens, int) and not isinstance(tokens, bool) and tokens > 0:
        with _lock:
            _metrics.setdefault((provider_id, ref), {"calls": 0, "tokens": 0, "last_error_code": None})["tokens"] += tokens


def record_error(provider_id: str, ref: str, code: int) -> None:
    with _lock:
        _metrics.setdefault((provider_id, ref), {"calls": 0, "tokens": 0, "last_error_code": None})["last_error_code"] = code


def prune_memory(provider_id: str, keep: set[str]) -> None:
    """Buang cooldown dan metrik di memori untuk referensi yang sudah tidak ada di pool provider ini."""
    with _lock:
        for store in (_cooldowns, _metrics):
            for key in [key for key in store if key[0] == provider_id and key[1] not in keep]:
                store.pop(key, None)
        if not keep:
            _rotation.pop(provider_id, None)


def _metric(provider_id: str, ref: str) -> dict[str, Any]:
    with _lock:
        return dict(_metrics.get((provider_id, ref)) or {"calls": 0, "tokens": 0, "last_error_code": None})


def key_hint(value: Any) -> Optional[str]:
    """``…abcd`` (4 karakter terakhir) untuk daftar kunci; kunci pendek (<12) tidak diberi petunjuk. Satu-satunya bagian nilai yang boleh keluar."""
    return f"…{value[-4:]}" if isinstance(value, str) and len(value) >= 12 else None


def public_keys(row: dict[str, Any], has_value: Any) -> list[dict[str, Any]]:
    """Daftar kunci untuk UI: referensi, ``state`` (active/cooldown/disabled), alasan, sisa cooldown (``cooldown_seconds``, ``cooldown_until`` UTC), apakah nilainya
    ada, ``hint`` (``…abcd``), serta metrik sejak backend mulai (``calls``, ``tokens``, ``last_error_code``; 25.6). Tanpa nilai kunci."""
    disabled = states(row["id"])
    result = []
    for ref in refs_for(row):
        remaining = cooldown_remaining(row["id"], ref)
        value = has_value(ref)
        state = "disabled" if ref in disabled else ("cooldown" if remaining > 0 else "active")
        result.append({
            "ref": ref,
            "primary": ref == row.get("api_key_ref"),
            "state": state,
            "reason": disabled.get(ref, {}).get("reason"),
            "cooldown_seconds": math.ceil(remaining) if state == "cooldown" else 0,
            "has_key": bool(value),
            "hint": key_hint(value),
            "cooldown_until": (datetime.now(timezone.utc) + timedelta(seconds=remaining)).isoformat(timespec="seconds") if state == "cooldown" else None,
            **_metric(row["id"], ref),
        })
    return result


# --- pemilihan ---------------------------------------------------------------------------------------------------------


def candidates(provider_id: str, refs: list[str], strategy: str = DEFAULT_STRATEGY) -> tuple[list[str], Optional[float], bool]:
    """(kunci yang boleh dipakai berurutan, sisa cooldown terpendek, semua nonaktif?).

    ``round_robin`` (bawaan) memutar kunci siap tiap panggilan. ``priority`` selalu mulai dari kunci pertama yang siap sesuai urutan ``refs``
    (utama dulu): kunci berikutnya hanya dipakai selagi yang lebih awal nonaktif atau cooldown, dan kembali ke utama begitu ia siap lagi."""
    disabled = states(provider_id)
    usable = [ref for ref in refs if ref not in disabled]
    if not usable:
        return [], None, True
    with _lock:
        ready = [ref for ref in usable if cooldown_remaining(provider_id, ref) <= 0]
        if not ready:
            return [], min(cooldown_remaining(provider_id, ref) for ref in usable), False
        if strategy == "priority":
            return ready, None, False
        start = _rotation.get(provider_id, 0) % len(ready)
        _rotation[provider_id] = _rotation.get(provider_id, 0) + 1
        return ready[start:] + ready[:start], None, False
