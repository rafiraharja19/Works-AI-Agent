"""Sajikan blob lokal (lampiran chat dan gambar AI) dari folder files (Fase 1b)."""

import mimetypes

from fastapi import APIRouter, HTTPException
from api_errors import api_error
from fastapi.responses import FileResponse

from chat_files import CHAT_FILES_DIRNAME, blob_path
from storage_utils import AI_GENERATED_DIRNAME
from store import db

router = APIRouter()

_SERVED_ROOTS = (AI_GENERATED_DIRNAME, CHAT_FILES_DIRNAME)
_NOT_FOUND = api_error(404, "file_not_found", "File not found.")


@router.get("/api/files/{path:path}")
def get_file(path: str):  # def biasa: disk dan SQLite berjalan di threadpool, bukan di event loop (21.7-3b, AB-02-03)
    """Hanya `ai-generated/` dan `chat-uploads/`; path yang keluar dari folder files ditolak sebagai 404."""

    if path.split("/", 1)[0] not in _SERVED_ROOTS:
        raise _NOT_FOUND
    try:
        target = blob_path(path)
    except ValueError:
        raise _NOT_FOUND from None
    # E-12: `ai-generated/../shell-output/x` lolos cek awalan tetapi berakhir di folder files lain; hasil akhir harus tetap di bawah akar yang dilayani.
    root = db.files_dir().resolve()
    if not any((root / name).resolve() in target.parents for name in _SERVED_ROOTS):
        raise _NOT_FOUND
    if not target.is_file():
        raise _NOT_FOUND
    media_type = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
    return FileResponse(
        target,
        media_type=media_type,
        headers={"X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox", "Cache-Control": "private, no-store"},
    )


@router.get("/api/chat-files/{file_id}/content")
def get_chat_file_content(file_id: str):  # idem (21.7-3b, AB-02-03)
    """Isi lampiran chat menurut id (UI mengunduh/pratinjau tanpa mengetahui path blob). 404 id tidak dikenal; 410 sudah kedaluwarsa/dihapus."""

    row = db.row("SELECT name, mime_type, storage_path, status FROM chat_files WHERE id = ?", (file_id,))
    if row is None:
        raise _NOT_FOUND
    if row["status"] != "stored" or not row.get("storage_path"):
        raise HTTPException(status_code=410, detail={"code": "file_expired", "message": "The file has expired or was deleted."})
    try:
        target = blob_path(row["storage_path"])
    except ValueError:
        raise _NOT_FOUND from None
    if not target.is_file():
        raise HTTPException(status_code=410, detail={"code": "file_expired", "message": "The file has expired or was deleted."})
    return FileResponse(
        target,
        media_type=row.get("mime_type") or mimetypes.guess_type(target.name)[0] or "application/octet-stream",
        headers={"X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox", "Cache-Control": "private, no-store"},
    )
