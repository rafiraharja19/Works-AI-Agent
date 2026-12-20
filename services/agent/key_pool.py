"""Pool kunci API per provider (Fase 15.3-e, persistensi cooldown 31b.1).

Sebuah provider boleh punya kunci utama (``providers.api_key_ref``) ditambah kunci tambahan (``providers.extra_key_refs``). Tiap panggilan
memakai kunci yang tersedia secara bergiliran (round-robin) atau berprioritas; bila sebuah kunci ditolak, panggilan yang sama langsung
dicoba dengan kunci berikutnya:

* 429 (``quota``): kunci masuk cooldown persisten di ``provider_key_state`` (``Retry-After`` / ``RetryInfo`` bila ada, selain itu 60 detik,
  dijepit ``[1s, 86400s]``) dan bertahan melintasi restart.
* 401 / 402 / 403-key / 400-key (``auth``): kunci DINONAKTIFKAN di ``provider_key_state`` sampai pemilik memperbaikinya. Diaktifkan lagi
  otomatis saat rahasia bernama sama diubah di GUI, atau lewat ``POST /api/providers/{id}/keys/reset`` (membersihkan nonaktif dan cooldown).
* galat lain (5xx, 404, jaringan): tidak mengubah status kunci dan tidak berpindah kunci.

Nilai kunci tidak pernah disimpan atau dicatat di sini; hanya referensi (``env:NAMA`` atau ``secret:nama``) dan alasan singkat.
"""

from __future__ import annotations

import json
import math
import threading
import time
from datetime import datetime, timezone
from typing import Any, Optional

from store import db

COOLDOWN_DEFAULT_SECONDS = 60.0
COOLDOWN_MIN_SECONDS = 1.0
COOLDOWN_MAX_SECONDS = 86400.0
DISABLE_STATUSES = (401, 402)
MAX_KEYS = 50  # per provider, termasuk kunci utama (25.6, KB-1)
MAX_EXTRA_KEYS = MAX_KEYS - 1
STRATEGIES = ("round_robin", "priority")
DEFAULT_STRATEGY = "round_robin"

_cooldowns: dict[tuple[str, str], tuple[float, Optional[str]]] = {}  # (provider_id, ref) -> (epoch UTC detik, cooldown_model atau None=provider-level)
_hydrated_providers: set[str] = set()
_hydrated_conn_id: Optional[int] = None
_rotation: dict[str, int] = {}
_metrics: dict[tuple[str, str], dict[str, Any]] = {}  # 25.6: per kunci, hanya di memori proses
_lock = threading.RLock()  # cooldown dan rotasi diubah dari banyak thread (giliran paralel); satu kunci untuk semuanya (21.7-3, AB-04-05)


def _now() -> float:
    """Wall-clock UTC epoch detik (konsisten lintas restart; dapat disuntikkan pada tes)."""
    return time.time()


def _epoch_to_iso(epoch: float) -> str:
    return datetime.fromtimestamp(epoch, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f+00:00")


def _iso_to_epoch(value: Any) -> Optional[float]:
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        dt = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.timestamp()


def _sync_conn_locked() -> None:
    """Reset cache cooldown memori bila koneksi SQLite berganti (mis. ``db.reset`` di tes)."""
    global _hydrated_conn_id
    current = id(db.connection())
    if _hydrated_conn_id != current:
        _cooldowns.clear()
        _hydrated_providers.clear()
        _hydrated_conn_id = current


def _clear_expired_cooldown_db(provider_id: str, ref: str, now_iso: str) -> None:
    db.execute(
        "UPDATE provider_key_state SET cooldown_until = NULL, cooldown_reason = NULL, cooldown_model = NULL, updated_at = ? "
        "WHERE provider_id = ? AND ref = ? AND disabled_reason IS NOT NULL",
        (now_iso, provider_id, ref),
    )
    db.execute(
        "DELETE FROM provider_key_state WHERE provider_id = ? AND ref = ? AND disabled_reason IS NULL",
        (provider_id, ref),
    )


def _hydrate_locked(provider_id: str) -> None:
    """Muat cooldown aktif provider ini dari SQLite saat startup atau cache miss."""
    _sync_conn_locked()
    if provider_id in _hydrated_providers:
        return
    now = _now()
    now_iso = _epoch_to_iso(now)
    rows = db.rows(
        "SELECT ref, cooldown_until, cooldown_model FROM provider_key_state WHERE provider_id = ? AND cooldown_until IS NOT NULL",
        (provider_id,),
    )
    for row in rows:
        deadline = _iso_to_epoch(row.get("cooldown_until"))
        if deadline is not None and deadline > now:
            _cooldowns[(provider_id, row["ref"])] = (deadline, row.get("cooldown_model"))
        else:
            _clear_expired_cooldown_db(provider_id, row["ref"], now_iso)
    _hydrated_providers.add(provider_id)


def reset_memory() -> None:
    """Kosongkan cache memori (cooldown cache, rotasi, metrik) untuk tes atau simulasi restart. Baris SQLite tidak disentuh."""
    with _lock:
        _cooldowns.clear()
        _hydrated_providers.clear()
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
        for row in db.rows(
            "SELECT ref, disabled_reason, disabled_at FROM provider_key_state WHERE provider_id = ? AND disabled_reason IS NOT NULL",
            (provider_id,),
        )
    }


