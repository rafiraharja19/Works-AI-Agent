"""Pemulihan database yang rusak (T16-19).

Bila ``works.db`` tidak bisa dibuka (``database disk image is malformed``), backend tidak boleh mati tanpa pesan atau membiarkan UI jatuh. ``main.lifespan``
masuk mode terkunci ``db_corrupt`` (seperti ``db_newer``) dan dua rute pemulihan tetap hidup. Pemulihan:

* memilih backup ``.db`` terbaru yang lolos ``PRAGMA quick_check`` (backup resmi tidak membawa rahasia);
* memindahkan berkas rusak menjadi ``works.db.korup-<stempel>`` (+ ``-wal``/``-shm``), TIDAK PERNAH menghapusnya;
* menyalin backup ke ``works.db`` dan memasang kembali rahasia yang masih bisa diselamatkan dari byte berkas rusak: token Fernet yang menyusul nama
  rahasia dan benar-benar terdekripsi oleh master key Credential Manager. Nilai tidak pernah dibaca ke teks, dicetak, atau dicatat.
"""

from __future__ import annotations

import re
import shutil
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import folder_gate
from store import db

DAMAGE_MARKERS = ("malformed", "not a database", "file is encrypted", "disk image")
_TOKEN_RE = rb"(gAAAA[A-Za-z0-9_\-=]{60,})"
_MCP_NAME_RE = rb"mcp_env_[0-9a-f]{16}"


class RecoveryError(RuntimeError):
    """Pemulihan tidak bisa dilakukan (mis. tidak ada backup yang sehat); pesan aman ditampilkan."""


def is_damage(exc: BaseException) -> bool:
    """``True`` untuk galat SQLite yang berarti berkas rusak (bukan terkunci atau salah pakai)."""
    return isinstance(exc, sqlite3.DatabaseError) and any(marker in str(exc).lower() for marker in DAMAGE_MARKERS)


def backups_folder() -> Path:
    return db.data_dir() / "backups"


def _extract_zip_db(path: Path, dest_dir: Path) -> Path | None:
    """AB-11-03: backup bundel ``.zip`` memuat ``works.db``; ekstrak ke ``dest_dir`` (tanpa menyentuh data). None bila bukan bundel Works."""
    import zipfile

    try:
        with zipfile.ZipFile(path) as archive:
            if "works.db" not in archive.namelist():
                return None
            target = dest_dir / "works.db"
            with archive.open("works.db") as source, target.open("wb") as out:
                shutil.copyfileobj(source, out)
            return target
    except (OSError, zipfile.BadZipFile):
        return None


def _healthy(path: Path) -> bool:
    if path.suffix.lower() == ".zip":
        import tempfile

        if not path.is_file():
            return False
        with tempfile.TemporaryDirectory(prefix="works-restore-") as scratch:
            extracted = _extract_zip_db(path, Path(scratch))
            return extracted is not None and _healthy(extracted)
    if not path.is_file() or path.stat().st_size == 0:
        return False
    try:
        connection = sqlite3.connect(db.readonly_uri(path), uri=True)
        try:
            return connection.execute("PRAGMA quick_check").fetchone()[0] == "ok"
        finally:
            connection.close()
    except sqlite3.Error:
        return False


def usable_backups(folder: Path | None = None) -> list[Path]:
    """Backup ``.db`` yang sehat, terbaru dulu (nama berurutan waktu: ``works-YYYYMMDD-HHMMSS...``)."""
    folder = folder or backups_folder()
    if not folder.is_dir():
        return []
    names = sorted((p for p in [*folder.glob("works-*.db"), *folder.glob("works-*.zip")] if p.is_file()), key=lambda p: p.name, reverse=True)
    return [p for p in names if _healthy(p)]


