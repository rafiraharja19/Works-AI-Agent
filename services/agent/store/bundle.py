"""Backup lengkap = database + folder ``files/`` (lampiran dan gambar AI) dalam satu ZIP tanpa kompresi (Fase 12.0).

Backup ``.db`` lama tetap bisa dipulihkan (hanya database). Backup tidak membawa rahasia (lihat ``maintenance.backup_database``).
"""

from __future__ import annotations

import os
import shutil
import tempfile
import uuid
import zipfile
from pathlib import Path, PurePosixPath
from typing import Optional

from store import db
from store.maintenance import RestoreError, backup_database, restore_database

DB_ENTRY = "works.db"
FILES_PREFIX = "files/"
MAX_RESTORE_BYTES = 4 * 1024**3  # batas isi terdekompresi yang dideklarasikan ZIP (zip-bomb; 21.7-9, AB-11-05)
RESTORE_SPACE_MARGIN = 64 * 1024**2


def create_bundle(destination: str | Path) -> Path:
    """Tulis ZIP berisi ``works.db`` (konsisten, tanpa rahasia) dan seluruh ``files/``. Menolak menimpa file yang ada."""
    target = Path(destination)
    if target.exists():
        raise FileExistsError(f"the backup destination already exists: {target}")
    target.parent.mkdir(parents=True, exist_ok=True)
    root = db.files_dir()
    with tempfile.TemporaryDirectory(prefix="works-bundle-") as scratch:
        snapshot = backup_database(Path(scratch) / DB_ENTRY)
        partial = target.with_name(target.name + ".part")
        try:
            with zipfile.ZipFile(partial, "w", compression=zipfile.ZIP_STORED, allowZip64=True) as archive:
                archive.write(snapshot, DB_ENTRY)
                if root.is_dir():
                    for path in sorted(root.rglob("*")):
                        if path.is_file() and not path.is_symlink():
                            archive.write(path, FILES_PREFIX + path.relative_to(root).as_posix())
            partial.replace(target)
        finally:
            partial.unlink(missing_ok=True)
    return target


def _safe_entries(archive: zipfile.ZipFile) -> list[zipfile.ZipInfo]:
    """Hanya ``works.db`` dan ``files/...`` yang boleh ada; nama dengan ``..``, jalur mutlak, atau huruf drive ditolak."""
    entries: list[zipfile.ZipInfo] = []
    for info in archive.infolist():
        if info.is_dir():
            continue
        name = info.filename
        parts = PurePosixPath(name).parts
        if name != DB_ENTRY and not (name.startswith(FILES_PREFIX) and len(parts) >= 2):
            raise RestoreError("This ZIP file is not a Works backup.")
        # AB-11-01: huruf drive / alur data (`C:`, `a:b`) di bagian MANA PUN, bukan hanya yang pertama; di Windows `root / "C:/x"` keluar dari root.
        if name.startswith("/") or "\\" in name or "\x00" in name or any(part in ("", ".", "..") or ":" in part for part in name.split("/")):
            raise RestoreError("The backup contains an unsafe path.")
        entries.append(info)
    if not any(info.filename == DB_ENTRY for info in entries):
        raise RestoreError("This ZIP file is not a Works backup.")
    return entries


def _copy_limited(src, out, limit: int) -> None:
    """Salin paling banyak ``limit`` byte; ZIP yang isinya melebihi ukuran yang dideklarasikan ditolak."""
    copied = 0
    while True:
        chunk = src.read(1024 * 1024)
        if not chunk:
            return
        copied += len(chunk)
        if copied > limit:
            raise RestoreError("The backup is damaged (a file is larger than it says).")
        out.write(chunk)


def _swap_in(stage: Path, root: Path) -> Optional[Path]:
    """Pasang ``stage`` sebagai ``files/``; folder lama dipindah ke samping dan dikembalikan jalurnya (None bila belum ada).

    Gagal di tengah = keadaan semula dipulihkan dan ``RestoreError`` dilempar (di Windows folder tidak bisa dipindah selama ada berkas yang terbuka)."""
    old = root.with_name(f"{root.name}.before-restore-{uuid.uuid4().hex[:8]}") if root.exists() else None
    try:
        if old is not None:
            os.replace(root, old)
        try:
            os.replace(stage, root)
        except BaseException:
            if old is not None:
                os.replace(old, root)
            raise
    except OSError as exc:
        raise RestoreError("Some files are in use. Close any previews and try the restore again.") from exc
    return old