def disable(provider_id: str, ref: str, reason: str, *, error_code: Optional[int] = None) -> None:
    now_iso = _epoch_to_iso(_now())
    db.execute(
        "INSERT INTO provider_key_state (provider_id, ref, disabled_reason, disabled_at, cooldown_until, cooldown_reason, cooldown_model, last_error_code, updated_at) "
        "VALUES (?, ?, ?, ?, NULL, NULL, NULL, ?, ?) "
        "ON CONFLICT (provider_id, ref) DO UPDATE SET "
        "disabled_reason = excluded.disabled_reason, disabled_at = excluded.disabled_at, "
        "cooldown_until = NULL, cooldown_reason = NULL, cooldown_model = NULL, "
        "last_error_code = COALESCE(excluded.last_error_code, provider_key_state.last_error_code), "
        "updated_at = excluded.updated_at",
        (provider_id, ref, reason[:60], now_iso, error_code, now_iso),
    )
    with _lock:
        _sync_conn_locked()
        _cooldowns.pop((provider_id, ref), None)


def reset(provider_id: str) -> None:
    """Aktifkan lagi semua kunci provider ini (nonaktif dan cooldown di SQLite serta memori)."""
    db.execute("DELETE FROM provider_key_state WHERE provider_id = ?", (provider_id,))
    with _lock:
        _sync_conn_locked()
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


def cooldown(
    provider_id: str,
    ref: str,
    seconds: Optional[float],
    *,
    reason: str = "rate_limited",
    error_code: Optional[int] = 429,
    model_id: Optional[str] = None,
) -> float:
    """Catat cooldown kunci secara persisten di SQLite ``provider_key_state`` + cache memori (wall-clock UTC).

    Bila belum ada cooldown aktif, simpan ``cooldown_model = model_id`` (``None`` = tingkat provider).
    Bila sudah ada cooldown aktif untuk model lain, eskalasi menjadi cooldown tingkat provider (``cooldown_model = NULL``)
    dengan ``cooldown_until = max(lama, baru)``.
    """
    wait = (
        COOLDOWN_DEFAULT_SECONDS
        if not seconds or seconds <= 0
        else min(max(float(seconds), COOLDOWN_MIN_SECONDS), COOLDOWN_MAX_SECONDS)
    )
    with _lock:
        _hydrate_locked(provider_id)
        now = _now()
        new_deadline = now + wait
        existing = _cooldowns.get((provider_id, ref))
        if existing is not None and existing[0] > now:
            prev_deadline, prev_model = existing
            effective_deadline = max(prev_deadline, new_deadline)
            if prev_model is None or model_id is None or prev_model != model_id:
                effective_model: Optional[str] = None
            else:
                effective_model = prev_model
        else:
            effective_deadline = new_deadline
            effective_model = model_id

        now_iso = _epoch_to_iso(now)
        until_iso = _epoch_to_iso(effective_deadline)
        db.execute(
            "INSERT INTO provider_key_state (provider_id, ref, cooldown_until, cooldown_reason, cooldown_model, last_error_code, updated_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?) "
            "ON CONFLICT (provider_id, ref) DO UPDATE SET "
            "cooldown_until = excluded.cooldown_until, cooldown_reason = excluded.cooldown_reason, "
            "cooldown_model = excluded.cooldown_model, "
            "last_error_code = COALESCE(excluded.last_error_code, provider_key_state.last_error_code), "
            "updated_at = excluded.updated_at",
            (provider_id, ref, until_iso, reason[:60], effective_model, error_code, now_iso),
        )
        _cooldowns[(provider_id, ref)] = (effective_deadline, effective_model)
    return wait


def cooldown_remaining(provider_id: str, ref: str) -> float:
    with _lock:
        _hydrate_locked(provider_id)
        entry = _cooldowns.get((provider_id, ref))
        if entry is None:
            return 0.0
        now = _now()
        remaining = entry[0] - now
        if remaining <= 0:
            _cooldowns.pop((provider_id, ref), None)
            _clear_expired_cooldown_db(provider_id, ref, _epoch_to_iso(now))
            return 0.0
        return remaining


def cooldown_model(provider_id: str, ref: str) -> Optional[str]:
    """Model yang memicu cooldown aktif (``None`` bila tidak cooldown atau cooldown tingkat provider)."""
    with _lock:
        if cooldown_remaining(provider_id, ref) <= 0:
            return None
        entry = _cooldowns.get((provider_id, ref))
        return entry[1] if entry is not None else None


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


