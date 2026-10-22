"""Rahasia/API key yang diatur dari GUI (Fase 8c-0). Nilai tidak pernah dikembalikan; hanya status."""

import asyncio
from typing import Any

import httpx
from fastapi import APIRouter, HTTPException
from api_errors import api_error
from pydantic import BaseModel, ConfigDict, Field

import secret_store
from store import audit

router = APIRouter()


class SecretValue(BaseModel):
    model_config = ConfigDict(extra="forbid")

    value: str = Field(min_length=1, max_length=secret_store.MAX_VALUE_CHARS)


def _audit(action: str, name: str) -> None:
    try:
        audit.record(f"secret_{action}", "write", "allowed", summary=name, actor="user", detail={"name": name})  # tanpa nilai
    except Exception:  # noqa: BLE001
        pass


def _bad(exc: Exception) -> HTTPException:
    return HTTPException(status_code=400, detail=str(exc))


@router.get("/api/secrets")
async def list_secrets() -> dict:
    return {"secrets": await asyncio.to_thread(secret_store.status), "storage": "Windows Credential Manager (master key); nilai terenkripsi di database"}


@router.put("/api/secrets/{name}")
async def put_secret(name: str, body: SecretValue) -> dict:
    try:
        status = await asyncio.to_thread(secret_store.put, name, body.value)
    except secret_store.SecretError as exc:
        raise _bad(exc) from None
    await asyncio.to_thread(_audit, "set", name)
    return status


@router.delete("/api/secrets/{name}")
async def delete_secret(name: str) -> dict:
    try:
        removed = await asyncio.to_thread(secret_store.delete, name)
    except secret_store.SecretError as exc:
        raise _bad(exc) from None
    if not removed:
        raise api_error(404, "secret_not_stored", "That secret is not stored in the app.")
    await asyncio.to_thread(_audit, "delete", name)
    return {"removed": True}


# --- uji kunci ke penyedia (best-effort; tidak pernah mengembalikan kunci) ------------------------------------------

CHECKS: dict[str, tuple[str, str]] = {
    "gemini_api_key": ("GET", "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1"),
    "groq_api_key": ("GET", "https://api.groq.com/openai/v1/models"),
    "anthropic_api_key": ("GET", "https://api.anthropic.com/v1/models"),
}


def _request_for(name: str, key: str) -> tuple[str, str, dict[str, str], dict[str, Any] | None]:
    method, url = CHECKS[name]
    if name == "gemini_api_key":
        return method, url, {"x-goog-api-key": key}, None
    if name == "anthropic_api_key":
        return method, url, {"x-api-key": key, "anthropic-version": "2023-06-01"}, None
    return method, url, {"authorization": f"Bearer {key}"}, None


def check_key(name: str) -> dict[str, Any]:
    key = secret_store.resolve_env(name.upper())
    if not key:
        return {"ok": False, "detail": "No value has been set."}
    if name == "tavily_api_key":
        method, url, headers, body = "POST", "https://api.tavily.com/search", {}, {"api_key": key, "query": "test", "max_results": 1}
    elif name in CHECKS:
        method, url, headers, body = _request_for(name, key)
    else:
        return {"ok": False, "detail": "There is no automatic test for this secret."}
    try:
        response = httpx.request(method, url, headers=headers, json=body, timeout=15.0)
    except httpx.HTTPError as exc:
        return {"ok": False, "detail": f"Could not reach the provider ({type(exc).__name__})."}
    if response.status_code in (401, 403):
        return {"ok": False, "detail": "The provider rejected the key."}
    if response.status_code == 429:
        return {"ok": True, "detail": "The key is valid (the provider is rate limiting right now)."}
    return {"ok": response.status_code < 400, "detail": "The key was accepted." if response.status_code < 400 else f"The provider answered {response.status_code}."}


@router.post("/api/secrets/{name}/test")
async def test_secret(name: str) -> dict:
    if not secret_store.NAME_RE.match(name):
        raise api_error(400, "invalid_secret_name", "That secret name is not valid.")
    return await asyncio.to_thread(check_key, name)
