"""Konfigurasi bersama akun Google dan Google Drive (25d.5a, ADR §10).

* Satu klien OAuth Desktop app (``/api/google/oauth-client``) dipakai bersama Gmail dan Google Drive.
* Kunci Picker API disimpan terenkripsi di ``secret_store`` dan tidak pernah dikembalikan di endpoint status.
* Grant Drive memakai scope ``drive.file`` terpisah dari Gmail. Rute-rute ini TIDAK ada di daftar putih listener remote.
"""

import asyncio
from typing import Optional

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

import google_oauth
import secret_store
from api_errors import api_error
from store import audit

router = APIRouter()


class OAuthClientBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    client_id: str = Field(min_length=10, max_length=300)
    client_secret: str = Field(min_length=6, max_length=300)


class DriveConfigBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    picker_api_key: Optional[str] = Field(default=None, min_length=1, max_length=300)
    app_id: Optional[str] = Field(default=None, min_length=1, max_length=40)


class DriveFolderBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: Optional[str] = Field(default="", max_length=200)
    name: Optional[str] = Field(default=None, max_length=200)


def _audit(summary: str, detail: Optional[dict] = None) -> None:
    try:
        audit.record("google_admin", "admin", "approved", summary=summary, detail=detail, actor="user")
    except Exception:  # noqa: BLE001
        pass


async def _status(request: Request) -> dict:
    service = getattr(request.app.state, "email_service", None)
    address = service.status().get("address", "") if service is not None else ""
    return await asyncio.to_thread(google_oauth.google_status, gmail_address=address)


@router.get("/api/google")
async def get_google(request: Request) -> dict:
    return await _status(request)


@router.put("/api/google/oauth-client")
async def put_google_oauth_client(body: OAuthClientBody, request: Request) -> dict:
    """Simpan klien OAuth Desktop app bersama. Disimpan terenkripsi; nilai rahasia tidak pernah dikembalikan."""
    try:
        await asyncio.to_thread(google_oauth.save_client, body.client_id, body.client_secret)
    except (secret_store.SecretError, google_oauth.GoogleOAuthError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    await asyncio.to_thread(_audit, "simpan klien OAuth Google bersama")
    return await _status(request)


@router.delete("/api/google/oauth-client")
async def delete_google_oauth_client(request: Request) -> dict:
    """Hapus klien OAuth Google bersama dan putuskan sambungan Gmail serta Google Drive."""
    await asyncio.to_thread(google_oauth.remove_client)
    service = getattr(request.app.state, "email_service", None)
    if service is not None:
        await service.apply()
    await asyncio.to_thread(_audit, "hapus klien OAuth Google bersama")
    return await _status(request)


@router.put("/api/google/drive")
async def put_google_drive(body: DriveConfigBody, request: Request) -> dict:
    """Simpan atau perbarui Picker API key (terenkripsi) dan App ID (nomor proyek Google Cloud)."""
    try:
        await asyncio.to_thread(google_oauth.save_drive_config, picker_api_key=body.picker_api_key, app_id=body.app_id)
    except google_oauth.GoogleOAuthError as exc:
        status_code = 409 if exc.code == "client_missing" else 400
        raise api_error(status_code, exc.code, str(exc)) from None
    except secret_store.SecretError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    await asyncio.to_thread(_audit, "simpan konfigurasi Google Drive")
    return await _status(request)


@router.delete("/api/google/drive")
async def delete_google_drive(request: Request) -> dict:
    """Hapus kunci Google Drive dan putuskan sambungan Drive tanpa menyentuh klien OAuth atau Gmail."""
    await asyncio.to_thread(google_oauth.remove_drive_config)
    await asyncio.to_thread(_audit, "hapus konfigurasi Google Drive")
    return await _status(request)


@router.put("/api/google/drive/folder")
async def put_google_drive_folder(body: DriveFolderBody, request: Request) -> dict:
    """Simpan atau reset preferensi folder tujuan Google Drive (hanya metadata non-rahasia)."""
    folder = {"id": body.id or "", "name": body.name} if body.name and body.name.strip() else None
    try:
        await asyncio.to_thread(google_oauth.set_drive_save_folder, folder)
    except google_oauth.GoogleOAuthError as exc:
        raise api_error(400, exc.code, str(exc)) from None
    await asyncio.to_thread(_audit, "ubah folder tujuan Google Drive")
    return await _status(request)


@router.post("/api/google/drive/connect")
async def connect_google_drive() -> dict:
    """Mulai masuk Google Drive (scope drive.file saja). Mengembalikan ``auth_url`` untuk dibuka di browser."""
    try:
        started = await asyncio.to_thread(google_oauth.drive_begin_login)
    except google_oauth.GoogleOAuthError as exc:
        raise api_error(409, exc.code, str(exc)) from None
    await asyncio.to_thread(_audit, "mulai masuk Google Drive")
    return {"auth_url": started["auth_url"], "expires_in": started["expires_in"]}


@router.post("/api/google/drive/disconnect")
async def disconnect_google_drive(request: Request) -> dict:
    """Putuskan sambungan Google Drive tanpa memengaruhi Gmail."""
    await asyncio.to_thread(google_oauth.drive_disconnect)
    await asyncio.to_thread(_audit, "putuskan Google Drive")
    return await _status(request)
