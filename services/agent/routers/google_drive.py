"""Picker dan proxy Google Drive untuk desktop (25d.5, ADR §10 D-1/D-2).

Semua panggilan Drive lewat backend: token ``drive.file`` tidak pernah masuk ke renderer. Rute-rute ini TIDAK ada di daftar putih listener remote.
"""

import asyncio
from typing import Literal, Optional

from fastapi import APIRouter, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field

import drive_picker
import google_drive
import google_oauth
from api_errors import api_error
from store import audit

router = APIRouter()


class PickerBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mode: Literal["files", "folder"]
    accept: Optional[str] = Field(default=None, max_length=2000)
    multiple: bool = True
    max_files: Optional[int] = Field(default=None, ge=1, le=drive_picker.MAX_PICKED)


class FolderBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=255)
    parent_id: Optional[str] = Field(default=None, max_length=200)


def _audit(summary: str) -> None:
    try:
        audit.record("google_drive", "drive", "approved", summary=summary, detail=None, actor="user")
    except Exception:  # noqa: BLE001
        pass


async def _drive(call, *args, **kwargs):
    try:
        return await asyncio.to_thread(call, *args, **kwargs)
    except google_drive.DriveError as exc:
        raise api_error(exc.status, exc.code, exc.message) from None


@router.post("/api/google/drive/picker")
async def start_drive_picker(body: PickerBody) -> dict:
    """Buka halaman Picker loopback; renderer membukanya di browser sistem lalu polling hasilnya."""
    try:
        started = await asyncio.to_thread(drive_picker.start, mode=body.mode, accept=body.accept, multiple=body.multiple, max_files=body.max_files)
    except google_oauth.GoogleOAuthError as exc:
        raise api_error(409, exc.code, str(exc)) from None
    await asyncio.to_thread(_audit, "buka Picker Google Drive")
    return started


@router.get("/api/google/drive/picker/{session_id}")
async def get_drive_picker(session_id: str) -> dict:
    result = await asyncio.to_thread(drive_picker.poll, session_id)
    if result is None:
        raise api_error(404, "picker_not_found", "This Picker session is unknown or has expired.")
    return result


@router.delete("/api/google/drive/picker/{session_id}")
async def cancel_drive_picker(session_id: str) -> dict:
    await asyncio.to_thread(drive_picker.cancel, session_id)
    return {"ok": True}


@router.get("/api/google/drive/files")
async def list_drive_files(folder_id: Optional[str] = Query(default=None, max_length=200), page_token: Optional[str] = Query(default=None, max_length=2000), page_size: int = Query(default=50, ge=1, le=100)) -> dict:
    return await _drive(google_drive.list_files, folder_id=folder_id, page_token=page_token, page_size=page_size)


@router.get("/api/google/drive/files/{file_id}")
async def get_drive_file(file_id: str) -> dict:
    return await _drive(google_drive.file_meta, file_id)


@router.get("/api/google/drive/files/{file_id}/content")
async def get_drive_file_content(file_id: str) -> Response:
    data, content_type = await _drive(google_drive.file_content, file_id)
    return Response(content=data, media_type=content_type, headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Content-Disposition": "attachment"})


@router.post("/api/google/drive/files")
async def upload_drive_file(request: Request, name: str = Query(min_length=1, max_length=255), folder_id: Optional[str] = Query(default=None, max_length=200)) -> dict:
    """Unggah isi mentah body ke Drive (nama dan folder di query; ``Content-Type`` = tipe berkas)."""
    data = await request.body()
    uploaded = await _drive(google_drive.upload_file, data, name, request.headers.get("content-type") or "application/octet-stream", folder_id)
    await asyncio.to_thread(_audit, "simpan berkas ke Google Drive")
    return uploaded


@router.post("/api/google/drive/folders")
async def create_drive_folder(body: FolderBody) -> dict:
    created = await _drive(google_drive.create_folder, body.name, body.parent_id)
    await asyncio.to_thread(_audit, "buat folder di Google Drive")
    return created
