"""Backup database untuk UI (Fase 8-API-2). Tujuan selalu di folder `backups/` data aplikasi; klien tidak memilih path
(renderer yang disusupi tidak bisa menulis ke lokasi sembarang). Backup tidak membawa rahasia (lihat `store/maintenance.py`)."""

import asyncio
import re
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, HTTPException
from api_errors import api_error
from pydantic import BaseModel, ConfigDict

from store import audit, db
from run_manager import manager as run_manager
from store.bundle import create_bundle, restore_bundle
from store.maintenance import RestoreError, restore_database

router = APIRouter()

NAME_PATTERN = re.compile(r"^works-\d{8}-\d{6}(-\d+)?(-before-restore|-before-compact|-pre-migrate-v\d+)?\.(db|zip)$")


def backups_dir() -> Path:
    return db.data_dir() / "backups"


def _describe(path: Path) -> dict:
    stat = path.stat()
    return {"name": path.name, "size": stat.st_size, "created_at": datetime.fromtimestamp(stat.st_mtime, timezone.utc).strftime("%Y-%m-%dT%H:%M:%S+00:00")}


def list_backups() -> list[dict]:
    folder = backups_dir()
    if not folder.is_dir():
        return []
    files = [path for path in folder.iterdir() if path.is_file() and NAME_PATTERN.match(path.name)]
    return [_describe(path) for path in sorted(files, key=lambda p: p.name, reverse=True)]


def create_backup() -> dict:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    folder = backups_dir()
    target, counter = folder / f"works-{stamp}.zip", 1
    while target.exists():  # dua backup dalam detik yang sama
        counter += 1
        target = folder / f"works-{stamp}-{counter}.zip"
    create_bundle(target)
    audit.record_quietly("backup", "admin", "approved", summary="buat backup database", detail={"name": target.name}, actor="user")
    return {**_describe(target), "path": str(target)}


def delete_backup(name: str) -> bool:
    if not NAME_PATTERN.match(name):
        return False
    target = backups_dir() / name
    if not target.is_file():
        return False
    target.unlink()
    audit.record_quietly("backup", "admin", "denied", summary="hapus backup database", detail={"name": name}, actor="user")
    return True


@router.get("/api/backups")
async def get_backups() -> dict:
    return {"backups": await asyncio.to_thread(list_backups), "folder": str(backups_dir())}


@router.post("/api/backups", status_code=201)
async def post_backup() -> dict:
    return {"backup": await asyncio.to_thread(create_backup)}


@router.delete("/api/backups/{name}")
async def remove_backup(name: str) -> dict:
    if not await asyncio.to_thread(delete_backup, name):
        raise api_error(404, "backup_not_found", "Backup not found.")
    return {"deleted": True}


class RestoreRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    confirm: str


def restore_backup(name: str) -> dict:
    """Pulihkan database dari satu backup. Salinan pengaman database sekarang dibuat dulu (``-before-restore``)."""
    if not NAME_PATTERN.match(name) or not (backups_dir() / name).is_file():
        raise api_error(404, "backup_not_found", "Backup not found.")
    if any(not run.finished for run in list(run_manager.runs.values())):
        raise HTTPException(status_code=409, detail={"code": "tasks_running", "message": "Tasks are still running; stop them or wait for them to finish first."})
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    bundle = name.endswith(".zip")  # ZIP = database + files/ ; .db lama = hanya database
    suffix = "zip" if bundle else "db"
    safety = backups_dir() / f"works-{stamp}-before-restore.{suffix}"
    counter = 1
    while safety.exists():
        counter += 1
        safety = backups_dir() / f"works-{stamp}-{counter}-before-restore.{suffix}"
    try:
        summary = (restore_bundle if bundle else restore_database)(backups_dir() / name, safety)
    except RestoreError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    audit.record_quietly("backup", "admin", "approved", summary="pulihkan database dari backup", detail={"name": name, "safety_copy": safety.name, **summary}, actor="user")
    try:
        import provider_router

        provider_router.invalidate_role_cache()
    except Exception:  # noqa: BLE001 - cache hanya optimasi
        pass
    return {**summary, "safety_copy": safety.name, "restart_recommended": True}


@router.post("/api/backups/{name}/restore")
async def restore_endpoint(name: str, body: RestoreRequest) -> dict:
    if body.confirm != "restore":
        raise HTTPException(status_code=400, detail={"code": "confirm_required", "message": 'Send {"confirm": "restore"} to restore; this replaces your current data.'})
    return await asyncio.to_thread(restore_backup, name)
