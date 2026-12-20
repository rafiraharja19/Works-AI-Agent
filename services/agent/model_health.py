"""Circuit breaker per model (Fase 31b.1, K31b-4 Opsi A).

State machine 3 keadaan yang persisten di tabel SQLite ``model_health``:
- ``closed``: model sehat, panggilan normal.
- ``open``: model sedang istirahat sampai ``open_until`` (UTC ISO-8601) lewat; dilewati saat ada kandidat cadangan sehat.
- ``half_open``: setelah ``now >= open_until``, tepat **1** permintaan probe diizinkan (dijaga lock proses).
  - probe sukses -> ``closed`` (``consecutive_failures = 0``, ``trip_count = 0``, ``open_until = NULL``).
  - probe gagal ``transient`` / ``model_unavailable`` -> kembali ``open`` dengan backoff meningkat.

Parameter terkunci (K31b-4 Opsi A):
- ``transient``: buka setelah 3 kegagalan berturut-turut, backoff ``60s -> 180s -> 600s`` (maks ``900s`` / 15 menit).
- ``model_unavailable`` (404 / not found / decommissioned): buka segera selama ``900s`` (15 menit).
- ``quota``, ``auth``, ``permanent``: tidak membuka circuit breaker model (``quota``/``auth`` dilacak per kunci di ``key_pool``).
"""

from __future__ import annotations

import math
import re
import threading
import time
from datetime import datetime, timezone
from typing import Any, Optional

from providers.errors import ERROR_KINDS, _http_status, classify_error
from store import db

FAILURE_THRESHOLD = 3
TRANSIENT_BACKOFF_SECONDS = (60.0, 180.0, 600.0)
MAX_OPEN_SECONDS = 900.0
UNAVAILABLE_OPEN_SECONDS = 900.0
STATES = ("closed", "open", "half_open")

_MODEL_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,127}$")

_lock = threading.RLock()
_in_flight_probes: dict[str, Optional[str]] = {}
_conn_id: Optional[int] = None


def _now() -> float:
    """Wall-clock UTC epoch detik; dapat disuntikkan di tes untuk pengujian deterministik."""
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
    """Bersihkan penanda probe memori bila koneksi SQLite berganti (mis. ``db.reset`` pada tes)."""
    global _conn_id
    current = id(db.connection())
    if _conn_id != current:
        _in_flight_probes.clear()
        _conn_id = current


def reset_memory() -> None:
    """Kosongkan state probe di memori proses (tes / simulasi restart). Baris SQLite tidak diubah."""
    with _lock:
        _in_flight_probes.clear()


def is_valid_model_id(model_id: Any) -> bool:
    if not isinstance(model_id, str) or not _MODEL_ID_RE.match(model_id):
        return False
    if ".." in model_id or model_id.startswith("/") or model_id.endswith("/"):
        return False
    return True


def _transient_open_seconds(trip_count: int) -> float:
    idx = max(0, trip_count - 1)
    if idx < len(TRANSIENT_BACKOFF_SECONDS):
        return min(TRANSIENT_BACKOFF_SECONDS[idx], MAX_OPEN_SECONDS)
    return MAX_OPEN_SECONDS


def _default_snapshot(model_id: str) -> dict[str, Any]:
    return {
        "model_id": model_id,
        "state": "closed",
        "consecutive_failures": 0,
        "trip_count": 0,
        "last_error_kind": None,
        "last_error_code": None,
        "last_failed_at": None,
        "open_until": None,
        "open_remaining_seconds": 0,
        "updated_at": None,
    }


def _format_row(row: dict[str, Any]) -> dict[str, Any]:
    state = row["state"]
    open_until = row.get("open_until")
    remaining = 0
    if state == "open":
        until_epoch = _iso_to_epoch(open_until)
        if until_epoch is not None:
            diff = until_epoch - _now()
            remaining = math.ceil(diff) if diff > 0 else 0
    return {
        "model_id": row["model_id"],
        "state": state,
        "consecutive_failures": int(row.get("consecutive_failures") or 0),
        "trip_count": int(row.get("trip_count") or 0),
        "last_error_kind": row.get("last_error_kind"),
        "last_error_code": row.get("last_error_code"),
        "last_failed_at": row.get("last_failed_at"),
        "open_until": open_until,
        "open_remaining_seconds": remaining,
        "updated_at": row.get("updated_at"),
    }


