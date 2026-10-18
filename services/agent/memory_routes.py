"""API memory preferensi akun (Phase 9): lihat, ubah, hard-delete, dan Undo penyimpanan otomatis.

Semua operasi memakai ``user_id`` dari token terautentikasi (bukan dari body), tabel diakses lewat service role backend
dan SELALU difilter per user (RLS adalah lapis kedua). Key yang diterima ditentukan allowlist ``account_memory.ALLOWED_KEYS``.
"""

from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from account_memory import (
    ALLOWED_KEYS,
    AccountMemory,
    ConflictError,
    OwnershipError,
    PreferenceError,
    enabled,
)
from auth import get_current_user

router = APIRouter(prefix="/api/memory", tags=["memory"])


class PreferenceUpdate(BaseModel):
    value: str


class PreferenceUndo(BaseModel):
    expected_version: int
    previous_value: Optional[str] = None


def _describe_keys() -> list[dict[str, Any]]:
    return [
        {"key": key, "label": spec.label, "values": list(spec.values) if spec.values else None}
        for key, spec in ALLOWED_KEYS.items()
    ]


def _require_enabled() -> None:
    if not enabled():
        raise HTTPException(status_code=503, detail="Fitur memory preferensi sedang dimatikan.")


def _translate(exc: Exception) -> HTTPException:
    if isinstance(exc, OwnershipError):
        return HTTPException(status_code=403, detail="Sumber preferensi bukan milik Anda.")
    if isinstance(exc, ConflictError):
        return HTTPException(status_code=409, detail=str(exc))
    return HTTPException(status_code=400, detail=str(exc))


def handle_list(memory: AccountMemory, user_id: str) -> dict[str, Any]:
    if not enabled():
        return {"enabled": False, "preferences": [], "allowed_keys": _describe_keys()}
    return {"enabled": True, "preferences": memory.list(user_id), "allowed_keys": _describe_keys()}


def handle_update(memory: AccountMemory, user_id: str, key: str, value: str) -> dict[str, Any]:
    _require_enabled()
    try:
        saved = memory.set(user_id, key, value)
    except (PreferenceError, OwnershipError, ConflictError) as exc:
        raise _translate(exc)
    return {"key": saved.key, "value": saved.value, "version": saved.version}


def handle_delete(memory: AccountMemory, user_id: str, key: str) -> dict[str, Any]:
    # Hapus tetap diizinkan saat fitur dimatikan: pengguna harus selalu dapat mencabut datanya.
    try:
        deleted = memory.delete(user_id, key)
    except PreferenceError as exc:
        raise _translate(exc)
    if not deleted:
        raise HTTPException(status_code=404, detail="Preferensi tidak ditemukan.")
    return {"deleted": True, "key": key}


def handle_undo(memory: AccountMemory, user_id: str, key: str, body: PreferenceUndo) -> dict[str, Any]:
    _require_enabled()
    try:
        restored = memory.undo(user_id, key, body.expected_version, body.previous_value)
    except (PreferenceError, ConflictError) as exc:
        raise _translate(exc)
    if restored is None:
        return {"key": key, "value": None, "removed": True}
    return {"key": key, "value": restored.value, "version": restored.version, "removed": False}


@router.get("/preferences")
def list_preferences(current_user: dict = Depends(get_current_user)):
    return handle_list(AccountMemory(), current_user["user_id"])


@router.put("/preferences/{key}")
def update_preference(key: str, body: PreferenceUpdate, current_user: dict = Depends(get_current_user)):
    return handle_update(AccountMemory(), current_user["user_id"], key, body.value)


@router.delete("/preferences/{key}")
def delete_preference(key: str, current_user: dict = Depends(get_current_user)):
    return handle_delete(AccountMemory(), current_user["user_id"], key)


@router.post("/preferences/{key}/undo")
def undo_preference(key: str, body: PreferenceUndo, current_user: dict = Depends(get_current_user)):
    return handle_undo(AccountMemory(), current_user["user_id"], key, body)
