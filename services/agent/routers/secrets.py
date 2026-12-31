"""Rahasia/API key yang diatur dari GUI (Fase 8c-0). Nilai tidak pernah dikembalikan; hanya status."""

import asyncio
import time
from typing import Any, Callable
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, HTTPException, Request
from api_errors import api_error
from channels import CHANNEL_WEB_REMOTE, principal_for
from pydantic import BaseModel, ConfigDict, Field

import external_agents
import local_runtime
import provider_admin
import secret_store
import tools_secret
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


PROBE_CACHE_SECONDS = 30
_probes: dict[str, tuple[float, bool]] = {}


def _cached(name: str, probe: Callable[[], bool]) -> bool:
    """Cek port dan ``--version`` lambat: hasilnya dipakai ulang sebentar, tidak per permintaan."""
    hit = _probes.get(name)
    if hit is None or time.monotonic() - hit[0] >= PROBE_CACHE_SECONDS:
        hit = _probes[name] = (time.monotonic(), probe())
    return hit[1]


def _local_ready(provider: dict[str, Any]) -> bool:
    runtime = local_runtime.RUNTIMES.get(provider["id"])
    try:
        port = urlsplit(provider["base_url"]).port
    except ValueError:
        port = None
    if runtime is None or port != runtime.port:
        return True  # URL lokal buatan sendiri tidak bisa diperiksa: dianggap siap
    return _cached(provider["id"], lambda: local_runtime.port_alive(runtime.port, timeout=0.5))


def _can_answer() -> bool:
    """38.8b: masih ada yang bisa menjawab chat? Tanpa uji jaringan ke awan."""
    cloud, local = [], []
    for provider in provider_admin.list_providers():
        if provider["enabled"]:
            (local if provider_admin._is_local_provider(provider) else cloud).append(provider)
    return (
        any(key["has_key"] and key["state"] != "disabled" for provider in cloud for key in provider["keys"])
        or any(_local_ready(provider) for provider in local)
        or _cached("agent", lambda: any(external_agents.detect(agent)["installed"] for agent in external_agents.AGENTS))
    )


@router.get("/api/secrets")
async def list_secrets() -> dict:
    master_key = await asyncio.to_thread(secret_store.key_status)
    return {
        "secrets": await asyncio.to_thread(secret_store.status),
        "storage": "Windows Credential Manager (master key); values are encrypted in the database",
        "master_key": master_key,
        # None = tidak diperiksa: semua rahasia terbuka, jadi tidak ada banner yang perlu diputuskan
        "can_answer": None if master_key["state"] == "ok" else await asyncio.to_thread(_can_answer),
    }


@router.post("/api/secrets/master-key/new")
async def start_new_master_key() -> dict:
    """"Start with a new key": hanya saat kunci hilang; rahasia lama tidak dihapus."""
    try:
        await asyncio.to_thread(secret_store.start_new_key)
    except secret_store.SecretError as exc:
        raise api_error(409, "master_key_exists", str(exc)) from None
    await asyncio.to_thread(_audit, "new_key", "master-key")
    return await asyncio.to_thread(secret_store.key_status)


@router.post("/api/secrets/requests/{pending_id}")
async def fill_secret_request(pending_id: str, request: Request) -> dict:
    """Nilai dari kartu ``request_secret`` (26.3). Body dibaca manual: galat 422 bawaan FastAPI memantulkan ``input``."""
    try:
        body = await request.json()
    except (ValueError, RecursionError):
        body = None
    if not isinstance(body, dict):
        raise api_error(400, "invalid_secret_value", "Send a JSON object with a value.")
    if body.get("overwrite") is not None and principal_for(request).channel == CHANNEL_WEB_REMOTE:  # lapis kedua: rute sudah tidak di ALLOWED
        raise api_error(403, "not_available_remotely", "Replacing a secret is not available from a remote device.")
    try:
        name = await asyncio.to_thread(tools_secret.fill, pending_id, body.get("value"), body.get("overwrite"))
    except tools_secret.RequestError as exc:
        raise api_error(exc.status, exc.code, str(exc)) from None
    await asyncio.to_thread(_audit, "set", name)
    return {"saved": f"secret:{name}"}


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

CHECKS: dict[str, tuple[str, str | None]] = {  # nama rahasia -> (kind, base_url); daftar model dipanggil lewat provider_admin.probe (22.2-b)
    "gemini_api_key": ("gemini", None),
    "groq_api_key": ("openai_compat", "https://api.groq.com/openai/v1"),
    "anthropic_api_key": ("anthropic", None),
}


def check_key(name: str) -> dict[str, Any]:
    key = secret_store.resolve_env(name.upper())
    if not key:
        return {"ok": False, "detail": "No value has been set."}
    if name == "tavily_api_key":
        try:
            response = httpx.post("https://api.tavily.com/search", json={"api_key": key, "query": "test", "max_results": 1}, timeout=15.0)
        except httpx.HTTPError as exc:
            return {"ok": False, "detail": f"Could not reach the provider ({type(exc).__name__})."}
        if response.status_code in (401, 403):
            return {"ok": False, "detail": "The provider rejected the key."}
        return {"ok": response.status_code < 400, "detail": "The key was accepted." if response.status_code < 400 else f"The provider answered {response.status_code}."}
    if name == "brave_api_key":
        try:
            response = httpx.get("https://api.search.brave.com/res/v1/web/search", params={"q": "test", "count": 1}, headers={"X-Subscription-Token": key, "Accept": "application/json"}, timeout=15.0)
        except httpx.HTTPError as exc:
            return {"ok": False, "detail": f"Could not reach the provider ({type(exc).__name__})."}
        if response.status_code in (401, 403, 422):
            return {"ok": False, "detail": "The provider rejected the key."}
        return {"ok": response.status_code < 400, "detail": "The key was accepted." if response.status_code < 400 else f"The provider answered {response.status_code}."}
    if name not in CHECKS:
        return {"ok": False, "detail": "There is no automatic test for this secret."}
    kind, base_url = CHECKS[name]
    try:
        result = provider_admin.probe(kind, base_url, api_key=key)
    except provider_admin.AdminError as exc:
        return {"ok": False, "detail": str(exc)}
    if result["status"] == "not_reachable":
        return {"ok": False, "detail": "Could not reach the provider."}
    if result["ok"]:
        return {"ok": True, "detail": result["detail"] if result["status"] == "rate_limited" else "The key was accepted."}
    return {"ok": False, "detail": result["detail"]}


@router.post("/api/secrets/{name}/test")
async def test_secret(name: str) -> dict:
    if not secret_store.NAME_RE.match(name):
        raise api_error(400, "invalid_secret_name", "That secret name is not valid.")
    return await asyncio.to_thread(check_key, name)