def get(model_id: str) -> dict[str, Any]:
    """Snapshot kesehatan satu model (tanpa mutasi state)."""
    if not model_id:
        return _default_snapshot("")
    row = db.row("SELECT * FROM model_health WHERE model_id = ?", (model_id,))
    return _format_row(row) if row is not None else _default_snapshot(model_id)


def all_states() -> list[dict[str, Any]]:
    """Semua baris kesehatan model yang tercatat di SQLite."""
    return [_format_row(row) for row in db.rows("SELECT * FROM model_health ORDER BY model_id")]


def open_until_epoch(model_id: str) -> Optional[float]:
    """Epoch UTC ``open_until`` bila model sedang ``open`` (``None`` bila bukan ``open`` atau timestamp rusak)."""
    if not model_id:
        return None
    row = db.row("SELECT state, open_until FROM model_health WHERE model_id = ?", (model_id,))
    if row is None or row["state"] != "open":
        return None
    return _iso_to_epoch(row.get("open_until"))


def is_open(model_id: str) -> bool:
    """True bila model sedang ``open`` (belum melewati ``open_until``) atau ``half_open`` dengan probe aktif di proses ini.
    Fail-closed bila ``state`` tidak dikenal atau ``open_until`` korup saat ``open``."""
    if not model_id:
        return False
    with _lock:
        _sync_conn_locked()
        row = db.row("SELECT state, open_until FROM model_health WHERE model_id = ?", (model_id,))
        if row is None:
            return False
        state = row["state"]
        if state == "closed":
            return False
        if state == "half_open":
            return model_id in _in_flight_probes
        if state == "open":
            until_epoch = _iso_to_epoch(row.get("open_until"))
            if until_epoch is None:
                return True  # fail-closed: timestamp open_until rusak/hilang saat state open
            return _now() < until_epoch
        return True  # fail-closed untuk state tak dikenal


def try_acquire(model_id: str) -> tuple[bool, bool]:
    """Coba memperoleh izin eksekusi model. Mengembalikan ``(allowed, is_probe)``.

    - ``closed`` -> ``(True, False)``
    - ``open`` dengan ``now < open_until`` -> ``(False, False)``
    - ``open`` dengan ``now >= open_until`` (atau ``half_open`` yatim pasca-restart) -> transisi atomik ke ``half_open``,
      catat di ``_in_flight_probes``, kembalikan ``(True, True)`` untuk tepat 1 permintaan probe.
    - ``half_open`` dengan probe aktif -> ``(False, False)``
    """
    if not model_id:
        return True, False
    with _lock:
        _sync_conn_locked()
        row = db.row("SELECT state, open_until FROM model_health WHERE model_id = ?", (model_id,))
        if row is None or row["state"] == "closed":
            return True, False
        state = row["state"]
        if state == "half_open":
            if model_id in _in_flight_probes:
                return False, False
            _in_flight_probes[model_id] = row.get("open_until")
            return True, True
        if state == "open":
            until_epoch = _iso_to_epoch(row.get("open_until"))
            if until_epoch is None:
                return False, False  # fail-closed
            if _now() < until_epoch:
                return False, False
            if model_id in _in_flight_probes:
                return False, False
            db.execute(
                "UPDATE model_health SET state = 'half_open', updated_at = ? WHERE model_id = ?",
                (_epoch_to_iso(_now()), model_id),
            )
            _in_flight_probes[model_id] = row.get("open_until")
            return True, True
        return False, False  # fail-closed


def release_probe(model_id: str) -> None:
    """Lepaskan slot probe ``half_open`` bila panggilan batal atau gagal non-breaker (``quota``/``auth``/``permanent``)."""
    if not model_id:
        return
    with _lock:
        _sync_conn_locked()
        if model_id not in _in_flight_probes:
            return
        prev_open_until = _in_flight_probes.pop(model_id)
        db.execute(
            "UPDATE model_health SET state = 'open', open_until = ?, updated_at = ? WHERE model_id = ? AND state = 'half_open'",
            (prev_open_until, _epoch_to_iso(_now()), model_id),
        )


