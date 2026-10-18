"""Pembersihan gambar incognito kedaluwarsa dan gambar percakapan yang dihapus.

Blob hanya dihapus lewat Storage API. Cursor per klien melanjutkan penelusuran
antarputaran, sehingga objek yang dipertahankan tidak menutupi objek berikutnya.
"""

from __future__ import annotations

import asyncio
import math
import os
import threading
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any
from weakref import WeakKeyDictionary

import sweeper_lease
from storage_utils import AI_GENERATED_BUCKET, incognito_retention_hours

import logging

logger = logging.getLogger(__name__)

BATCH = 500
PAGE_SIZE = 100
CONVERSATION_BATCH = 100
LIST_CALL_LIMIT = 100


@dataclass
class _Page:
    prefix: str
    depth: int
    offset: int = 0


@dataclass
class _ScanState:
    pending: list[_Page] = field(default_factory=list)


_states: WeakKeyDictionary[Any, _ScanState] = WeakKeyDictionary()
_scan_lock = threading.Lock()


def sweep_enabled() -> bool:
    return os.getenv("AI_IMAGE_SWEEP_ENABLED", "true").strip().lower() not in (
        "0", "false", "no", "off",
    )


def interval_seconds() -> float:
    try:
        hours: float = float(os.getenv("AI_IMAGE_SWEEP_INTERVAL_HOURS", "1"))
    except ValueError:
        hours = 1.0
    if not math.isfinite(hours) or hours <= 0:
        hours = 1.0
    return max(hours, 0.1) * 3600


def _uuid_segment(segment: str) -> str | None:
    try:
        return str(uuid.UUID(segment))
    except ValueError:
        return None


def _timestamp(value: Any) -> datetime | None:
    try:
        timestamp: datetime = value if isinstance(value, datetime) else datetime.fromisoformat(
            str(value).replace("Z", "+00:00")
        )
    except ValueError:
        return None
    if timestamp.tzinfo is None:
        timestamp = timestamp.replace(tzinfo=timezone.utc)
    return timestamp.astimezone(timezone.utc)


def _collect(bucket: Any, state: _ScanState, counts: dict[str, int]) -> list[dict[str, Any]]:
    """Batasi pembacaan dan lanjutkan halaman tersisa pada putaran berikutnya."""
    if not state.pending:
        state.pending.append(_Page("", 0))
    objects: list[dict[str, Any]] = []
    retry: list[_Page] = []
    remaining: int = BATCH
    calls: int = 0
    while state.pending and remaining > 0 and calls < LIST_CALL_LIMIT:
        page: _Page = state.pending.pop()
        limit: int = min(PAGE_SIZE, remaining)
        calls += 1
        try:
            entries: list[dict[str, Any]] = bucket.list(page.prefix, {
                "limit": limit,
                "offset": page.offset,
                "sortBy": {"column": "name", "order": "asc"},
            })
            if not isinstance(entries, list):
                raise ValueError("Daftar Storage tidak valid.")
        except Exception as exc:
            counts["failed"] += 1
            retry.append(page)
            remaining -= 1
            logger.warning(f"gagal membaca folder: {type(exc).__name__}")
            continue
        remaining -= max(len(entries), 1)
        if len(entries) == limit:
            state.pending.append(_Page(page.prefix, page.depth, page.offset + len(entries)))
        children: list[_Page] = []
        for entry in entries:
            name: Any = entry.get("name")
            if not isinstance(name, str) or not name or "/" in name or name in (".", ".."):
                continue
            path: str = f"{page.prefix}/{name}" if page.prefix else name
            folder: bool = entry.get("id") is None
            if page.depth == 0 and folder:
                children.append(_Page(path, 1))
            elif page.depth == 1 and folder:
                if name == "incognito" or _uuid_segment(name) is not None:
                    children.append(_Page(path, 2))
            elif page.depth == 2 and not folder:
                objects.append({**entry, "path": path})
        state.pending.extend(reversed(children))
    # Folder gagal dicoba lagi setelah folder lain yang sudah dijadwalkan.
    state.pending[0:0] = retry
    return objects


