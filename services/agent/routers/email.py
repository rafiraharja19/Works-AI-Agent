"""Pengaturan kanal Email (19.8) untuk aplikasi desktop: klien OAuth Google milik pemilik, sambungan Gmail, daftar pengirim, kode pairing.

Rahasia (client secret, refresh token) tidak pernah dikembalikan. Rute-rute ini TIDAK ada di daftar putih listener remote.
"""

import asyncio
from typing import Optional

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

import channel_screening
import google_oauth
import secret_store
from api_errors import api_error
from store import audit, remote

router = APIRouter()


class EmailSettings(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email_enabled: Optional[bool] = None
    email_allowed_senders: Optional[list[str]] = None
    email_screening: Optional[bool] = None


class OAuthClient(BaseModel):
    model_config = ConfigDict(extra="forbid")

    client_id: str = Field(min_length=10, max_length=300)
    client_secret: str = Field(min_length=6, max_length=300)


def _audit(summary: str, detail: Optional[dict] = None) -> None:
    try:
        audit.record("email_admin", "admin", "approved", summary=summary, detail=detail, actor="user")
    except Exception:  # noqa: BLE001
        pass


async def _status(request: Request) -> dict:
    settings = await asyncio.to_thread(remote.get_settings)
    oauth = await asyncio.to_thread(google_oauth.status)
    service = request.app.state.email_service
    return {"enabled": settings["email_enabled"], "allowed_senders": settings["email_allowed_senders"], "screening": settings["email_screening"], "screening_last_error": channel_screening.last_error("email"), "google": oauth, **service.status()}


@router.get("/api/email")
async def get_email(request: Request) -> dict:
    return await _status(request)


@router.put("/api/email")
async def put_email(body: EmailSettings, request: Request) -> dict:
    changes = body.model_dump(exclude_none=True)
    try:
        await asyncio.to_thread(remote.update_settings, changes)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    await request.app.state.email_service.apply()
    await asyncio.to_thread(_audit, "ubah pengaturan Email", changes)
    return await _status(request)


@router.put("/api/email/oauth-client")
async def put_oauth_client(body: OAuthClient, request: Request) -> dict:
    """Alias lama untuk ``PUT /api/google/oauth-client`` (klien OAuth Desktop bersama). Disimpan terenkripsi; nilai tidak pernah dikembalikan."""
    try:
        await asyncio.to_thread(google_oauth.save_client, body.client_id, body.client_secret)
    except (secret_store.SecretError, google_oauth.GoogleOAuthError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    await asyncio.to_thread(_audit, "simpan klien OAuth Google untuk Email")
    return await _status(request)


@router.delete("/api/email/oauth-client")
async def delete_oauth_client(request: Request) -> dict:
    """Alias lama untuk ``DELETE /api/google/oauth-client``."""
    await asyncio.to_thread(google_oauth.remove_client)
    await request.app.state.email_service.apply()
    await asyncio.to_thread(_audit, "hapus klien OAuth Google untuk Email")
    return await _status(request)


@router.post("/api/email/connect")
async def connect_gmail() -> dict:
    """Mulai masuk ke Google. Mengembalikan ``auth_url`` untuk dibuka di browser; pendengar loopback menyelesaikannya."""
    try:
        started = await asyncio.to_thread(google_oauth.begin_login)
    except google_oauth.GoogleOAuthError as exc:
        raise api_error(409, exc.code, str(exc)) from None
    await asyncio.to_thread(_audit, "mulai masuk Gmail untuk Email")
    return {"auth_url": started["auth_url"], "expires_in": started["expires_in"]}


@router.post("/api/email/disconnect")
async def disconnect_gmail(request: Request) -> dict:
    await asyncio.to_thread(google_oauth.disconnect)
    await request.app.state.email_service.apply()
    await asyncio.to_thread(_audit, "putuskan Gmail dari Email")
    return await _status(request)


@router.post("/api/email/pairing")
async def email_pairing(request: Request) -> dict:
    """Kode 8 karakter, sekali pakai, 5 menit. Pemilik mengirim ``/pair KODE`` dari alamat yang ingin dipasangkan ke alamat Gmail ini."""
    pairing = await asyncio.to_thread(remote.create_pairing, "email")
    await asyncio.to_thread(_audit, "buat kode pairing Email")
    return {**pairing, "address": request.app.state.email_service.status()["address"]}