def prune_provider(provider_id: str, keep: set[str]) -> None:
    """Buang baris ``provider_key_state`` (nonaktif maupun cooldown) dan cache memori untuk referensi yang tidak lagi dipakai."""
    existing = [row["ref"] for row in db.rows("SELECT ref FROM provider_key_state WHERE provider_id = ?", (provider_id,))]
    for stale in existing:
        if stale not in keep:
            db.execute("DELETE FROM provider_key_state WHERE provider_id = ? AND ref = ?", (provider_id, stale))
    prune_memory(provider_id, keep)


def _metric(provider_id: str, ref: str) -> dict[str, Any]:
    with _lock:
        return dict(_metrics.get((provider_id, ref)) or {"calls": 0, "tokens": 0, "last_error_code": None})


def key_hint(value: Any) -> Optional[str]:
    """``…abcd`` (4 karakter terakhir) untuk daftar kunci; kunci pendek (<12) tidak diberi petunjuk. Satu-satunya bagian nilai yang boleh keluar."""
    return f"…{value[-4:]}" if isinstance(value, str) and len(value) >= 12 else None


def public_keys(row: dict[str, Any], has_value: Any) -> list[dict[str, Any]]:
    """Daftar kunci untuk UI: referensi, ``state`` (active/cooldown/disabled), alasan, sisa cooldown (``cooldown_seconds``, ``cooldown_until`` UTC), apakah nilainya
    ada, ``hint`` (``…abcd``), serta metrik sejak backend mulai (``calls``, ``tokens``, ``last_error_code``; 25.6). Tanpa nilai kunci."""
    db_rows = {
        r["ref"]: r
        for r in db.rows(
            "SELECT ref, disabled_reason, disabled_at, cooldown_until, cooldown_reason, last_error_code "
            "FROM provider_key_state WHERE provider_id = ?",
            (row["id"],),
        )
    }
    result = []
    for ref in refs_for(row):
        remaining = cooldown_remaining(row["id"], ref)
        meta = db_rows.get(ref) or {}
        is_disabled = bool(meta.get("disabled_reason"))
        value = has_value(ref)
        state = "disabled" if is_disabled else ("cooldown" if remaining > 0 else "active")
        metric = _metric(row["id"], ref)
        if metric["last_error_code"] is None and state in ("disabled", "cooldown") and meta.get("last_error_code") is not None:
            metric["last_error_code"] = meta["last_error_code"]
        reason = meta.get("disabled_reason") if is_disabled else (meta.get("cooldown_reason") if state == "cooldown" else None)
        cooldown_until = (
            datetime.fromtimestamp(_now() + remaining, tz=timezone.utc).isoformat(timespec="seconds")
            if state == "cooldown"
            else None
        )
        result.append({
            "ref": ref,
            "primary": ref == row.get("api_key_ref"),
            "state": state,
            "reason": reason,
            "cooldown_seconds": math.ceil(remaining) if state == "cooldown" else 0,
            "has_key": bool(value),
            "hint": key_hint(value),
            "cooldown_until": cooldown_until,
            **metric,
        })
    return result


# --- pemilihan ---------------------------------------------------------------------------------------------------------


def _order_candidates(provider_id: str, pool: list[str], strategy: str) -> list[str]:
    if strategy == "priority":
        return pool
    start = _rotation.get(provider_id, 0) % len(pool)
    _rotation[provider_id] = _rotation.get(provider_id, 0) + 1
    return pool[start:] + pool[:start]


def candidates(
    provider_id: str,
    refs: list[str],
    strategy: str = DEFAULT_STRATEGY,
    *,
    model_id: Optional[str] = None,
) -> tuple[list[str], Optional[float], bool]:
    """(kunci yang boleh dipakai berurutan, sisa cooldown terpendek, semua nonaktif?).

    ``round_robin`` (bawaan) memutar kunci siap tiap panggilan. ``priority`` selalu mulai dari kunci pertama yang siap sesuai urutan ``refs``
    (utama dulu): kunci berikutnya hanya dipakai selagi yang lebih awal nonaktif atau cooldown, dan kembali ke utama begitu ia siap lagi.

    Kunci tanpa cooldown selalu diutamakan. Bila semua kunci sedang cooldown tetapi ``model_id`` diberikan, kunci dengan
    ``cooldown_model`` yang berbeda dari ``model_id`` (bukan ``None``/provider-level) boleh dicoba untuk fallback model berbeda.
    """
    disabled = states(provider_id)
    usable = [ref for ref in refs if ref not in disabled]
    if not usable:
        return [], None, True
    with _lock:
        ready = [ref for ref in usable if cooldown_remaining(provider_id, ref) <= 0]
        if ready:
            return _order_candidates(provider_id, ready, strategy), None, False
        if model_id:
            cross_model = [
                ref
                for ref in usable
                if (entry := _cooldowns.get((provider_id, ref))) is not None
                and entry[1] is not None
                and entry[1] != model_id
            ]
            if cross_model:
                return _order_candidates(provider_id, cross_model, strategy), None, False
        return [], min(cooldown_remaining(provider_id, ref) for ref in usable), False