def record_success(model_id: str) -> dict[str, Any]:
    """Catat eksekusi berhasil: menutup breaker dan mereset kegagalan berturut-turut serta backoff."""
    if not model_id:
        return _default_snapshot("")
    with _lock:
        _sync_conn_locked()
        _in_flight_probes.pop(model_id, None)
        row = db.row(
            "SELECT state, consecutive_failures, trip_count, open_until FROM model_health WHERE model_id = ?",
            (model_id,),
        )
        if row is not None and (
            row["state"] != "closed"
            or int(row["consecutive_failures"] or 0) != 0
            or int(row["trip_count"] or 0) != 0
            or row.get("open_until") is not None
        ):
            db.execute(
                "UPDATE model_health SET state = 'closed', consecutive_failures = 0, trip_count = 0, "
                "open_until = NULL, updated_at = ? WHERE model_id = ?",
                (_epoch_to_iso(_now()), model_id),
            )
        return get(model_id)


def record_failure(
    model_id: str,
    exc_or_kind: BaseException | str,
    *,
    error_code: Optional[int] = None,
) -> dict[str, Any]:
    """Catat kegagalan model. Hanya ``transient`` dan ``model_unavailable`` yang menggerakkan breaker."""
    if not model_id:
        return _default_snapshot("")
    if isinstance(exc_or_kind, str):
        kind = exc_or_kind if exc_or_kind in ERROR_KINDS else "permanent"
        code = error_code
    else:
        kind = classify_error(exc_or_kind)
        code = error_code if error_code is not None else _http_status(exc_or_kind)

    if kind not in ("transient", "model_unavailable"):
        release_probe(model_id)
        return get(model_id)

    with _lock:
        _sync_conn_locked()
        was_probe = model_id in _in_flight_probes
        _in_flight_probes.pop(model_id, None)
        row = db.row("SELECT * FROM model_health WHERE model_id = ?", (model_id,))
        prev_state = row["state"] if row is not None else "closed"
        prev_failures = int(row["consecutive_failures"] or 0) if row is not None else 0
        prev_trips = int(row["trip_count"] or 0) if row is not None else 0

        now_epoch = _now()
        now_iso = _epoch_to_iso(now_epoch)
        consecutive = prev_failures + 1

        if kind == "model_unavailable":
            consecutive = max(consecutive, FAILURE_THRESHOLD)
            trip_count = prev_trips + 1
            new_state = "open"
            open_until = _epoch_to_iso(now_epoch + UNAVAILABLE_OPEN_SECONDS)
        elif was_probe or prev_state == "half_open" or consecutive >= FAILURE_THRESHOLD:
            trip_count = prev_trips + 1
            new_state = "open"
            open_until = _epoch_to_iso(now_epoch + _transient_open_seconds(trip_count))
        else:
            trip_count = prev_trips
            new_state = "closed"
            open_until = None

        db.execute(
            "INSERT INTO model_health (model_id, state, consecutive_failures, trip_count, last_error_kind, last_error_code, last_failed_at, open_until, updated_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) "
            "ON CONFLICT (model_id) DO UPDATE SET "
            "state = excluded.state, consecutive_failures = excluded.consecutive_failures, trip_count = excluded.trip_count, "
            "last_error_kind = excluded.last_error_kind, last_error_code = excluded.last_error_code, "
            "last_failed_at = excluded.last_failed_at, open_until = excluded.open_until, updated_at = excluded.updated_at",
            (model_id, new_state, consecutive, trip_count, kind, code, now_iso, open_until, now_iso),
        )
        return get(model_id)


def reset(model_id: str) -> dict[str, Any]:
    """Reset manual circuit breaker satu model ke ``closed``."""
    with _lock:
        _sync_conn_locked()
        _in_flight_probes.pop(model_id, None)
        db.execute("DELETE FROM model_health WHERE model_id = ?", (model_id,))
        return _default_snapshot(model_id)


def reset_for_provider(provider_id: str) -> list[str]:
    """Reset circuit breaker semua model milik ``provider_id`` (dipanggil saat ``POST /api/providers/{id}/keys/reset``)."""
    with _lock:
        _sync_conn_locked()
        model_ids = {
            row["model_id"]
            for row in db.rows("SELECT model_id FROM provider_models WHERE provider_id = ?", (provider_id,))
        }
        if provider_id == "gemini":
            registered_elsewhere = {
                row["model_id"]
                for row in db.rows("SELECT model_id FROM provider_models WHERE provider_id != ?", (provider_id,))
            }
            for row in db.rows("SELECT model_id FROM model_health"):
                if row["model_id"] not in registered_elsewhere:
                    model_ids.add(row["model_id"])
        ordered = sorted(model_ids)
        for mid in ordered:
            _in_flight_probes.pop(mid, None)
            db.execute("DELETE FROM model_health WHERE model_id = ?", (mid,))
        return ordered