def _swap_back(old: Optional[Path], root: Path) -> None:
    """Batalkan ``_swap_in``: buang folder baru dan kembalikan yang lama."""
    shutil.rmtree(root, ignore_errors=True)
    if old is not None:
        os.replace(old, root)


def restore_bundle(source: str | Path, safety_copy: str | Path) -> dict:
    """Pulihkan database dan ``files/`` dari ZIP. Keadaan sekarang disimpan dulu ke ``safety_copy`` (ZIP juga).

    Urutan: periksa ZIP dan database di dalamnya (tanpa menyentuh data) → simpan salinan pengaman → timpa database →
    ganti isi ``files/``. Melempar ``RestoreError`` sebelum menyentuh apa pun bila backup tidak layak.
    """
    source = Path(source)
    if not source.is_file():
        raise RestoreError("Backup not found.")
    try:
        archive = zipfile.ZipFile(source)
    except zipfile.BadZipFile as exc:
        raise RestoreError("This file is not a valid ZIP.") from exc
    with archive, tempfile.TemporaryDirectory(prefix="works-restore-") as scratch:
        entries = _safe_entries(archive)
        files_root = db.files_dir().resolve()
        for info in entries:  # lapis kedua, SEBELUM menyentuh data: hasil akhir tiap entri harus tetap di bawah files/
            if info.filename != DB_ENTRY and files_root not in (files_root / PurePosixPath(info.filename).relative_to("files")).resolve().parents:
                raise RestoreError("The backup contains an unsafe path.")
        if archive.testzip() is not None:
            raise RestoreError("The backup is damaged (the ZIP check failed).")
        declared = sum(info.file_size for info in entries)
        if declared > MAX_RESTORE_BYTES:
            raise RestoreError("The backup is too large to restore.")
        root = db.files_dir()
        root.parent.mkdir(parents=True, exist_ok=True)
        if shutil.disk_usage(root.parent).free < declared + RESTORE_SPACE_MARGIN:
            raise RestoreError("There is not enough free disk space to restore this backup.")
        staged = Path(scratch) / DB_ENTRY
        with archive.open(DB_ENTRY) as src, staged.open("wb") as out:
            _copy_limited(src, out, next(info.file_size for info in entries if info.filename == DB_ENTRY))
        # Semua berkas diekstrak ke folder baru SEBELUM database atau ``files/`` yang ada disentuh: ekstraksi gagal = data lama utuh (21.7-9, AB-11-05).
        stage = Path(tempfile.mkdtemp(prefix=".restore-files-", dir=root.parent))
        try:
            restored = 0
            for info in entries:
                if info.filename == DB_ENTRY:
                    continue
                dest = stage / PurePosixPath(info.filename).relative_to("files")
                dest.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(info) as src, dest.open("wb") as out:
                    _copy_limited(src, out, info.file_size)
                restored += 1
            # Pemeriksaan database dilakukan restore_database SEBELUM menimpa; salinan pengaman ZIP dibuat setelah lolos periksa.
            create_bundle(safety_copy)
            # ``files/`` ditukar LEBIH DULU (bisa gagal di Windows bila ada berkas terbuka, database belum disentuh); bila database lalu gagal, ``files/`` dikembalikan,
            # jadi hasil akhir selalu sepasang database dan berkas yang serasi (21.9-2, R-05).
            previous = _swap_in(stage, root)
            try:
                summary = restore_database(staged, Path(scratch) / "db-safety.db")
            except BaseException:
                _swap_back(previous, root)
                raise
            if previous is not None:
                shutil.rmtree(previous, ignore_errors=True)
        finally:
            shutil.rmtree(stage, ignore_errors=True)
    return {**summary, "files_restored": restored}
