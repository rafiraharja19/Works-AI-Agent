"""
conversation_status.py

Status AI per percakapan untuk lampu indikator di sidebar riwayat (Phase 175).
Kolom `conversations.ai_status` / `unread` / `ai_status_at` ada di SQLite lokal (store/schema.sql).

- Penulisan bersifat BEST-EFFORT: kegagalan DB tidak boleh menggagalkan chat;
  hanya dicatat ke log, dibatasi satu baris per menit agar log tidak banjir.
- Percakapan incognito tidak punya baris (conversation_id None) -> tidak ada penulisan.
- Pemanggil menjamin status akhir ditulis tepat sekali di `finally` (lihat `_stream_chat_response`), sehingga
  lampu hijau tidak nyangkut saat koneksi putus / dibatalkan / error.
- `reset_stale_ai_status` (`store.rpc`) menyapu turn `generating` yang mati tanpa sempat menulis `idle`
  (restart aplikasi). `awaiting_input` sengaja tidak disapu.
"""

import asyncio
import os
import time
from typing import Optional

from store import db, rpc

import logging

logger = logging.getLogger(__name__)

STATUS_IDLE = "idle"
STATUS_GENERATING = "generating"
STATUS_AWAITING_INPUT = "awaiting_input"

_WARN_INTERVAL_SECONDS = 60.0
_last_warn_at = 0.0


def _warn(message: str) -> None:
    global _last_warn_at
    now = time.monotonic()
    if now - _last_warn_at >= _WARN_INTERVAL_SECONDS:
        _last_warn_at = now
        logger.warning(f"{message}")


def set_ai_status(
    conversation_id: Optional[str],
    user_id: str,
    status: str,
    unread: Optional[bool] = None,
) -> bool:
    """Tulis status percakapan. Mengembalikan True bila baris ada dan berhasil ditulis. Tidak pernah melempar.

    `user_id` tidak dipakai (satu pengguna)."""

    if not conversation_id:
        return False
    sets, params = ["ai_status = ?"], [status]
    if unread is not None:
        sets.append("unread = ?")
        params.append(int(unread))
    try:
        return db.execute(f"UPDATE conversations SET {', '.join(sets)} WHERE id = ?", (*params, conversation_id)).rowcount > 0
    except Exception as exc:
        _warn(f"gagal menulis status {status} untuk {conversation_id}: {type(exc).__name__}")
        return False


def stale_max_age_minutes() -> int:
    try:
        return max(int(os.getenv("AI_STATUS_STALE_MINUTES", "15")), 1)
    except ValueError:
        return 15


def stale_sweep_interval_seconds() -> float:
    try:
        minutes = float(os.getenv("AI_STATUS_SWEEP_INTERVAL_MINUTES", "5"))
    except ValueError:
        minutes = 5.0
    return max(minutes, 1.0) * 60


def sweep_enabled() -> bool:
    return os.getenv("AI_STATUS_SWEEP_ENABLED", "true").strip().lower() not in ("0", "false", "no", "off")


def reset_stale_ai_status() -> int:
    """Sapu status `generating` yang basi. Mengembalikan jumlah baris yang disapu (0 bila gagal)."""

    try:
        return rpc.reset_stale_ai_status(stale_max_age_minutes())
    except Exception as exc:
        _warn(f"pembersih status basi dilewati: {type(exc).__name__}")
        return 0


async def stale_sweeper_loop() -> None:
    """Jalankan pembersih berkala (juga sekali saat start); tidak pernah menjatuhkan aplikasi."""
    while True:
        try:
            swept = await asyncio.to_thread(reset_stale_ai_status)
            if swept:
                logger.info(f"menyapu {swept} status generating basi")
        except Exception as exc:
            _warn(f"putaran pembersih gagal: {type(exc).__name__}")
        await asyncio.sleep(stale_sweep_interval_seconds())
