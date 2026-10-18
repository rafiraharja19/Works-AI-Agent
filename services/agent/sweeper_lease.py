"""Lease penyapu: satu worker/instance menjalankan satu putaran per interval (Phase 273).

Setiap worker uvicorn menjalankan lifespan-nya sendiri, sehingga N worker = N penyapu. Semua penyapu idempoten, jadi duplikasi tidak merusak data,
tetapi memboroskan panggilan Supabase/Storage. Sebelum tiap putaran, loop memanggil `try_acquire`, yang memakai RPC `try_acquire_sweeper_lease`
(tabel `sweeper_leases`, migrasi 20261008120000): lease berlaku 90% interval, jadi hanya worker pertama yang bangun setelah lease habis yang menyapu.

Fail-open: bila RPC belum ada/gagal (migrasi belum diterapkan, jaringan), putaran TETAP dijalankan — lebih baik menyapu ganda daripada tidak menyapu.
Sakelar: `SWEEPER_LEASE_ENABLED` (default true). Pemegang diidentifikasi proses + acak (tanpa data pengguna).
"""

import logging
import os
import time
import uuid
from typing import Any, Optional

logger = logging.getLogger(__name__)

HOLDER = f"pid{os.getpid()}-{uuid.uuid4().hex[:12]}"
RPC_NAME = "try_acquire_sweeper_lease"
_WARN_INTERVAL_SECONDS = 300.0
_last_warn_at = 0.0


def lease_enabled() -> bool:
    return os.getenv("SWEEPER_LEASE_ENABLED", "true").strip().lower() not in ("0", "false", "no", "off")


def _warn(message: str) -> None:
    global _last_warn_at
    now = time.monotonic()
    if now - _last_warn_at >= _WARN_INTERVAL_SECONDS:
        _last_warn_at = now
        logger.warning(message)


def try_acquire(name: str, interval_seconds: float, client: Optional[Any] = None) -> bool:
    """True bila proses ini boleh menyapu `name` pada putaran ini. Tidak pernah melempar; gagal = True (fail-open)."""
    if not lease_enabled():
        return True
    ttl = int(max(1, min(86400, interval_seconds * 0.9)))
    try:
        if client is None:
            from rag import supabase as client
        data = client.rpc(RPC_NAME, {"p_name": name, "p_holder": HOLDER, "p_ttl_seconds": ttl}).execute().data
    except Exception as exc:
        _warn(f"lease penyapu dilewati (fail-open): {type(exc).__name__}")
        return True
    return data is not False
