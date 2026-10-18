"""
chat_files.py

Simpan lampiran chat ke bucket privat `chat-uploads` + metadata di tabel `chat_files`
(Fase 5 rencana penyimpanan file). Semua kegagalan penyimpanan TIDAK boleh
menggagalkan chat: file dilewati dan dicatat di log.

Aturan: file > CHAT_FILE_STORE_MAX_MB (default 2) tidak disimpan (tetap diproses AI),
kuota total per pengguna CHAT_FILES_QUOTA_MB (default 50) dihitung dari baris `stored`,
retensi CHAT_FILE_RETENTION_DAYS (default 7; <= 0 = tanpa kedaluwarsa).
Incognito tidak pernah memanggil modul ini.
"""

import hashlib
import mimetypes
import os
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

import logging

logger = logging.getLogger(__name__)

CHAT_FILES_BUCKET = "chat-uploads"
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
    delta = timedelta(days=days if days > 0 else 36500)
    return (datetime.now(timezone.utc) + delta).isoformat()


def _used_bytes(client, user_id: str) -> int:
    rows = (
        client.table("chat_files")
        .select("size")
        .eq("user_id", user_id)
        .eq("status", "stored")
        .execute()
        .data
        or []
    )
    return sum(int(row.get("size") or 0) for row in rows)


def store_chat_files(
    user_id: str,
    conversation_id: str,
    candidates: list[dict],
    client=None,
    on_stored=None,
) -> list[dict]:
    """
    `candidates`: [{"name", "mime_type", "path"}] (path = berkas sementara di disk).
    Mengembalikan daftar metadata untuk `messages.attachments`:
    [{"file_id"?, "name", "mime_type", "size", "stored": bool}]. Urutan sama dengan input.
    """
    if client is None:
        from rag import supabase as client  # impor malas: tes memakai klien palsu

    limit = store_max_bytes()
    quota = quota_bytes()
    used: Optional[int] = None
    result: list[dict] = []

    for candidate in candidates:
        name = candidate.get("name") or "file"
        mime = candidate.get("mime_type") or mimetypes.guess_type(name)[0]
        entry = {"name": name, "mime_type": mime, "size": 0, "stored": False}
        result.append(entry)
        try:
            with open(candidate["path"], "rb") as handle:
                data = handle.read()
        except OSError as exc:
            logger.warning(f"gagal membaca berkas lampiran: {type(exc).__name__}")
            continue
        entry["size"] = len(data)
        if not data or len(data) > limit:
            continue
        try:
            if used is None:
                used = _used_bytes(client, user_id)
            if used + len(data) > quota:
                logger.warning(f"kuota penyimpanan penuh; berkas tidak disimpan (user_id={user_id})")
                continue
            file_id = str(uuid.uuid4())
            path = f"{user_id}/{conversation_id}/{file_id}"
            client.storage.from_(CHAT_FILES_BUCKET).upload(
                path=path,
                file=data,
                file_options={"content-type": mime or "application/octet-stream"},
            )
            try:
                client.table("chat_files").insert(
                    {
                        "id": file_id,
                        "user_id": user_id,
                        "conversation_id": conversation_id,
                        "name": name,
                        "mime_type": mime,
                        "size": len(data),
                        "content_hash": hashlib.sha256(data).hexdigest(),
                        "storage_path": path,
                        "expires_at": _expires_at(),
                    }
                ).execute()
            except Exception:
                # Jangan tinggalkan blob yatim bila baris metadata gagal.
                try:
                    client.storage.from_(CHAT_FILES_BUCKET).remove([path])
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


def link_files_to_message(attachments: list[dict], message_id: str, client=None) -> None:
    """Isi `chat_files.message_id` setelah pesan pengguna tersimpan (kegagalan hanya dicatat)."""
    ids = [item["file_id"] for item in attachments if item.get("file_id")]
    if not ids:
        return
    if client is None:
        from rag import supabase as client
    try:
        client.table("chat_files").update({"message_id": message_id}).in_("id", ids).execute()
    except Exception as exc:
        logger.warning(f"gagal menautkan file ke pesan: {type(exc).__name__}")
