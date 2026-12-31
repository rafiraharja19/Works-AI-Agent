"""Perawatan data lokal: backup database dan penyapu blob yatim (Fase 1b)."""

from __future__ import annotations

import contextlib
import logging
import os
import re
import time
import uuid
from collections.abc import Callable, Iterator
from pathlib import Path

from permissions import is_link_like
from pid_alive import parent_alive
from store import db

logger = logging.getLogger(__name__)

# Blob yang baru ditulis bisa belum punya baris DB (upload sedang berjalan); jangan disapu sebelum lewat masa tenggang.
ORPHAN_GRACE_SECONDS = 3600
CHAT_UPLOADS = "chat-uploads"
AI_GENERATED = "ai-generated"
INCOGNITO = "incognito"  # dibersihkan terpisah oleh storage_utils.purge_incognito_images


# Nama sementara cadangan: <nama akhir>.partial-<pid penulis>-<acak>, beserta berkas pendamping SQLite.
SIDECARS = ("", "-journal", "-wal", "-shm")
PARTIAL_NAME = re.compile(
    r"works-\d{8}-\d{6}(-\d+)*(-before-restore|-before-compact|-pre-migrate-v\d+|-pre-catalog-sync)?\.(db|zip)\.partial-(\d{1,9})-[0-9a-f]{8}(-journal|-wal|-shm)?"
)


@contextlib.contextmanager
def staged_file(final: Path) -> Iterator[Path]:
    """Tulis ke nama sementara; nama akhir baru ada bila blok selesai tanpa galat. Tidak menimpa berkas yang ada (``os.rename`` di Windows)."""
    partial = final.with_name(f"{final.name}.partial-{os.getpid()}-{uuid.uuid4().hex[:8]}")
    try:
        yield partial
        os.rename(partial, final)
    finally:
        for suffix in SIDECARS:
            with contextlib.suppress(OSError):
                Path(f"{partial}{suffix}").unlink(missing_ok=True)


def copy_database(conn, target: Path, check: Callable[[Path], None] | None = None) -> Path:
    """``VACUUM INTO`` + buang rahasia + periksa, semuanya pada nama sementara. Dipakai semua jalur cadangan database."""
    with staged_file(target) as partial:
        with db._lock:  # noqa: SLF001 - VACUUM tidak boleh berjalan di dalam transaksi aplikasi
            conn.execute("VACUUM INTO ?", (str(partial),))
        _strip_secrets(partial)
        _check_copy(partial)
        if check is not None:
            check(partial)
    return target


def _check_copy(path: Path) -> None:
    import sqlite3

    conn = sqlite3.connect(db.readonly_uri(path), uri=True)
    try:
        db._load_vec(conn)  # noqa: SLF001 - tabel vec0 ikut diperiksa
        healthy = [row[0] for row in conn.execute("PRAGMA quick_check")] == ["ok"]
        carries = conn.execute("SELECT 1 FROM sqlite_master WHERE name = 'secrets'").fetchone() and conn.execute("SELECT 1 FROM secrets LIMIT 1").fetchone()
        if not healthy or carries:
            raise sqlite3.DatabaseError("the backup copy did not pass its check")
    finally:
        db.VEC_LOADED.discard(id(conn))
        conn.close()


def sweep_backup_partials(folder: Path | None = None) -> int:
    """Hapus sisa cadangan sementara milik proses yang sudah mati. Hanya nama yang cocok persis; tautan tidak disentuh."""
    folder = folder or db.data_dir() / "backups"
    removed = 0
    try:
        entries = list(folder.iterdir())
    except OSError:
        return 0
    for entry in entries:
        match = PARTIAL_NAME.fullmatch(entry.name)
        if match is None or is_link_like(entry) or not entry.is_file() or parent_alive(int(match.group(4))):
            continue
        try:
            entry.unlink()
            removed += 1
        except OSError as exc:
            logger.warning("sisa cadangan tidak terhapus: %s", type(exc).__name__)
    return removed


def backup_database(destination: str | Path, check: Callable[[Path], None] | None = None) -> Path:
    """Salin database yang konsisten ke ``destination`` (``VACUUM INTO``; aman saat aplikasi berjalan).

    Menolak menimpa file yang sudah ada. Hanya database; folder ``files/`` disalin terpisah oleh pemanggil.
    Backup **tidak membawa rahasia**: tabel ``secrets`` dikosongkan di salinan (API key diisi ulang di GUI saat restore); ``.env`` bukan bagian backup.
    """
    target = Path(destination)
    if target.exists():
        raise FileExistsError(f"the backup destination already exists: {target}")
    target.parent.mkdir(parents=True, exist_ok=True)
    return copy_database(db.connection(), target, check)


def _strip_secrets(target: Path) -> None:
    """Hapus nilai rahasia dari salinan backup, lalu padatkan agar sisa halaman terenkripsi ikut hilang."""
    import sqlite3

    conn = sqlite3.connect(str(target))
    try:
        conn.isolation_level = None
        try:
            conn.execute("DELETE FROM secrets")
        except sqlite3.OperationalError as exc:
            if "no such table" not in str(exc).lower():  # galat lain (terkunci, I/O): salinan masih membawa rahasia, jangan dibiarkan
                conn.close()
                target.unlink(missing_ok=True)
                raise
            return  # database tanpa tabel secrets (sebelum migrasi 0010)
        conn.execute("VACUUM")
    finally:
        conn.close()


