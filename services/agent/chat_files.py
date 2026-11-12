"""
chat_files.py

Simpan lampiran chat ke disk lokal (`<WORKS_DATA_DIR>/files/chat-uploads/<conversation_id>/<file_id>`) +
metadata di tabel SQLite `chat_files` (Fase 5 rencana penyimpanan file). Semua kegagalan penyimpanan
TIDAK boleh menggagalkan chat: file dilewati dan dicatat di log.

Aturan: file > CHAT_FILE_STORE_MAX_MB (default 2) tidak disimpan (tetap diproses AI),
kuota total CHAT_FILES_QUOTA_MB (default 50) dihitung dari baris `stored`,
retensi CHAT_FILE_RETENTION_DAYS (default 7; <= 0 = tanpa kedaluwarsa).
Incognito tidak pernah memanggil modul ini. Penyapu file kedaluwarsa tidak dibawa ke Works (lihat
docs/PLAN.md, Fase 1b); `expires_at` hanya menandai file yang tidak lagi disuntikkan ke prompt.
"""

import hashlib
import mimetypes
import os
import re
import tempfile
import threading
import uuid
from pathlib import Path
from typing import Optional

from store import db

import logging

logger = logging.getLogger(__name__)

CHAT_FILES_DIRNAME = "chat-uploads"
MB = 1024 * 1024


def _env_mb(name: str, default: float) -> int:
    try:
        return int(float(os.getenv(name, str(default))) * MB)
    except ValueError:
        return int(default * MB)


def store_max_bytes() -> int:
    return _env_mb("CHAT_FILE_STORE_MAX_MB", 2)


def quota_bytes() -> int:
    return _env_mb("CHAT_FILES_QUOTA_MB", 50)


def retention_days() -> int:
    try:
        return int(os.getenv("CHAT_FILE_RETENTION_DAYS", "7"))
    except ValueError:
        return 7


def _expires_at() -> str:
    days = retention_days()
    return db.now_iso((days if days > 0 else 36500) * 86400)


def blob_path(storage_path: str) -> Path:
    """Path absolut blob dari `storage_path` relatif; menolak path yang keluar dari folder files."""
    root = db.files_dir().resolve()
    target = (root / storage_path).resolve()
    if root != target and root not in target.parents:
        raise ValueError("storage_path di luar folder files")
    return target


def read_blob(storage_path: str) -> bytes:
    return blob_path(storage_path).read_bytes()


def remove_blob(storage_path: str) -> None:
    blob_path(storage_path).unlink(missing_ok=True)


def _write_blob(storage_path: str, data: bytes) -> None:
    target = blob_path(storage_path)
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists():
        raise FileExistsError(str(target))  # tidak menimpa blob yang sudah ada
    handle, scratch = tempfile.mkstemp(dir=target.parent, prefix=".tmp-")  # tulis ke berkas sementara lalu tukar: tidak ada blob parsial (21.7-2, E-15)
    try:
        with os.fdopen(handle, "wb") as out:
            out.write(data)
        os.replace(scratch, target)
    except BaseException:
        try:
            os.unlink(scratch)
        except OSError:
            pass
        raise


_quota_lock = threading.Lock()


def expire_due(now_iso: Optional[str] = None) -> int:
    """Tandai berkas tersimpan yang lewat ``expires_at`` sebagai ``expired`` dan hapus blobnya, sehingga kuota terbebas dan unduhan menjawab 410 (21.7-9, E-13).

    Baris dibiarkan (nama dan digest tetap terbaca di riwayat); hanya isi di disk yang dibuang. Mengembalikan jumlah baris yang ditandai."""
    now = now_iso or db.now_iso()
    due = db.rows("SELECT id, storage_path FROM chat_files WHERE status = 'stored' AND expires_at IS NOT NULL AND expires_at < ?", (now,))
    marked = 0
    for row in due:
        with _quota_lock:
            if not db.execute("UPDATE chat_files SET status = 'expired' WHERE id = ? AND status = 'stored'", (row["id"],)).rowcount:
                continue
        marked += 1
        if row.get("storage_path"):
            try:
                remove_blob(row["storage_path"])
            except Exception as exc:  # noqa: BLE001 - blob yatim disapu sweep_orphan_blobs
                logger.warning(f"gagal membuang blob kedaluwarsa: {type(exc).__name__}")
    return marked

