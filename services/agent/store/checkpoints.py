"""Checkpoint berkas tanpa git (Fase 15.1-d): salinan berkas target sebelum diubah agent, dan retensinya.

Isi berkas disimpan ber-hash (SHA-256) di ``files/checkpoints/<2 hex>/<hash>``: berkas dengan isi sama berbagi satu blob. Tiap tindakan menulis
satu baris ``checkpoints`` per berkas (``existed`` = 0 untuk berkas yang belum ada, supaya rollback dapat menghapusnya). Rollback itu sendiri ada di 15.1-e.

Retensi (PLAN 3.4): 30 hari atau total 2 GB, yang lebih dulu; blob yang tidak lagi dirujuk baris mana pun dihapus dari disk.
"""

from __future__ import annotations

import hashlib
import logging
import os
import re
import tempfile
import threading
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterable, Optional

from store import db

_lock = threading.RLock()  # snapshot (tulis blob + sisip baris) dan prune/sweep (hapus blob) tidak boleh berselang-seling (21.7-2b, G-16)

logger = logging.getLogger(__name__)

RETENTION_DAYS = 30
MAX_TOTAL_BYTES = 2 * 1024**3
BLOB_FOLDER = "checkpoints"
_CHUNK = 1024 * 1024
ORPHAN_GRACE_SECONDS = 600  # blob baru tanpa baris (snapshot sedang berjalan) tidak disapu
_HASH = re.compile(r"^[0-9a-f]{64}$")


def _locked(function):
    import functools

    @functools.wraps(function)
    def wrapper(*args, **kwargs):
        with _lock:
            return function(*args, **kwargs)

    return wrapper


def _blob_path(blob_hash: str) -> Path:
    """Path blob dari hash; hash divalidasi dulu (hanya 64 heksadesimal) dan jalurnya dijaga ``chat_files.blob_path`` agar tidak keluar dari folder files."""
    if not isinstance(blob_hash, str) or not _HASH.match(blob_hash):
        raise ValueError("hash blob tidak valid")
    from chat_files import blob_path

    return blob_path(f"{BLOB_FOLDER}/{blob_hash[:2]}/{blob_hash}")


def read_blob(blob_hash: str) -> bytes:
    """Isi blob, diverifikasi terhadap hash-nya: blob rusak/ditukar tidak boleh menimpa berkas pengguna (21.6-10, H-24)."""
    data = _blob_path(blob_hash).read_bytes()
    if hashlib.sha256(data).hexdigest() != blob_hash:
        raise ValueError("isi blob tidak cocok dengan hash-nya")
    return data


def blob_exists(blob_hash: str) -> bool:
    return _blob_path(blob_hash).is_file()


def _store_blob(source: str) -> tuple[str, int]:
    """Salin ``source`` ke penyimpanan blob sambil menghitung hash (tanpa memuat seluruh berkas ke memori). Mengembalikan (hash, ukuran)."""
    root = _blob_path("0" * 64).parents[1]
    root.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256()
    size = 0
    handle, scratch = tempfile.mkstemp(dir=root, prefix=".tmp-")
    try:
        with os.fdopen(handle, "wb") as out, open(source, "rb") as src:
            while chunk := src.read(_CHUNK):
                digest.update(chunk)
                size += len(chunk)
                out.write(chunk)
        blob_hash = digest.hexdigest()
        target = _blob_path(blob_hash)
        if target.exists():
            os.unlink(scratch)
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            os.replace(scratch, target)
        return blob_hash, size
    except BaseException:
        try:
            os.unlink(scratch)
        except OSError:
            pass
        raise


def ready() -> bool:
    """Penyimpanan salinan bisa ditulis? Dipakai mode Auto: tanpa salinan untuk rollback, perubahan berkas tidak jalan otomatis (tetap kartu)."""
    try:
        directory = _blob_path("0" * 64).parents[1]
        directory.mkdir(parents=True, exist_ok=True)
        probe = directory / f".ready-{os.getpid()}"
        probe.write_bytes(b"1")
        probe.unlink()
        return True
    except OSError:
        return False


@_locked
def snapshot(
    paths: Iterable[Path | str],
    *,
    tool: str,
    conversation_id: Optional[str] = None,
    task_id: Optional[str] = None,
    channel: str = "desktop",
    side_chat_id: Optional[str] = None,
    label: Optional[str] = None,
) -> list[dict[str, Any]]:
    """Catat kondisi berkas SEBELUM diubah. Semua blob ditulis dulu, baru barisnya dimasukkan dalam satu transaksi: bila ada yang gagal
    (``OSError``) tidak ada baris yang tersisa dan pemanggil membatalkan tindakannya. Folder dilewati; berkas yang belum ada dicatat ``existed`` = 0."""
    prepared: list[tuple[str, int, Optional[str], int]] = []
    seen: set[str] = set()
    for item in paths:
        path = str(item)
        if path in seen or os.path.isdir(path):
            continue
        seen.add(path)
        if not os.path.exists(path):
            prepared.append((path, 0, None, 0))
        elif os.path.getsize(path) > MAX_TOTAL_BYTES:
            prepared.append((path, 1, None, os.path.getsize(path)))  # lebih besar dari kuota: tidak disalin
        else:
            blob_hash, size = _store_blob(path)
            prepared.append((path, 1, blob_hash, size))
    results: list[dict[str, Any]] = []
    with db.transaction():
        for path, existed, blob_hash, size in prepared:
            cursor = db.execute(
                "INSERT INTO checkpoints (conversation_id, task_id, channel, tool, path, existed, blob_hash, size, side_chat_id, label) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (conversation_id, task_id, channel, tool, path, existed, blob_hash, size, side_chat_id, label),
            )
            results.append({"id": int(cursor.lastrowid), "path": path, "existed": bool(existed), "blob_hash": blob_hash, "size": size})
    return results


