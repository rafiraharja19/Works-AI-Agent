"""
conversation_status.py

Status AI per percakapan untuk lampu indikator di sidebar riwayat /bot (Phase 175).
Kolom `conversations.ai_status` / `unread` / `ai_status_at` dibuat migrasi Phase 174 di repo database.

- Penulisan bersifat BEST-EFFORT: kegagalan (mis. migrasi belum diterapkan, jaringan) tidak boleh menggagalkan chat;
  hanya dicatat ke log, dibatasi satu baris per menit agar log tidak banjir.
- Percakapan incognito tidak punya baris (conversation_id None) -> tidak ada penulisan.
- Pemanggil menjamin status akhir ditulis tepat sekali di `finally` (lihat `_stream_chat_response`), sehingga
  lampu hijau tidak nyangkut saat koneksi putus / dibatalkan / error.
- `reset_stale_ai_status` (RPC service role) menyapu turn `generating` yang mati tanpa sempat menulis `idle`
  (restart server). `awaiting_input` sengaja tidak disapu.
"""

import asyncio
import os
import time
from typing import Optional

import sweeper_lease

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


RETRY_DELAY_SECONDS = 0.25


def _is_transient_network_error(exc: BaseException) -> bool:
    try:
        import httpx
    except ImportError:  # pragma: no cover - httpx selalu ada (dependensi supabase)
        return False
    return isinstance(exc, httpx.TransportError)


def set_ai_status(
    conversation_id: Optional[str],
    user_id: str,
    status: str,
    unread: Optional[bool] = None,
    client=None,
) -> bool:
    """Tulis status percakapan milik `user_id`. Mengembalikan True bila berhasil. Tidak pernah melempar."""

    if not conversation_id:
        return False
    payload: dict = {"ai_status": status}
    if unread is not None:
        payload["unread"] = unread
    try:
        if client is None:
            from rag import supabase as client
        last_error: Optional[Exception] = None
        for attempt in range(2):
            try:
                client.table("conversations").update(payload).eq("id", conversation_id).eq("user_id", user_id).execute()
                return True
            except Exception as exc:
                last_error = exc
                # Satu percobaan ulang untuk galat jaringan sesaat (mis. httpx.ReadError pada koneksi yang diputus Supabase);
                # penulisan ini idempoten, dan status `generating` yang gagal diturunkan baru disapu setelah 15 menit.
                if attempt == 0 and _is_transient_network_error(exc):
                    time.sleep(RETRY_DELAY_SECONDS)
                    continue
                raise
        raise last_error  # pragma: no cover - loop selalu return/raise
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


def reset_stale_ai_status(client=None) -> int:
    """Panggil RPC `reset_stale_ai_status`. Mengembalikan jumlah baris yang disapu (0 bila gagal)."""

    try:
        if client is None:
            from rag import supabase as client
        result = client.rpc("reset_stale_ai_status", {"p_max_age": f"{stale_max_age_minutes()} minutes"}).execute()
        data = result.data
        return int(data) if isinstance(data, (int, float)) else 0
    except Exception as exc:
        _warn(f"pembersih status basi dilewati: {type(exc).__name__}")
        return 0


async def stale_sweeper_loop() -> None:
    """Jalankan pembersih berkala (juga sekali saat start); tidak pernah menjatuhkan aplikasi."""
    while True:
        try:
            if await asyncio.to_thread(sweeper_lease.try_acquire, "ai_status", stale_sweep_interval_seconds()):
                swept = await asyncio.to_thread(reset_stale_ai_status)
                if swept:
                    logger.info(f"menyapu {swept} status generating basi")
        except Exception as exc:
            _warn(f"putaran pembersih gagal: {type(exc).__name__}")
        await asyncio.sleep(stale_sweep_interval_seconds())
