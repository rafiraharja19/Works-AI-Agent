"""Rollback giliran (Fase 15.1-e): `GET /api/checkpoints`, `GET /api/checkpoints/{id}/diff`, `GET /api/checkpoints/{id}/content`, `POST /api/checkpoints/restore`."""

import asyncio
import errno
import os
import sqlite3
from typing import Any, Optional

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field

import folder_gate
import permissions
import rollback
from api_errors import api_error
from store import audit, checkpoints, db

router = APIRouter()

_CONTENT_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox",
    "Cache-Control": "no-store",
}


class RestoreBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    checkpoint_ids: list[int] = Field(min_length=1, max_length=500)


@router.get("/api/checkpoints")
async def list_checkpoints(conversation_id: str = Query(min_length=1, max_length=200), limit: int = Query(default=rollback.DEFAULT_TURNS, ge=1, le=100)) -> dict:
    return {"turns": await asyncio.to_thread(rollback.list_turns, conversation_id, limit)}


@router.get("/api/checkpoints/{checkpoint_id}/content")
async def checkpoint_content(
    checkpoint_id: int,
    conversation_id: str = Query(min_length=1, max_length=200),
) -> Response:
    try:
        data, media_type = await asyncio.to_thread(rollback.read_content, checkpoint_id, conversation_id)
    except LookupError:
        raise HTTPException(status_code=404, detail={"code": "checkpoint_not_found", "message": "Checkpoint not found."}) from None
    except rollback.CheckpointContentError as exc:
        raise HTTPException(status_code=exc.status_code, detail={"code": exc.code, "message": exc.message}) from None
    return Response(content=data, media_type=media_type, headers=_CONTENT_HEADERS)


@router.get("/api/checkpoints/{checkpoint_id}/diff")
async def checkpoint_diff(checkpoint_id: int) -> dict:
    try:
        return await asyncio.to_thread(rollback.diff_for, checkpoint_id)
    except LookupError:
        raise HTTPException(status_code=404, detail={"code": "checkpoint_not_found", "message": "Checkpoint not found."}) from None


@router.post("/api/checkpoints/restore")
async def restore_checkpoints(body: RestoreBody) -> dict:
    try:
        return await asyncio.to_thread(rollback.restore, body.checkpoint_ids)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail={"code": "invalid_checkpoints", "message": str(exc)}) from None


# --- 34.19c: cadangan dan versi lama untuk simpan .docx/.xlsx/.csv ---------------------------------------------------
# Hanya proses utama desktop (bukti HMAC): tanpa itu skrip di UI bisa menyuruh backend menyalin berkas mana pun lalu membaca salinannya.
# Rute ini tidak menulis berkas pengguna; penulisan ada di apps/desktop/src/file-save.mjs.

_SAVE_EXTENSIONS = (".docx", ".xlsx", ".csv")


class FileBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    path: str = Field(min_length=1, max_length=4096)
    proof: Optional[dict[str, Any]] = None


class FileVersionBody(FileBody):
    version_id: int = Field(ge=1, le=2**63 - 1)


def _checked(body: FileBody) -> str:
    """Jalur yang sah untuk dicadangkan: berbukti, kanonik (tanpa tautan atau ``..``), Office/CSV, dan tidak terlarang."""
    path = body.path
    if not folder_gate.file_save_confirmed(path, body.proof):
        raise api_error(403, "desktop_confirmation_required", "Save this file from the Works desktop app.")
    refused = api_error(403, "file_not_allowed", "Works cannot save this file.")
    if "\x00" in path or os.path.splitext(path)[1].lower() not in _SAVE_EXTENSIONS:
        raise refused
    canonical = audit.normalize(path)
    with permissions.grant_once([canonical]):  # bukti dialog = persetujuan pemilik: pemeriksaan identitas folder kode boleh membuka jalur ini
        if os.path.normcase(path) != canonical or permissions.forbidden_reason(canonical) is not None or permissions.is_protected(canonical):
            raise refused
    return path


def _backup(body: FileBody) -> dict:
    path = _checked(body)
    if not os.path.isfile(path):
        raise api_error(404, "file_not_found", "File not found.")
    failed = api_error(500, "backup_failed", "Works could not keep a copy of the current file.")
    try:
        row = checkpoints.snapshot([path], tool="file_save")[0]
    except (OSError, sqlite3.Error) as exc:
        if getattr(exc, "errno", None) in (errno.ENOSPC, errno.EDQUOT) or "disk is full" in str(exc):
            raise api_error(507, "disk_full", "The disk is full.") from None
        raise failed from None
    if not row["blob_hash"]:  # hilang di tengah jalan atau lebih besar dari kuota: tidak ada salinan
        raise failed
    return {"id": row["id"], "hash": row["blob_hash"], "size": row["size"]}


def _versions(body: FileBody) -> dict:
    path = _checked(body)
    rows = db.rows("SELECT id, size, created_at FROM checkpoints WHERE path = ? AND tool = 'file_save' AND blob_hash IS NOT NULL ORDER BY id DESC", (path,))
    return {"versions": [dict(row) for row in rows]}


def _version(body: FileVersionBody) -> bytes:
    path = _checked(body)
    missing = api_error(404, "version_not_found", "That version is no longer available.")
    row = db.row("SELECT blob_hash FROM checkpoints WHERE id = ? AND path = ? AND tool = 'file_save' AND blob_hash IS NOT NULL", (body.version_id, path))
    if not row:
        raise missing
    try:
        return checkpoints.read_blob(row["blob_hash"])
    except (OSError, ValueError):
        raise missing from None


@router.post("/api/checkpoints/file-backup")
async def file_backup(body: FileBody) -> dict:
    return await asyncio.to_thread(_backup, body)


@router.post("/api/checkpoints/file-versions")
async def file_versions(body: FileBody) -> dict:
    return await asyncio.to_thread(_versions, body)


@router.post("/api/checkpoints/file-version")
async def file_version(body: FileVersionBody) -> Response:
    data = await asyncio.to_thread(_version, body)
    return Response(content=data, media_type="application/octet-stream", headers=_CONTENT_HEADERS)