def _remove(bucket: Any, path: str, kind: str, counts: dict[str, int], removed: dict[str, int]) -> None:
    try:
        bucket.remove([path])
        counts[kind] += 1
        prefix: str = path.rsplit("/", 1)[0]
        removed[prefix] = removed.get(prefix, 0) + 1
    except Exception as exc:
        counts["failed"] += 1
        logger.warning(f"gagal menghapus gambar: {type(exc).__name__}")


def sweep_once(client: Any = None, now: datetime | None = None) -> dict[str, int]:
    """Satu putaran terbatas; kegagalan tidak menghapus objek yang belum terbukti yatim."""
    counts: dict[str, int] = {"incognito": 0, "orphaned": 0, "failed": 0}
    if not sweep_enabled():
        return counts
    if client is None:
        from rag import supabase as client
    current: datetime = now or datetime.now(timezone.utc)
    if current.tzinfo is None:
        current = current.replace(tzinfo=timezone.utc)
    retention_seconds: int = incognito_retention_hours() * 3600
    # Serialisasi cursor dalam satu proses; instance lain tetap aman karena remove idempoten.
    with _scan_lock:
        state: _ScanState = _states.setdefault(client, _ScanState())
        bucket: Any = client.storage.from_(AI_GENERATED_BUCKET)
        objects: list[dict[str, Any]] = _collect(bucket, state, counts)
        candidates: dict[str, list[tuple[str, str]]] = {}
        removed: dict[str, int] = {}
        for entry in objects:
            path: str = entry["path"]
            user_id, segment, _ = path.split("/")
            if segment == "incognito":
                created_at: datetime | None = _timestamp(entry.get("created_at"))
                if created_at is None:
                    counts["failed"] += 1
                    continue
                if (current - created_at).total_seconds() > retention_seconds:
                    _remove(bucket, path, "incognito", counts, removed)
            else:
                conversation_id: str | None = _uuid_segment(segment)
                if conversation_id is not None:
                    candidates.setdefault(user_id, []).append((path, conversation_id))

        for user_id, images in candidates.items():
            ids: list[str] = sorted({conversation_id for _, conversation_id in images})
            for offset in range(0, len(ids), CONVERSATION_BATCH):
                batch: list[str] = ids[offset:offset + CONVERSATION_BATCH]
                batch_ids: set[str] = set(batch)
                jobs: list[tuple[str, str]] = [image for image in images if image[1] in batch_ids]
                try:
                    rows: Any = client.table("conversations").select("id").eq(
                        "user_id", user_id
                    ).in_("id", batch).execute().data
                    if not isinstance(rows, list):
                        raise ValueError("Hasil pemeriksaan percakapan tidak valid.")
                    existing: set[str] = {str(uuid.UUID(row["id"])) for row in rows}
                except Exception as exc:
                    counts["failed"] += len(jobs)
                    logger.warning(f"gagal memeriksa percakapan: {type(exc).__name__}")
                    continue
                for path, conversation_id in jobs:
                    if conversation_id not in existing:
                        _remove(bucket, path, "orphaned", counts, removed)

        # Penghapusan sendiri menggeser offset halaman berikut dalam folder yang sama.
        # Pergeseran oleh instance lain mungkin menunda objek sampai siklus scan berikutnya.
        for page in state.pending:
            if page.depth == 2:
                page.offset = max(0, page.offset - removed.get(page.prefix, 0))
    return counts


async def sweeper_loop() -> None:
    """Jalankan Storage dan query sinkron di thread, lalu tunggu interval async."""
    while True:
        try:
            if await asyncio.to_thread(sweeper_lease.try_acquire, "ai_generated", interval_seconds()):
                counts: dict[str, int] = await asyncio.to_thread(sweep_once)
                if any(counts.values()):
                    logger.info(f"{counts}")
        except Exception as exc:
            logger.warning(f"putaran gagal: {type(exc).__name__}")
        await asyncio.sleep(interval_seconds())
