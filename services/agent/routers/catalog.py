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

import auto_approve
import catalog_feed
import catalog_import
import curated_catalog
import skills_store
from store import audit, catalog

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
    """Item katalog terkurasi (19.1) beserta statusnya: ``available``, ``queued``, ``approved``, atau ``rejected``; ``manifest`` = asal daftar (bundel atau jaringan), nomor urut, dan apakah Refresh tersedia."""
    import catalog_manifest

    try:
        return {"items": await asyncio.to_thread(curated_catalog.listing), "manifest": await asyncio.to_thread(catalog_manifest.status)}
    except curated_catalog.CuratedError as exc:
        raise _curated_error(exc) from None


_MANIFEST_STATUS = {"no_public_key": 409, "no_feed": 409, "rollback_refused": 409, "bad_signature": 422, "malformed": 422, "invalid_entries": 422, "too_large": 422, "download_failed": 502}


@router.post("/api/catalog/recommended/refresh")
async def refresh_recommended() -> dict:
    """Ambil daftar rekomendasi terbaru dari sumber pembaruan pemilik (20.3a). Hanya dipakai bila bertanda tangan kunci pemilik, lebih baru, dan seluruh itemnya valid; tidak memasang atau mengantre apa pun."""
    import catalog_manifest

    try:
        return await asyncio.to_thread(catalog_manifest.refresh)
    except catalog_manifest.ManifestError as exc:
        raise api_error(_MANIFEST_STATUS.get(exc.code, 409), exc.code, str(exc)) from None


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


class AutoApproveRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: Optional[bool] = None
    folder: Optional[str] = Field(default=None, max_length=1024)


def _auto_status() -> dict:
    return {**catalog_feed.status(), "sync": auto_approve.job()}


# Persetujuan otomatis item folder manifes pemilik (1.9.0): hanya dari UI desktop (tidak ada di akses jarak jauh dan agent tidak punya tool untuk ini).
@router.get("/api/catalog/auto-approve")
async def get_auto_approve() -> dict:
    """Sakelar (mati bawaan), folder manifes, galat per berkas, dan keadaan sinkronisasi terakhir."""
    return await asyncio.to_thread(_auto_status)


@router.put("/api/catalog/auto-approve")
async def put_auto_approve(body: AutoApproveRequest) -> dict:
    def apply() -> dict:
        fields = body.model_fields_set
        if "folder" in fields:
            catalog_feed.set_folder(body.folder)
        if body.enabled is not None:
            catalog_feed.set_auto_enabled(body.enabled)
            audit.record("catalog_auto", "admin", "executed", summary="persetujuan otomatis katalog " + ("dinyalakan" if body.enabled else "dimatikan"), actor="user")
        return _auto_status()

    try:
        return await asyncio.to_thread(apply)
    except ValueError as exc:
        raise api_error(400, "catalog_feed_folder_invalid", str(exc)) from None


@router.post("/api/catalog/sync", status_code=202)
async def start_sync() -> dict:
    """Mulai sinkronisasi folder manifes di latar (maks 25 item per putaran); pantau lewat ``GET /api/catalog/sync``."""
    if not auto_approve.begin():
        raise api_error(409, "catalog_sync_running", "A sync is already running.")
    _GIT_POOL.submit(auto_approve.sync)
    return auto_approve.job()


@router.get("/api/catalog/sync")
async def get_sync() -> dict:
    return auto_approve.job()


@router.post("/api/catalog/revoke-auto")
async def revoke_auto() -> dict:
    """Lepas semua item yang disetujui otomatis dan isinya belum diubah; yang sudah Anda ubah dibiarkan."""
    return await _in_git_pool(auto_approve.revoke_all)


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
        if exc.code:
            raise api_error(409, exc.code, str(exc)) from None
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
        if exc.code:
            raise api_error(409, exc.code, str(exc)) from None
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