def linked(path: Path | str) -> bool:
    """Symlink atau junction Windows (``is_symlink`` saja tidak mengenali junction)."""
    return os.path.islink(path) or os.path.isjunction(path)


def walk(folder: Path) -> Iterator[tuple[Path, list[str], list[str]]]:
    """``os.walk`` yang tidak pernah melewati tautan, termasuk bila ``folder`` sendiri tautan; tautan juga tidak didaftar."""
    if linked(folder):
        return
    for current, dirs, names in os.walk(folder):
        dirs[:] = [name for name in dirs if not linked(os.path.join(current, name))]
        yield Path(current), dirs, [name for name in names if not linked(os.path.join(current, name))]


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
        if ai_root.is_dir() and not linked(ai_root):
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
    return [path for current, _, names in walk(folder) for name in names if (path := current / name).is_file()]


def _remove_if_old(path: Path, cutoff: float) -> int:
    try:
        if path.stat().st_mtime < cutoff:
            path.unlink()
            return 1
    except OSError as exc:
        logger.warning("gagal menghapus blob yatim: %s", type(exc).__name__)
    return 0


def _prune_empty_dirs(folder: Path) -> None:
    for path in sorted((current / name for current, dirs, _ in walk(folder) for name in dirs if name != INCOGNITO), reverse=True):
        try:
            path.rmdir()  # hanya berhasil bila kosong
        except OSError:
            pass


class RestoreError(RuntimeError):
    """Backup tidak dapat dipulihkan; pesan aman ditampilkan ke pengguna."""


def restore_database(source: str | Path, safety_copy: str | Path) -> dict:
    """Pulihkan database aktif dari ``source`` (hasil ``backup_database``).

    Urutan yang menjaga data: (1) periksa backup (``integrity_check``, berisi skema Works, tidak lebih baru dari kode); (2) simpan salinan
    pengaman database SEKARANG ke ``safety_copy``; (3) timpa isi koneksi aktif lewat API backup SQLite saat kunci DB dipegang;
    (4) kembalikan baris ``secrets`` milik komputer ini (backup tidak membawa rahasia, jadi API key tidak hilang); (5) naikkan skema
    bila backup lebih lama. Mengembalikan ringkasan; melempar ``RestoreError`` sebelum menyentuh data bila backup tidak layak.
    """
    import sqlite3

    import folder_gate
    from store import migrate

    source = Path(source)
    if not source.is_file():
        raise RestoreError("Backup not found.")
    probe = sqlite3.connect(db.readonly_uri(source), uri=True)
    try:
        try:
            if probe.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise RestoreError("The backup is damaged (the integrity check failed).")
            if probe.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'conversations'").fetchone() is None:
                raise RestoreError("This file is not a Works backup.")
            version = int(probe.execute("PRAGMA user_version").fetchone()[0])
        except sqlite3.DatabaseError as exc:
            raise RestoreError("This file is not a valid database.") from exc
    finally:
        probe.close()
    if version > migrate.latest_version():
        raise RestoreError("This backup was made by a newer version of Works; update the app first.")

    import shutil
    import tempfile

    # AB-11-04: naikkan skema pada SALINAN dulu. Bila migrasi gagal, database aktif dan rahasianya belum tersentuh.
    with tempfile.TemporaryDirectory(prefix="works-restore-") as scratch:
        staged = Path(scratch) / "restore.db"
        shutil.copy2(source, staged)
        staged_conn = sqlite3.connect(str(staged))
        try:
            staged_conn.execute("PRAGMA foreign_keys = ON")
            migrate.migrate(staged_conn)
            staged_conn.commit()
        except RestoreError:
            raise
        except Exception as exc:  # noqa: BLE001 - galat migrasi apa pun = backup tidak layak; data aktif utuh
            raise RestoreError("This backup could not be upgraded to the current version.") from exc
        finally:
            staged_conn.close()

        backup_database(safety_copy)
        with db._lock:  # noqa: SLF001 - tidak boleh ada transaksi aplikasi lain selama penimpaan
            live = db.connection()
            granted = folder_gate.snapshot(live)
            try:
                saved_secrets = [tuple(row) for row in live.execute("SELECT name, ciphertext, last4, created_at, updated_at FROM secrets")]
            except sqlite3.OperationalError:
                saved_secrets = []
            source_conn = sqlite3.connect(str(staged))
            try:
                source_conn.backup(live)
            finally:
                source_conn.close()
            try:
                live.execute("PRAGMA journal_mode = WAL")
                live.execute("PRAGMA foreign_keys = ON")
                migrate.migrate(live)  # no-op bila salinan sudah terbaru
            finally:
                # rahasia komputer ini dikembalikan APA PUN yang terjadi di atas
                live.execute("DELETE FROM secrets")
                live.executemany("INSERT INTO secrets (name, ciphertext, last4, created_at, updated_at) VALUES (?, ?, ?, ?, ?)", saved_secrets)
                skipped = folder_gate.prune(live, granted)
            conversations = int(live.execute("SELECT count(*) FROM conversations").fetchone()[0])
            messages = int(live.execute("SELECT count(*) FROM messages").fetchone()[0])
    return {"restored_version": version, "conversations": conversations, "messages": messages, "secrets_kept": len(saved_secrets), "skipped_folders": skipped}
