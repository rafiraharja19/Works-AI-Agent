"""Pengaturan akses jarak jauh untuk aplikasi desktop (Fase 10). Hanya lewat listener desktop (token sesi); rute ini TIDAK ada di
daftar putih listener remote, jadi perangkat jauh tidak dapat memasangkan perangkat lain atau mengubah pengaturan."""

import asyncio
from typing import Optional

from fastapi import APIRouter, HTTPException, Request
from api_errors import api_error
from pydantic import BaseModel, ConfigDict, Field

import push_web
import secret_store
from store import audit, remote

router = APIRouter()


class RemoteSettings(BaseModel):
    model_config = ConfigDict(extra="forbid")

    remote_enabled: Optional[bool] = None
    remote_hostname: Optional[str] = Field(default=None, max_length=253)
    new_devices_can_approve: Optional[bool] = None


class DevicePermission(BaseModel):
    model_config = ConfigDict(extra="forbid")

    can_approve: bool


def _audit(summary: str, detail: Optional[dict] = None) -> None:
    try:
        audit.record("remote_admin", "admin", "approved", summary=summary, detail=detail, actor="user")
    except Exception:  # noqa: BLE001
        pass


async def _status(request: Request) -> dict:
    listener = request.app.state.remote_listener
    settings = await asyncio.to_thread(remote.get_settings)
    devices = await asyncio.to_thread(remote.list_devices)
    hostname = settings["remote_hostname"]
    return {
        "enabled": settings["remote_enabled"],
        "hostname": hostname,
        "new_devices_can_approve": settings["new_devices_can_approve"],
        "listener": listener.status(),
        "serve_command": f"tailscale serve --bg --https=443 http://127.0.0.1:{listener.port}",
        "url": f"https://{hostname}/" if hostname else None,
        "devices": devices,
    }


@router.get("/api/remote")
async def get_remote(request: Request) -> dict:
    return await _status(request)


@router.put("/api/remote")
async def put_remote(body: RemoteSettings, request: Request) -> dict:
    changes = body.model_dump(exclude_none=True)
    try:
        await asyncio.to_thread(remote.update_settings, changes)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    await request.app.state.remote_listener.apply()
    await asyncio.to_thread(_audit, "ubah pengaturan akses jarak jauh", changes)
    return await _status(request)


@router.post("/api/remote/pairing")
async def create_pairing(request: Request) -> dict:
    """Kode sekali pakai (5 menit) untuk memasangkan satu perangkat. Kode polos hanya ada di respons ini."""
    settings = await asyncio.to_thread(remote.get_settings)
    if not settings["remote_enabled"]:
        raise api_error(409, "remote_disabled", "Turn on remote access first.")
    pairing = await asyncio.to_thread(remote.create_pairing, "device")
    hostname = settings["remote_hostname"]
    await asyncio.to_thread(_audit, "buat kode pairing perangkat")
    return {"expires_at": pairing["expires_at"], "url": f"https://{hostname}/#/pair?code={pairing['code']}"}


@router.patch("/api/remote/devices/{device_id}")
async def set_device_permission(device_id: str, body: DevicePermission) -> dict:
    """Izin menyetujui per perangkat. Hanya desktop: rute ini tidak ada di daftar putih listener remote."""
    if not await asyncio.to_thread(remote.set_can_approve, device_id, body.can_approve):
        raise api_error(404, "device_not_found", "Device not found or already revoked.")
    await asyncio.to_thread(_audit, "ubah izin perangkat", {"device_id": device_id, "can_approve": body.can_approve})
    return {"device_id": device_id, "can_approve": body.can_approve}


@router.delete("/api/remote/devices/{device_id}")
async def revoke_device(device_id: str) -> dict:
    if not await asyncio.to_thread(remote.revoke_device, device_id):
        raise api_error(404, "device_not_found", "Device not found or already revoked.")
    await asyncio.to_thread(_audit, "cabut perangkat", {"device_id": device_id})
    return {"revoked": True}


@router.post("/api/remote/revoke-all")
async def revoke_all() -> dict:
    count = await asyncio.to_thread(remote.revoke_all)
    await asyncio.to_thread(_audit, "cabut semua perangkat", {"count": count})
    return {"revoked": count}


# --- Web Push (32.2): hanya perangkat berpasangan; kunci privat VAPID tidak pernah keluar, endpoint tidak pernah dikembalikan ---


class PushKeys(BaseModel):
    p256dh: str = Field(max_length=200)
    auth: str = Field(max_length=100)


class PushSubscription(BaseModel):
    endpoint: str = Field(max_length=push_web.MAX_ENDPOINT_LENGTH)
    keys: PushKeys


def _paired_device(request: Request) -> str:
    """ID perangkat dari identitas yang ditulis gerbang remote, tidak pernah dari body. Listener desktop tidak punya identitas ini."""
    device_id = request.scope.get("works_device")
    if not device_id:
        raise api_error(403, "paired_device_required", "Only a paired device can manage its push subscription.")
    return str(device_id)


@router.get("/api/remote/push-public-key")
async def get_push_public_key(request: Request) -> dict:
    _paired_device(request)
    try:
        return {"public_key": await asyncio.to_thread(push_web.public_key)}
    except (push_web.PushError, secret_store.SecretError) as exc:
        raise api_error(409, "push_key_unavailable", str(exc)) from None


@router.post("/api/remote/push-subscription")
async def post_push_subscription(body: PushSubscription, request: Request) -> dict:
    device_id = _paired_device(request)
    try:
        endpoint = push_web.validate_endpoint(body.endpoint)
        p256dh, auth = push_web.validate_keys(body.keys.p256dh, body.keys.auth)
    except push_web.PushError as exc:
        raise api_error(422, "invalid_push_subscription", str(exc)) from None
    await asyncio.to_thread(remote.save_push_subscription, device_id, endpoint, p256dh, auth)
    return {"subscribed": True}


@router.delete("/api/remote/push-subscription")
async def delete_push_subscription(request: Request) -> dict:
    device_id = _paired_device(request)
    return {"subscribed": False, "removed": await asyncio.to_thread(remote.delete_push_subscription, device_id)}