_MIME_RE = re.compile(r"^[a-z0-9][a-z0-9!#$&^_.+-]{0,63}/[a-z0-9][a-z0-9!#$&^_.+-]{0,127}$")
MAX_NAME_CHARS = 200


def clean_file_name(value) -> str:
    """Nama berkas dari klien: tanpa folder, tanpa karakter kontrol, panjang terbatas (21.7-4b, E-16)."""
    text = re.sub(r"[\x00-\x1f\x7f]", "", str(value or "")).replace("\\", "/").split("/")[-1].strip()
    return text[:MAX_NAME_CHARS] or "file"


def clean_mime_type(value) -> Optional[str]:
    """MIME dari klien hanya dipakai bila bentuknya ``tipe/subtipe`` yang sah (tanpa parameter, spasi, atau kontrol)."""
    text = str(value or "").strip().lower()
    return text if _MIME_RE.match(text) else None


def _used_bytes() -> int:
    return int(db.scalar("SELECT COALESCE(SUM(size), 0) FROM chat_files WHERE status = 'stored'") or 0)


def store_chat_files(
    conversation_id: str,
    candidates: list[dict],
    on_stored=None,
) -> list[dict]:
    """
    `candidates`: [{"name", "mime_type", "path"}] (path = berkas sementara di disk).
    Mengembalikan daftar metadata untuk `messages.attachments`:
    [{"file_id"?, "name", "mime_type", "size", "stored": bool}]. Urutan sama dengan input.
        """
    limit = store_max_bytes()
    quota = quota_bytes()
    used: Optional[int] = None
    result: list[dict] = []

    for candidate in candidates:
        name = clean_file_name(candidate.get("name"))
        mime = clean_mime_type(candidate.get("mime_type")) or mimetypes.guess_type(name)[0]
        entry = {"name": name, "mime_type": mime, "size": 0, "stored": False}
        result.append(entry)
        try:
            on_disk = os.path.getsize(candidate["path"])
            if on_disk > limit:  # terlalu besar: tidak dibaca ke memori (21.7-4, E-14)
                entry["size"] = on_disk
                continue
            with open(candidate["path"], "rb") as handle:
                data = handle.read()
        except OSError as exc:
            logger.warning(f"gagal membaca berkas lampiran: {type(exc).__name__}")
            continue
        entry["size"] = len(data)
        if not data or len(data) > limit:
            continue
        try:
            with _quota_lock:
                used = _used_bytes()  # dihitung ulang di bawah kunci: unggahan serentak tidak melampaui kuota (21.7-2b, E-15)
                if used + len(data) > quota:
                    logger.warning(f"kuota penyimpanan penuh; berkas tidak disimpan")
                    continue
                file_id = str(uuid.uuid4())
                path = f"{CHAT_FILES_DIRNAME}/{conversation_id}/{file_id}"
                _write_blob(path, data)
                try:
                    db.insert(
                        "chat_files",
                        {
                            "id": file_id,
                            "conversation_id": conversation_id,
                            "name": name,
                            "mime_type": mime,
                            "size": len(data),
                            "content_hash": hashlib.sha256(data).hexdigest(),
                            "storage_path": path,
                            "expires_at": _expires_at(),
                        },
                    )
                except Exception:
                    # Jangan tinggalkan blob yatim bila baris metadata gagal.
                    try:
                        remove_blob(path)
                    except Exception as cleanup_exc:
                        logger.warning(f"gagal membersihkan blob yatim: {type(cleanup_exc).__name__}")
                    raise
                used += len(data)
            entry["file_id"] = file_id
            entry["stored"] = True
            if on_stored is not None:
                try:
                    on_stored(entry, data)
                except Exception as hook_exc:
                    logger.warning(f"on_stored gagal: {type(hook_exc).__name__}")
        except Exception as exc:
            logger.warning(f"gagal menyimpan berkas lampiran: {type(exc).__name__}")
    return result


def link_files_to_message(attachments: list[dict], message_id: str) -> None:
    """Isi `chat_files.message_id` setelah pesan pengguna tersimpan (kegagalan hanya dicatat)."""
    ids = [item["file_id"] for item in attachments if item.get("file_id")]
    if not ids:
        return
    try:
        marks = ", ".join("?" for _ in ids)
        db.execute(f"UPDATE chat_files SET message_id = ? WHERE id IN ({marks})", (message_id, *ids))
    except Exception as exc:
        logger.warning(f"gagal menautkan file ke pesan: {type(exc).__name__}")