def salvage_secrets(files: list[Path]) -> dict[str, str]:
    """``{nama: ciphertext}`` rahasia yang masih terbaca dari byte berkas rusak dan terdekripsi oleh master key. Nilai asli tidak dibaca keluar."""
    import secret_store

    try:
        fernet = secret_store._fernet()  # noqa: SLF001 - kunci hanya dipakai untuk memvalidasi token
    except Exception:  # noqa: BLE001 - tanpa master key tidak ada yang bisa divalidasi
        return {}
    blob = b""
    for path in files:
        try:
            blob += path.read_bytes()
        except OSError:
            continue
    names = [name.encode() for name in secret_store.KNOWN_SECRETS]
    pattern = re.compile(b"(" + b"|".join([*(re.escape(n) for n in names), _MCP_NAME_RE]) + b").{0,40}?" + _TOKEN_RE, re.S)
    found: dict[str, str] = {}
    for match in pattern.finditer(blob):
        name, token = match.group(1).decode(), match.group(2)
        for length in range(len(token), 60, -1):  # baris berikutnya (last4, waktu) ikut tertangkap: pangkas sampai terdekripsi
            try:
                fernet.decrypt(token[:length])
            except Exception:  # noqa: BLE001
                continue
            found[name] = token[:length].decode()
            break
    return found


def status() -> dict[str, Any]:
    backups = usable_backups()
    return {"damaged": True, "backups": [p.name for p in backups], "newest": backups[0].name if backups else None, "folder": str(backups_folder())}


def _quarantine(path: Path, stamp: str) -> Path | None:
    if not path.exists():
        return None
    target = path.with_name(f"{path.name}.korup-{stamp}")
    counter = 1
    while target.exists():
        counter += 1
        target = path.with_name(f"{path.name}.korup-{stamp}-{counter}")
    path.rename(target)
    return target


_restore_lock = threading.Lock()


def restore_latest() -> dict[str, Any]:
    """Pulihkan dari backup sehat terbaru. Berkas rusak dipindah (bukan dihapus); proses harus dimulai ulang sesudahnya.

    Hanya satu pemulihan pada satu waktu: yang kedua ditolak, sebab dua pemulihan serentak bisa menghilangkan rahasia yang diselamatkan (21.7-2b, G-14)."""
    if not _restore_lock.acquire(blocking=False):
        raise RecoveryError("A restore is already running.")
    try:
        return _restore_latest_locked()
    finally:
        _restore_lock.release()


def _restore_latest_locked() -> dict[str, Any]:
    backups = usable_backups()
    if not backups:
        raise RecoveryError("There is no healthy backup to restore from.")
    source = backups[0]
    target = Path(db.db_path())
    db.close()  # jaga-jaga: tidak boleh ada pegangan terbuka saat berkas dipindah
    salvaged = salvage_secrets([target, target.with_name(target.name + "-wal")])
    try:  # izin yang masih terbaca dari database rusak; gagal = tidak ada yang dihidupkan lagi
        damaged = sqlite3.connect(db.readonly_uri(target), uri=True)
        try:
            granted = folder_gate.snapshot(damaged)
        finally:
            damaged.close()
    except sqlite3.Error:
        granted = ([], {})
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d")
    moved = [m for m in (_quarantine(target, stamp), _quarantine(target.with_name(target.name + "-wal"), stamp), _quarantine(target.with_name(target.name + "-shm"), stamp)) if m]
    if source.suffix.lower() == ".zip":
        import tempfile

        with tempfile.TemporaryDirectory(prefix="works-restore-") as scratch:
            extracted = _extract_zip_db(source, Path(scratch))
            if extracted is None:
                raise RecoveryError("The backup bundle does not contain a database.")
            shutil.copy2(extracted, target)
    else:
        shutil.copy2(source, target)
    restored: list[str] = []
    connection = sqlite3.connect(target)
    try:
        for name, ciphertext in salvaged.items():
            connection.execute(
                "INSERT OR REPLACE INTO secrets (name, ciphertext, last4, created_at, updated_at) VALUES (?, ?, '', datetime('now'), datetime('now'))",
                (name, ciphertext),
            )
            restored.append(name)
        skipped = folder_gate.prune(connection, granted)
        connection.commit()
        if connection.execute("PRAGMA quick_check").fetchone()[0] != "ok":
            raise RecoveryError("The restored database did not pass its integrity check.")
    finally:
        connection.close()
    return {"restored_from": source.name, "quarantined": [m.name for m in moved], "secrets_restored": sorted(restored), "skipped_folders": skipped}
