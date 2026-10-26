"""Brankas kredensial untuk browser (15.7-b). Nilai hanya masuk (PUT); tidak ada rute yang mengembalikannya."""

import asyncio
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

import vault
from api_errors import api_error
from store import audit

router = APIRouter()


class VaultPut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    domain: str = Field(min_length=1, max_length=300)
    value: str = Field(min_length=1, max_length=vault.MAX_VALUE_CHARS)


def _audit(action: str, name: str, domain: str = "") -> None:
    try:
        audit.record(f"vault_{action}", "write", "allowed", summary=f"{name} ({domain})" if domain else name, actor="user", detail={"name": name, "domain": domain})  # tanpa nilai
    except Exception:  # noqa: BLE001
        pass


def _bad(exc: vault.VaultError):
    return api_error(400, exc.code, str(exc))


@router.get("/api/vault")
async def list_vault() -> dict[str, Any]:
    return {"entries": await asyncio.to_thread(vault.entries), "limit": vault.MAX_ENTRIES}


@router.put("/api/vault/{name}")
async def put_vault(name: str, body: VaultPut) -> dict[str, Any]:
    try:
        entry = await asyncio.to_thread(vault.put, name, body.domain, body.value)
    except vault.VaultError as exc:
        raise _bad(exc) from None
    await asyncio.to_thread(_audit, "set", name, entry["domain"])
    return entry


@router.delete("/api/vault/{name}")
async def delete_vault(name: str) -> dict[str, Any]:
    try:
        removed = await asyncio.to_thread(vault.delete, name)
    except vault.VaultError as exc:
        raise _bad(exc) from None
    if not removed:
        raise api_error(404, "vault_not_found", "No vault entry has that name.")
    await asyncio.to_thread(_audit, "delete", name)
    return {"removed": True}
