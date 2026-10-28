"""Pemulihan database rusak (T16-19). Bermakna hanya di mode terkunci ``db_corrupt``; di mode normal tidak ada yang perlu dipulihkan."""

import asyncio

from fastapi import APIRouter, HTTPException, Request

from store import recovery

router = APIRouter()


def _damaged(request: Request) -> bool:
    blocked = getattr(request.app.state, "db_blocked", None)
    return bool(blocked and blocked.get("code") == "db_corrupt")


@router.get("/api/recovery")
async def get_recovery(request: Request) -> dict:
    if not _damaged(request):
        return {"damaged": False, "backups": [], "newest": None}
    return await asyncio.to_thread(recovery.status)


@router.post("/api/recovery/restore")
async def post_restore(request: Request) -> dict:
    """Pulihkan dari backup sehat terbaru. Berkas rusak dipindah; aplikasi desktop memulai ulang backend sesudahnya."""
    if not _damaged(request):
        raise HTTPException(status_code=409, detail={"code": "not_damaged", "message": "The database is not damaged; nothing to restore."})
    try:
        summary = await asyncio.to_thread(recovery.restore_latest)
    except recovery.RecoveryError as exc:
        raise HTTPException(status_code=409, detail={"code": "no_backup", "message": str(exc)}) from None
    return {**summary, "restart_required": True}
