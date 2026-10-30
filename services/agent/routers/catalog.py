"""Katalog skill (15.9-e): impor massal dari repo git, tinjau risiko, setujui atau tolak. Daftar terkurasi yang dipin ke SHA: ``/api/catalog/recommended`` (19.1).

Semua rute memerlukan token sesi desktop dan TIDAK ada di daftar putih akses jarak jauh. Agent tidak punya tool untuk memanggilnya: memasang dari sumber luar dan menyetujui
hanya bisa dilakukan pengguna.
"""

import asyncio
from concurrent.futures import ThreadPoolExecutor
from typing import Literal, Optional

from fastapi import APIRouter, HTTPException, Query
from api_errors import api_error
from pydantic import BaseModel, ConfigDict, Field

import catalog_import
import curated_catalog
import skills_store
from store import catalog

router = APIRouter()

# Operasi git katalog (unduh repo, cek HEAD) memakan detik sampai menit dan memblokir thread. Antrean TERPISAH dan kecil supaya menekan Install pada banyak item
# tidak menghabiskan kolam thread utama aplikasi (gejala 2026-10-30: seluruh Settings menunggu dan muncul "Cannot reach the Works backend").
_GIT_POOL = ThreadPoolExecutor(max_workers=2, thread_name_prefix="catalog-git")


async def _in_git_pool(function, *args):
    return await asyncio.get_running_loop().run_in_executor(_GIT_POOL, function, *args)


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
        return await _in_git_pool(catalog_import.scan_repo, body.url, body.subdir)
    except catalog_import.CatalogError as exc:
        raise api_error(429, "catalog_quota", str(exc)) from None
    except skills_store.SkillError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None


_CURATED_STATUS = {
    "curated_item_not_found": 404,
    "curated_hash_mismatch": 409,
    "curated_kind_unsupported": 409,
    "curated_skill_missing": 409,
    "curated_link_not_allowed": 409,
    "curated_skill_invalid": 409,
    "curated_plugin_invalid": 409,
    "curated_manifest_invalid": 500,
}


def _curated_error(exc: curated_catalog.CuratedError) -> HTTPException:
    return api_error(_CURATED_STATUS.get(exc.code, 409), exc.code, str(exc))


# Dideklarasikan SEBELUM ``/api/catalog/{item_id}`` supaya "recommended" tidak dibaca sebagai id item.
@router.get("/api/catalog/recommended")
async def list_recommended() -> dict:
    """Item katalog terkurasi (19.1) beserta statusnya: ``available``, ``queued``, ``approved``, atau ``rejected``."""
    try:
        return {"items": await asyncio.to_thread(curated_catalog.listing)}
    except curated_catalog.CuratedError as exc:
        raise _curated_error(exc) from None


@router.post("/api/catalog/recommended/check-updates")
async def check_recommended_updates() -> dict:
    """Bandingkan HEAD upstream tiap repo dengan SHA yang dipin (19.2). Hanya informasi: tidak mengubah daftar dan tidak memasang apa pun."""
    try:
        return {"items": await _in_git_pool(curated_catalog.check_updates)}
    except curated_catalog.CuratedError as exc:
        raise _curated_error(exc) from None


@router.post("/api/catalog/recommended/{entry_id}/install", status_code=202)
async def install_recommended(entry_id: str) -> dict:
    """Ambil tepat SHA yang dipin, cocokkan hash isi, dan antrekan (``queued``). Tidak ada yang aktif; persetujuan tetap lewat Approve."""
    try:
        return await _in_git_pool(curated_catalog.install, entry_id)
    except curated_catalog.CuratedError as exc:
        raise _curated_error(exc) from None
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
    """Pasang tepat salinan yang dinilai dan tandai disetujui (skill dan server MCP; plugin disetujui di Plugins & skills)."""
    try:
        approved = await asyncio.to_thread(catalog_import.approve, item_id)
        return {**catalog_import.summary(approved), **({"connected": approved["connected"]} if "connected" in approved else {})}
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
