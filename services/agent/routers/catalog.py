"""Katalog skill (15.9-e): impor massal dari repo git, tinjau risiko, setujui atau tolak.

Semua rute memerlukan token sesi desktop dan TIDAK ada di daftar putih akses jarak jauh. Agent tidak punya tool untuk memanggilnya: memasang dari sumber luar dan menyetujui
hanya bisa dilakukan pengguna.
"""

import asyncio
from typing import Literal, Optional

from fastapi import APIRouter, HTTPException, Query
from api_errors import api_error
from pydantic import BaseModel, ConfigDict, Field

import catalog_import
import skills_store
from store import catalog

router = APIRouter()


class ImportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    url: str = Field(min_length=1, max_length=2048)
    subdir: Optional[str] = Field(default=None, max_length=256)


class ImageRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    image: Optional[str] = Field(default=None, max_length=128)


@router.get("/api/catalog")
async def list_catalog(status: Optional[Literal["new", "queued", "approved", "rejected"]] = Query(default=None), kind: Optional[Literal["skill", "mcp", "plugin"]] = Query(default=None), limit: int = Query(default=200, ge=1, le=500)) -> dict:
    items = await asyncio.to_thread(catalog.list_items, status, kind, limit)
    return {"items": [catalog_import.summary(item) for item in items]}


@router.post("/api/catalog/import", status_code=202)
async def import_repo(body: ImportRequest) -> dict:
    """Clone dangkal repo ``https://``, nilai tiap skill di dalamnya, dan antrekan (tidak ada yang aktif). Maks 50 skill per repo dan 10 impor per 24 jam."""
    try:
        return await asyncio.to_thread(catalog_import.scan_repo, body.url, body.subdir)
    except catalog_import.CatalogError as exc:
        raise api_error(429, "catalog_quota", str(exc)) from None
    except skills_store.SkillError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None


@router.get("/api/catalog/{item_id}")
async def get_catalog_item(item_id: str) -> dict:
    """Item + isi yang akan dipasang (SKILL.md, berkas) + temuan analisis skrip, untuk ditinjau sebelum menyetujui."""
    found = await asyncio.to_thread(catalog_import.detail, item_id)
    if found is None:
        raise api_error(404, "catalog_item_not_found", "Catalog item not found.")
    return found


@router.post("/api/catalog/{item_id}/approve")
async def approve_catalog_item(item_id: str) -> dict:
    """Pasang tepat salinan yang dinilai dan tandai disetujui (hanya skill)."""
    try:
        return catalog_import.summary(await asyncio.to_thread(catalog_import.approve, item_id))
    except catalog_import.CatalogNotFound:
        raise api_error(404, "catalog_item_not_found", "Catalog item not found.") from None
    except catalog_import.CatalogError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from None
    except skills_store.SkillError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from None


@router.post("/api/catalog/{item_id}/reject")
async def reject_catalog_item(item_id: str) -> dict:
    try:
        return catalog_import.summary(await asyncio.to_thread(catalog_import.reject, item_id))
    except catalog_import.CatalogNotFound:
        raise api_error(404, "catalog_item_not_found", "Catalog item not found.") from None
    except catalog_import.CatalogError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from None


@router.put("/api/catalog/{item_id}/image")
async def set_catalog_image(item_id: str, body: ImageRequest) -> dict:
    """Pilih citra sandbox item (hanya dari daftar putih); kosong = bawaan menurut runtime."""
    try:
        found = await asyncio.to_thread(catalog.set_image, item_id, body.image)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    if not found:
        raise api_error(404, "catalog_item_not_found", "Catalog item not found.")
    return {"image": body.image}


@router.delete("/api/catalog/{item_id}")
async def delete_catalog_item(item_id: str) -> dict:
    if not await asyncio.to_thread(catalog_import.remove, item_id):
        raise api_error(404, "catalog_item_not_found", "Catalog item not found.")
    return {"removed": True}
