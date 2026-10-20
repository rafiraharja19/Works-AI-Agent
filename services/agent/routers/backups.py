"""Backup database untuk UI (Fase 8-API-2). Tujuan selalu di folder `backups/` data aplikasi; klien tidak memilih path
(renderer yang disusupi tidak bisa menulis ke lokasi sembarang). Backup tidak membawa rahasia (lihat `store/maintenance.py`)."""

import asyncio
import re
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, HTTPException

from store import audit, db
from store.maintenance import backup_database

router = APIRouter()

NAME_PATTERN = re.compile(r"^works-\d{8}-\d{6}(-\d+)?\.db$")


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
    target, counter = folder / f"works-{stamp}.db", 1
    while target.exists():  # dua backup dalam detik yang sama
        counter += 1
        target = folder / f"works-{stamp}-{counter}.db"
    backup_database(target)
    audit.record("backup", "admin", "approved", summary="buat backup database", detail={"name": target.name}, actor="user")
    return {**_describe(target), "path": str(target)}


def delete_backup(name: str) -> bool:
    if not NAME_PATTERN.match(name):
        return False
    target = backups_dir() / name
    if not target.is_file():
        return False
    target.unlink()
    audit.record("backup", "admin", "denied", summary="hapus backup database", detail={"name": name}, actor="user")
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
        raise HTTPException(status_code=404, detail="Backup tidak ditemukan.")
    return {"deleted": True}