lock = _lock  # pembersih penyimpanan memeriksa ulang dan menghapus tanpa snapshot baru di tengahnya


@_locked
def clear() -> int:
    """Hapus semua catatan checkpoint (pembersih penyimpanan, 36.12c); berkas blob dihapus pemanggil."""
    return int(db.execute("DELETE FROM checkpoints").rowcount or 0)


def total_bytes() -> int:
    """Total ukuran blob yang dirujuk (blob berisi sama dihitung sekali)."""
    return int(db.scalar("SELECT COALESCE(SUM(size), 0) FROM (SELECT MAX(size) AS size FROM checkpoints WHERE blob_hash IS NOT NULL GROUP BY blob_hash)") or 0)


@_locked
def _sweep_blobs(grace_seconds: float = ORPHAN_GRACE_SECONDS) -> int:
    """Hapus blob di disk yang tidak dirujuk baris mana pun (termasuk sisa berkas sementara) dan lebih tua dari ``grace_seconds``:
    snapshot menulis blob dulu baru barisnya, jadi blob yang baru dibuat belum tentu sudah punya baris."""
    root = _blob_path("0" * 64).parents[1]
    if not root.is_dir() or _linked(root):
        return 0
    live = {row["blob_hash"] for row in db.rows("SELECT DISTINCT blob_hash FROM checkpoints WHERE blob_hash IS NOT NULL")}
    found: list[Path] = []
    for folder, folders, files in os.walk(root):
        folders[:] = [name for name in folders if not _linked(os.path.join(folder, name))]  # os.walk mengikuti junction Windows
        found.extend(Path(folder, name) for name in folders + files)
    removed = 0
    for path in sorted(found, reverse=True):
        try:
            if path.is_file() and path.name not in live:
                if time.time() - path.stat().st_mtime < grace_seconds:
                    continue
                path.unlink()
                removed += 1
            elif path.is_dir() and not any(path.iterdir()):
                path.rmdir()
        except OSError:
            continue
    return removed


def _linked(path: Path | str) -> bool:
    return os.path.islink(path) or os.path.isjunction(path)


@_locked
def prune(now: Optional[datetime] = None, orphan_grace_seconds: float = ORPHAN_GRACE_SECONDS) -> dict[str, int]:
    """Retensi: hapus baris lebih tua dari 30 hari, lalu baris tertua sampai total blob <= 2 GB. Blob yang baru kehilangan baris terakhirnya
    dihapus segera; blob yatim lain (tanpa baris) hanya bila lebih tua dari ``orphan_grace_seconds``."""
    moment = now or datetime.now(timezone.utc)
    cutoff = (moment - timedelta(days=RETENTION_DAYS)).strftime("%Y-%m-%dT%H:%M:%S.%f+00:00")
    freed: set[str] = set()

    def drop(where: str, params: tuple) -> int:
        freed.update(row["blob_hash"] for row in db.rows(f"SELECT DISTINCT blob_hash FROM checkpoints WHERE blob_hash IS NOT NULL AND {where}", params))
        return int(db.execute(f"DELETE FROM checkpoints WHERE {where}", params).rowcount or 0)

    rows = drop("created_at < ?", (cutoff,))
    while total_bytes() > MAX_TOTAL_BYTES:
        oldest = db.row("SELECT id FROM checkpoints ORDER BY created_at, id LIMIT 1")
        if not oldest:
            break
        rows += drop("id = ?", (oldest["id"],))
    live = {row["blob_hash"] for row in db.rows("SELECT DISTINCT blob_hash FROM checkpoints WHERE blob_hash IS NOT NULL")}
    blobs = 0
    for blob_hash in freed - live:
        try:
            _blob_path(blob_hash).unlink()
            blobs += 1
        except OSError:
            pass
    return {"rows": rows, "blobs": blobs + _sweep_blobs(orphan_grace_seconds)}


@_locked
def record_created(
    paths: Iterable[Path | str],
    *,
    tool: str,
    conversation_id: Optional[str] = None,
    task_id: Optional[str] = None,
    channel: str = "desktop",
    side_chat_id: Optional[str] = None,
    label: Optional[str] = None,
) -> int:
    """Catat berkas yang SUDAH dibuat alat (shell) sebagai ``existed`` = 0, tanpa blob: Roll back menghapusnya, seperti berkas baru dari ``write_file``."""
    rows = [(conversation_id, task_id, channel, tool, str(path), 0, None, 0, side_chat_id, label) for path in dict.fromkeys(str(p) for p in paths)]
    with db.transaction():
        for row in rows:
            db.execute("INSERT INTO checkpoints (conversation_id, task_id, channel, tool, path, existed, blob_hash, size, side_chat_id, label) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", row)
    return len(rows)
