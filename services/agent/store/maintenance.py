"""Perawatan data lokal: backup database dan penyapu blob yatim (Fase 1b)."""

from __future__ import annotations

import logging
import time
from pathlib import Path

from store import db

logger = logging.getLogger(__name__)

# Blob yang baru ditulis bisa belum punya baris DB (upload sedang berjalan); jangan disapu sebelum lewat masa tenggang.
ORPHAN_GRACE_SECONDS = 3600
CHAT_UPLOADS = "chat-uploads"
AI_GENERATED = "ai-generated"
INCOGNITO = "incognito"  # dibersihkan terpisah oleh storage_utils.purge_incognito_images


def backup_database(destination: str | Path) -> Path:
    """Salin database yang konsisten ke ``destination`` (``VACUUM INTO``; aman saat aplikasi berjalan).

    Menolak menimpa file yang sudah ada. Hanya database; folder ``files/`` disalin terpisah oleh pemanggil.
    Backup **tidak membawa rahasia**: tabel ``secrets`` dikosongkan di salinan (API key diisi ulang di GUI saat restore); ``.env`` bukan bagian backup.
    """
    target = Path(destination)
    if target.exists():
        raise FileExistsError(f"backup tujuan sudah ada: {target}")
    target.parent.mkdir(parents=True, exist_ok=True)
    with db._lock:  # noqa: SLF001 - VACUUM tidak boleh berjalan di dalam transaksi aplikasi
        db.connection().execute("VACUUM INTO ?", (str(target),))
    _strip_secrets(target)
    return target


def _strip_secrets(target: Path) -> None:
    """Hapus nilai rahasia dari salinan backup, lalu padatkan agar sisa halaman terenkripsi ikut hilang."""
    import sqlite3

    conn = sqlite3.connect(str(target))
    try:
        conn.isolation_level = None
        try:
            conn.execute("DELETE FROM secrets")
        except sqlite3.OperationalError:  # database tanpa tabel secrets (sebelum migrasi 0010)
            return
        conn.execute("VACUUM")
    finally:
        conn.close()


def sweep_orphan_blobs(now: float | None = None, grace_seconds: float = ORPHAN_GRACE_SECONDS) -> int:
    """Hapus blob di ``files/`` yang tidak lagi dirujuk database. Mengembalikan jumlah file terhapus; tidak pernah melempar.

    * ``chat-uploads/``: blob yang tidak punya baris ``chat_files`` berstatus ``stored``.
    * ``ai-generated/<conversation_id>/``: blob milik percakapan yang sudah dihapus (folder ``incognito`` dilewati).
    """
    cutoff = (time.time() if now is None else now) - grace_seconds
    root = db.files_dir()
    removed = 0
    try:
        live_uploads = {row["storage_path"] for row in db.rows("SELECT storage_path FROM chat_files WHERE status = 'stored' AND storage_path IS NOT NULL")}
        live_conversations = {row["id"] for row in db.rows("SELECT id FROM conversations")}
        for path in _blobs(root / CHAT_UPLOADS):
            if path.relative_to(root).as_posix() not in live_uploads:
                removed += _remove_if_old(path, cutoff)
        ai_root = root / AI_GENERATED
        if ai_root.is_dir():
            for folder in ai_root.iterdir():
                if folder.is_dir() and folder.name != INCOGNITO and folder.name not in live_conversations:
                    for path in _blobs(folder):
                        removed += _remove_if_old(path, cutoff)
        _prune_empty_dirs(root / CHAT_UPLOADS)
        _prune_empty_dirs(ai_root)
    except OSError as exc:
        logger.warning("penyapu blob yatim berhenti: %s", type(exc).__name__)
    return removed


def _blobs(folder: Path) -> list[Path]:
    return [path for path in folder.rglob("*") if path.is_file()] if folder.is_dir() else []


def _remove_if_old(path: Path, cutoff: float) -> int:
    try:
        if path.stat().st_mtime < cutoff:
            path.unlink()
            return 1
    except OSError as exc:
        logger.warning("gagal menghapus blob yatim: %s", type(exc).__name__)
    return 0


def _prune_empty_dirs(folder: Path) -> None:
    if not folder.is_dir():
        return
    for path in sorted((p for p in folder.rglob("*") if p.is_dir() and p.name != INCOGNITO), reverse=True):
        try:
            path.rmdir()  # hanya berhasil bila kosong
        except OSError:
            pass
