"""Pemadatan basis data (36.12c2). Aturan: ``docs/design/rencana-storage.md`` ST-5.

``works.db`` tidak pernah dihapus, hanya dipadatkan (``VACUUM`` di tempat). Urutannya: tolak bila ada pekerjaan; periksa ruang disk;
backup yang sudah diperiksa; ``VACUUM``; ``integrity_check``. Selama itu ``db._lock`` dipegang dan ``Gate`` menahan permintaan HTTP tanpa
memblokir event loop. Bukan tool agent dan tidak ada di akses jarak jauh.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import os
import shutil
import sqlite3
import tempfile
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import file_removal
import storage_clean
import storage_scan
from run_manager import manager as run_manager
from store import audit, db, maintenance

logger = logging.getLogger(__name__)

Rejected = storage_clean.Rejected
SUFFIX = "-before-compact"
RESERVE_BYTES = 200 * 1024**2
FAILED = "The database could not be compacted. Nothing was changed."
# Status "sedang berjalan" yang tersimpan di database; jawaban chat yang hidup ada di ``run_manager``.
RUNNING_ROWS = "SELECT " + " OR ".join(
    f"EXISTS(SELECT 1 FROM {table} WHERE status IN ('running'{extra}))"
    for table, extra in (
        ("background_runs", ""), ("agent_runs", ""), ("workflow_runs", ""), ("job_runs", ""),
        ("auto_continue_tasks", ""), ("agent_tasks", ""), ("subagent_runs", ", 'waiting'"),
    )
)


class Failed(Exception):
    """Pemadatan dibatalkan; pesannya aman ditampilkan."""


_thread: Optional[threading.Thread] = None
_state: dict[str, Any] = {"state": "idle", "freed_bytes": None, "message": None, "finished_at": None}
_sizes: dict[str, int] = {"size_bytes": 0, "reclaimable_bytes": 0}


def running() -> bool:
    return _state["state"] == "running"


storage_scan.cleaning = lambda: storage_clean._alive() or running()  # noqa: SLF001 - pindai tidak boleh jalan selagi memadatkan
storage_clean.compacting = running


def _db_bytes() -> int:
    total = 0
    for suffix in ("", "-wal"):
        with contextlib.suppress(OSError):
            total += os.stat(f"{db.db_path()}{suffix}").st_size
    return total


def view() -> dict[str, Any]:
    """Tidak pernah menunggu pemadatan: ukuran terakhir dipakai selama database terkunci."""
    if not running() and db._lock.acquire(timeout=0.5):  # noqa: SLF001
        try:
            conn = db.connection()
            free = conn.execute("PRAGMA freelist_count").fetchone()[0] * conn.execute("PRAGMA page_size").fetchone()[0]
            _sizes.update(size_bytes=_db_bytes(), reclaimable_bytes=free)
        finally:
            db._lock.release()  # noqa: SLF001
    return {**_state, **_sizes}


def _work_running() -> bool:
    return any(not run.finished for run in list(run_manager.runs.values())) or bool(db.scalar(RUNNING_ROWS))


def _check_space() -> None:
    """Puncak pemakaian: backup + WAL berisi salinan VACUUM di disk data, berkas kerja VACUUM di TEMP, masing-masing sebesar database."""
    size, data, temp = _db_bytes(), db.data_dir(), Path(tempfile.gettempdir())
    if os.stat(data).st_dev == os.stat(temp).st_dev:
        needs = [(data, 3 * size)]
    else:
        needs = [(data, 2 * size), (temp, size)]
    for folder, need in needs:
        if shutil.disk_usage(folder).free < need + RESERVE_BYTES:
            gigabytes = (need + RESERVE_BYTES) / 1024**3
            raise Rejected(409, "not_enough_space", f"Not enough free disk space. Free at least {gigabytes:.1f} GB on the drive that holds {folder} and try again.")


def start() -> dict[str, Any]:
    global _thread
    with storage_scan._lock:  # noqa: SLF001 - kunci yang sama dengan pemindai dan pembersih
        scanning = storage_scan._thread is not None and storage_scan._thread.is_alive()  # noqa: SLF001
        if running() or scanning or storage_clean._alive():  # noqa: SLF001
            raise Rejected(409, "compact_busy", "Wait for the current storage scan, cleanup or compaction to finish.")
        previous = dict(_state)
        _state.update(state="running", freed_bytes=None, message=None, finished_at=None)  # sejak di sini ``Gate`` menahan permintaan baru
    try:
        if _work_running():
            raise Rejected(409, "work_running", "Something is still running. Wait for answers and tasks to finish, then try again.")
        _check_space()
        _thread = threading.Thread(target=_work, name="storage-compact", daemon=True)
        _thread.start()
    except BaseException:
        _state.update(previous)
        raise
    return view()


def wait(timeout: float) -> bool:
    thread = _thread
    if thread is not None:
        thread.join(timeout)
    return thread is None or not thread.is_alive()


def reset() -> None:
    """Untuk tes: tunggu selesai lalu kembali ke keadaan awal."""
    global _thread
    wait(60)
    _thread = None
    _state.update(state="idle", freed_bytes=None, message=None, finished_at=None)
    _sizes.update(size_bytes=0, reclaimable_bytes=0)


def _checkpoint(conn: sqlite3.Connection) -> None:
    conn.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchall()


def _healthy(conn: sqlite3.Connection) -> bool:
    return [row[0] for row in conn.execute("PRAGMA integrity_check")] == ["ok"]


def _verify_backup(path: Path) -> None:
    conn = sqlite3.connect(db.readonly_uri(path), uri=True)
    try:
        db._load_vec(conn)  # noqa: SLF001 - tabel vec0 ikut diperiksa
        version = db.connection().execute("PRAGMA user_version").fetchone()[0]
        if not _healthy(conn) or conn.execute("PRAGMA user_version").fetchone()[0] != version:
            raise Failed("backup check failed")
    finally:
        db.VEC_LOADED.discard(id(conn))
        conn.close()


def _make_backup(folder: Path) -> Path:
    """Backup lewat jalur yang sudah ada; baru mendapat nama ``.db`` setelah lolos pemeriksaan."""
    for leftover in folder.glob(f"works-*{SUFFIX}.db.partial*"):  # sisa proses yang mati di tengah backup
        with contextlib.suppress(OSError):
            leftover.unlink()
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    final, counter = folder / f"works-{stamp}{SUFFIX}.db", 1
    while final.exists():
        counter += 1
        final = folder / f"works-{stamp}-{counter}{SUFFIX}.db"
    partial = final.with_name(final.name + ".partial")
    try:
        maintenance.backup_database(partial)
        _verify_backup(partial)
        os.replace(partial, final)
    except Exception as exc:
        logger.warning("backup before compaction failed: %s", type(exc).__name__)
        with contextlib.suppress(OSError):
            partial.unlink(missing_ok=True)
        raise Failed("The safety backup could not be made or checked, so the database was not compacted. Nothing was changed.") from None
    return final


def _vacuum(conn: sqlite3.Connection) -> None:
    conn.execute("VACUUM")


def _compact() -> tuple[int, Path]:
    """Dipanggil selagi ``db._lock`` dipegang. Mengembalikan (byte terbebaskan, backup)."""
    if _work_running():
        raise Failed("Compaction stopped because something started running. Nothing was changed. Try again when it finishes.")
    conn = db.connection()
    _checkpoint(conn)
    before = _db_bytes()
    if not _healthy(conn):
        raise Failed("The database failed its health check, so it was not compacted. Nothing was changed.")
    backup = _make_backup(db.data_dir() / "backups")
    _vacuum(conn)  # gagal = SQLite membatalkannya sendiri; database tetap seperti semula
    try:
        _checkpoint(conn)
        healthy = _healthy(conn)
    except sqlite3.Error:
        healthy = False
    if not healthy:
        raise Failed(f"The database was compacted but failed its health check. Restore the backup {backup.name} in Settings, under Data & backups.")
    return max(0, before - _db_bytes()), backup


def _recycle_older(keep: Path) -> None:
    """Satu backup pra-pemadatan cukup; yang lama ke Recycle Bin, tidak pernah dihapus permanen. Backup lain tidak disentuh."""
    for old in keep.parent.glob(f"works-*{SUFFIX}.db"):
        if old != keep:
            try:
                file_removal.recycle(old, db.data_dir())
            except (file_removal.Refused, OSError) as exc:
                logger.warning("older compaction backup was left: %s", type(exc).__name__)


def _work() -> None:
    state, freed, message, backup = "error", None, FAILED, None
    try:
        with db._lock:  # noqa: SLF001 - satu koneksi bersama: pemakai lain menunggu, bukan "database is locked"
            freed, backup = _compact()
            _recycle_older(backup)
        state, message = "done", None
    except Failed as exc:
        message = str(exc)
    except Exception as exc:  # noqa: BLE001
        logger.warning("compaction failed: %s", type(exc).__name__)
    finally:
        audit.record_quietly(
            "storage_compact", "exec", "approved", actor="user", summary=f"Database compaction: {state}",
            detail={"outcome": state, "freed_bytes": freed, "backup": backup.name if backup else None},
        )
        _state.update(state=state, freed_bytes=freed, message=message, finished_at=db.now_iso())


class Gate:
    """ASGI murni: selama pemadatan permintaan HTTP ditahan (bukan ditolak), kecuali yang tidak menyentuh database."""

    OPEN = {("GET", "/api/storage"), ("POST", "/api/storage/compact")}

    def __init__(self, asgi_app) -> None:
        self.app = asgi_app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope["method"] != "OPTIONS" and scope["path"] not in ("/", "/health") and (scope["method"], scope["path"]) not in self.OPEN:
            while running():
                await asyncio.sleep(0.1)
        await self.app(scope, receive, send)
