"""
chat_files_sweeper.py

Penyapu lampiran chat (Fase 6 rencana penyimpanan file). Idempoten dan aman dijalankan berulang /
oleh beberapa instance sekaligus:

- baris `status='deleted'` (percakapan induk dihapus; ditandai trigger DB) -> hapus blob lalu hapus baris;
- baris `status='stored'` yang `expires_at` lewat -> hapus blob lalu tandai `expired` (baris dipertahankan
  agar tile bisa menampilkan "kedaluwarsa");
- antrean `storage_cleanup_queue` (diisi trigger DB saat baris `chat_files` terhapus langsung atau lewat kaskade hapus akun)
  -> hapus blob lewat Storage API lalu hapus baris antrean; gagal -> `attempts` + `last_error`, maksimal 10 percobaan.

Blob HANYA dihapus lewat Storage API (bukan SQL). Bila penghapusan blob gagal, baris dibiarkan supaya dicoba
lagi pada putaran berikut. Sakelar: CHAT_FILE_SWEEP_ENABLED (default true) mematikan seluruh penyapu;
CHAT_FILE_RETENTION_DAYS <= 0 mematikan hanya penghapusan berdasarkan kedaluwarsa.
"""

import asyncio
import os
from datetime import datetime, timezone
from typing import Optional

import sweeper_lease
from chat_files import CHAT_FILES_BUCKET, retention_days

import logging

logger = logging.getLogger(__name__)

BATCH = 200
QUEUE_TABLE = "storage_cleanup_queue"
QUEUE_MAX_ATTEMPTS = 10


def sweep_enabled() -> bool:
    return os.getenv("CHAT_FILE_SWEEP_ENABLED", "true").strip().lower() not in ("0", "false", "no", "off")


def interval_seconds() -> float:
    try:
        hours = float(os.getenv("CHAT_FILE_SWEEP_INTERVAL_HOURS", "1"))
    except ValueError:
        hours = 1.0
    return max(hours, 0.1) * 3600


def _select(client, status: str, now_iso: Optional[str]) -> list[dict]:
    query = client.table("chat_files").select("id, storage_path, status").eq("status", status)
    if now_iso is not None:
        query = query.lt("expires_at", now_iso)
    return query.limit(BATCH).execute().data or []


def sweep_once(client=None, now: Optional[datetime] = None) -> dict:
    """Satu putaran sapu. Mengembalikan {"expired": n, "deleted": n, "failed": n}."""
    counts = {"expired": 0, "deleted": 0, "failed": 0}
    if not sweep_enabled():
        return counts
    if client is None:
        from rag import supabase as client
    now_iso = (now or datetime.now(timezone.utc)).isoformat()

    jobs: list[tuple[dict, str]] = [(row, "deleted") for row in _select(client, "deleted", None)]
    if retention_days() > 0:
        jobs += [(row, "expired") for row in _select(client, "stored", now_iso)]

    for row, outcome in jobs:
        try:
            if row.get("storage_path"):
                client.storage.from_(CHAT_FILES_BUCKET).remove([row["storage_path"]])
            if outcome == "deleted":
                # Kosongkan path dulu: trigger DB memasukkan path baris yang dihapus ke antrean pembersihan, padahal blob-nya
                # baru saja dihapus di atas.
                client.table("chat_files").update({"storage_path": None}).eq("id", row["id"]).execute()
                client.table("chat_files").delete().eq("id", row["id"]).execute()
            else:
                client.table("chat_files").update({"status": "expired", "storage_path": None}).eq(
                    "id", row["id"]
                ).execute()
            counts[outcome] += 1
        except Exception as exc:
            counts["failed"] += 1
            logger.warning(f"gagal menyapu {row.get('id')}: {type(exc).__name__}")

    _drain_cleanup_queue(client, counts)
    return counts


def _drain_cleanup_queue(client, counts: dict) -> None:
    """Hapus blob yang diantrekan trigger DB saat baris `chat_files` hilang (hapus langsung/kaskade hapus akun).

    Hanya bucket `chat-uploads` yang diproses; baris dengan `attempts` >= QUEUE_MAX_ATTEMPTS dibiarkan untuk diperiksa manual.
    Kunci `queued` pada hasil hanya muncul bila ada baris yang berhasil dikuras.
    """
    try:
        rows = (
            client.table(QUEUE_TABLE)
            .select("id, bucket_id, storage_path, attempts")
            .lt("attempts", QUEUE_MAX_ATTEMPTS)
            .order("enqueued_at")
            .limit(BATCH)
            .execute()
            .data
            or []
        )
    except Exception as exc:
        counts["failed"] += 1
        logger.warning(f"gagal membaca antrean pembersihan: {type(exc).__name__}")
        return

    for row in rows:
        try:
            if row.get("bucket_id") != CHAT_FILES_BUCKET:
                raise ValueError("bucket tidak dikenal")
            client.storage.from_(CHAT_FILES_BUCKET).remove([row["storage_path"]])
            client.table(QUEUE_TABLE).delete().eq("id", row["id"]).execute()
            counts["queued"] = counts.get("queued", 0) + 1
        except Exception as exc:
            counts["failed"] += 1
            logger.warning(f"antrean {row.get('id')} gagal: {type(exc).__name__}")
            try:
                client.table(QUEUE_TABLE).update(
                    {"attempts": int(row.get("attempts") or 0) + 1, "last_error": f"{type(exc).__name__}: {exc}"[:500]}
                ).eq("id", row["id"]).execute()
            except Exception:
                pass


async def sweeper_loop() -> None:
    """Jalankan sweep_once berkala; tidak pernah menjatuhkan aplikasi."""
    while True:
        try:
            if await asyncio.to_thread(sweeper_lease.try_acquire, "chat_files", interval_seconds()):
                counts = await asyncio.to_thread(sweep_once)
                if any(counts.values()):
                    logger.info(f"{counts}")
        except Exception as exc:
            logger.warning(f"putaran gagal: {type(exc).__name__}")
        await asyncio.sleep(interval_seconds())
