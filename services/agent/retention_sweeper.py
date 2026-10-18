"""Penyapu retensi data kedaluwarsa (Phase 270, keputusan K10).

Idempoten dan aman dijalankan berulang / oleh beberapa instance sekaligus (setiap langkah hanya menghapus baris yang sudah lewat batas):

- `pending_tool_calls` yang tidak disentuh lebih dari `PENDING_TOOL_CALL_RETENTION_DAYS` (default 7): pertanyaan ask_user yang tak pernah dijawab.
  Percakapannya dikembalikan dari `awaiting_input` ke `idle` (hanya bila masih `awaiting_input`) SEBELUM baris jeda dihapus; bila pengembalian gagal,
  baris dibiarkan dan dicoba lagi pada putaran berikut (lampu status tidak boleh nyangkut).
- `visual_events` yang lebih lama dari `VISUAL_EVENTS_RETENTION_DAYS` (default 90): telemetri penggunaan visual tanpa isi pesan.

Antrean `storage_cleanup_queue` dan lampiran chat kedaluwarsa sudah disapu oleh `chat_files_sweeper`; gambar AI incognito oleh `ai_generated_sweeper`.
Sakelar: `RETENTION_SWEEP_ENABLED` (default true), `RETENTION_SWEEP_INTERVAL_HOURS` (default 6). Retensi <= 0 mematikan langkah terkait.
Log hanya memuat id baris dan nama tipe exception.
"""

import asyncio
import logging
import os
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import sweeper_lease

logger = logging.getLogger(__name__)

BATCH = 200
MAX_BATCHES_PER_ROUND = 5
STATUS_AWAITING_INPUT = "awaiting_input"
STATUS_IDLE = "idle"


def sweep_enabled() -> bool:
    return os.getenv("RETENTION_SWEEP_ENABLED", "true").strip().lower() not in ("0", "false", "no", "off")


def interval_seconds() -> float:
    try:
        hours = float(os.getenv("RETENTION_SWEEP_INTERVAL_HOURS", "6"))
    except ValueError:
        hours = 6.0
    return max(hours, 0.1) * 3600


def _days(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, str(default)))
    except ValueError:
        return default


def pending_retention_days() -> int:
    return _days("PENDING_TOOL_CALL_RETENTION_DAYS", 7)


def visual_events_retention_days() -> int:
    return _days("VISUAL_EVENTS_RETENTION_DAYS", 90)


def _sweep_pending_calls(client: Any, cutoff_iso: str, counts: dict) -> None:
    try:
        rows = (
            client.table("pending_tool_calls")
            .select("id, conversation_id")
            .lt("updated_at", cutoff_iso)
            .order("updated_at")
            .limit(BATCH)
            .execute()
            .data
            or []
        )
    except Exception as exc:
        counts["failed"] += 1
        logger.warning("retention: gagal membaca pending_tool_calls: %s", type(exc).__name__)
        return

    for row in rows:
        try:
            if row.get("conversation_id"):
                client.table("conversations").update({"ai_status": STATUS_IDLE}).eq("id", row["conversation_id"]).eq(
                    "ai_status", STATUS_AWAITING_INPUT
                ).execute()
                counts["status_reset"] += 1
            client.table("pending_tool_calls").delete().eq("id", row["id"]).execute()
            counts["pending_calls"] += 1
        except Exception as exc:
            counts["failed"] += 1
            logger.warning("retention: gagal menyapu pending %s: %s", row.get("id"), type(exc).__name__)


def _sweep_visual_events(client: Any, cutoff_iso: str, counts: dict) -> None:
    for _ in range(MAX_BATCHES_PER_ROUND):
        try:
            rows = client.table("visual_events").select("id").lt("created_at", cutoff_iso).limit(BATCH).execute().data or []
            if not rows:
                return
            ids = [row["id"] for row in rows]
            client.table("visual_events").delete().in_("id", ids).execute()
        except Exception as exc:
            counts["failed"] += 1
            logger.warning("retention: gagal menyapu visual_events: %s", type(exc).__name__)
            return
        counts["visual_events"] += len(ids)
        if len(ids) < BATCH:
            return


def sweep_once(client: Any = None, now: Optional[datetime] = None) -> dict:
    """Satu putaran sapu. Mengembalikan {"pending_calls", "status_reset", "visual_events", "failed"}."""
    counts = {"pending_calls": 0, "status_reset": 0, "visual_events": 0, "failed": 0}
    if not sweep_enabled():
        return counts
    if client is None:
        from rag import supabase as client
    current = now or datetime.now(timezone.utc)

    if pending_retention_days() > 0:
        _sweep_pending_calls(client, (current - timedelta(days=pending_retention_days())).isoformat(), counts)
    if visual_events_retention_days() > 0:
        _sweep_visual_events(client, (current - timedelta(days=visual_events_retention_days())).isoformat(), counts)
    return counts


async def sweeper_loop() -> None:
    """Jalankan sweep_once berkala; tidak pernah menjatuhkan aplikasi."""
    while True:
        try:
            if await asyncio.to_thread(sweeper_lease.try_acquire, "retention", interval_seconds()):
                counts = await asyncio.to_thread(sweep_once)
                if any(counts.values()):
                    logger.info("retention: %s", counts)
        except Exception as exc:
            logger.warning("retention: putaran gagal: %s", type(exc).__name__)
        await asyncio.sleep(interval_seconds())
