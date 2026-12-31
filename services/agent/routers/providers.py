"""Provider, model, dan rute peran untuk UI (Fase 8-API-2). Semua perubahan dicatat di `audit_log` sebagai tindakan pengguna."""

import asyncio
from typing import Any, Literal, Optional
from urllib.parse import urlsplit

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from api_errors import api_error
from pydantic import BaseModel, ConfigDict, Field, ValidationError

import local_models
import local_runtime
import model_catalog
import provider_admin
import provider_presets
from store import audit

router = APIRouter()


class ProviderBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: str = Field(max_length=32)
    name: str = Field(min_length=1, max_length=100)
    base_url: Optional[str] = Field(default=None, max_length=1024)
    api_key_ref: Optional[str] = Field(default=None, max_length=100)
    enabled: bool = True
    daily_request_limit: Optional[int] = Field(default=None, ge=1, le=100_000_000)
    extra_key_refs: Optional[list[str]] = Field(default=None)  # None = tidak berubah; daftar (juga kosong) menggantikan pool (15.3-e)
    key_strategy: Optional[Literal["round_robin", "priority"]] = Field(default=None)  # None = tidak berubah (15.10-d)


class ProbeBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: str = Field(max_length=32)
    base_url: Optional[str] = Field(default=None, max_length=1024)
    secret_name: Optional[str] = Field(default=None, max_length=100)
    api_key: Optional[str] = None  # tanpa max_length: galat validasi FastAPI memantulkan nilai input; panjang diperiksa di provider_admin


class KeysImportBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: str  # tanpa max_length: panjang diperiksa di provider_admin.import_keys


class LocalStartBody(BaseModel):
    model_config = ConfigDict(extra="forbid")  # hanya `preset_id`: tidak ada argumen, path, atau perintah dari permintaan

    preset_id: str = Field(max_length=32)


class QuickModel(BaseModel):
    model_config = ConfigDict(extra="forbid")

    model_id: str = Field(max_length=128)
    remote_name: Optional[str] = Field(default=None, max_length=200)
    capabilities: dict[str, Any] = Field(default_factory=dict)
    input_usd_per_mtok: Optional[float] = Field(default=None, ge=0)
    output_usd_per_mtok: Optional[float] = Field(default=None, ge=0)


class QuickAddBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    preset_id: Optional[str] = Field(default=None, max_length=32)
    provider_id: Optional[str] = Field(default=None, max_length=32)
    kind: Optional[str] = Field(default=None, max_length=32)
    name: Optional[str] = Field(default=None, max_length=100)
    base_url: Optional[str] = Field(default=None, max_length=1024)
    secret_name: Optional[str] = Field(default=None, max_length=64)
    api_key: Optional[str] = None  # tanpa max_length; panjang diperiksa di secret_store (galat validasi route ini tanpa `input`)
    models: list[QuickModel] = Field(max_length=provider_admin.MAX_QUICK_MODELS)


class ModelBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    provider_id: str = Field(max_length=32)
    remote_name: Optional[str] = Field(default=None, max_length=200)
    capabilities: dict[str, Any] = Field(default_factory=dict)
    input_usd_per_mtok: Optional[float] = Field(default=None, ge=0)
    output_usd_per_mtok: Optional[float] = Field(default=None, ge=0)


class RoleBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    models: list[str] = Field(max_length=provider_admin.MAX_ROLE_MODELS)


class CatalogSettingsBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    auto_refresh: bool


class PriceSourceBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    provider_id: str = Field(min_length=1, max_length=32)
    model_id: str = Field(min_length=1, max_length=128)
    source: Optional[Literal["manual", "models_dev", "openrouter"]] = None


def _audit(summary: str, **detail: Any) -> None:
    audit.record("providers", "admin", "approved", summary=summary, detail=detail or None, actor="user")


def _translate(exc: Exception) -> HTTPException:
    if isinstance(exc, provider_admin.NotFound):
        return api_error(404, "not_found", "Not found.")
    if isinstance(exc, provider_admin.Conflict):
        return HTTPException(status_code=409, detail={"code": "already_exists", "message": str(exc)})
    if isinstance(exc, provider_admin.InUse):
        return HTTPException(status_code=409, detail={"code": "builtin_provider", "message": str(exc)})
    return HTTPException(status_code=400, detail=str(exc))


async def _run(func, *args, **kwargs):
    try:
        return await asyncio.to_thread(func, *args, **kwargs)
    except (provider_admin.AdminError, provider_admin.NotFound, provider_admin.InUse, provider_admin.Conflict) as exc:
        raise _translate(exc) from None


@router.get("/api/readiness")
async def get_readiness(
    conversation_id: Optional[str] = Query(default=None, max_length=128),
    role: Optional[str] = Query(default=None, max_length=32),
) -> dict:
    """Status kesiapan lokal per peran dan percakapan (31b.4). Murni DB + cache memori, 0 panggilan jaringan keluar, tidak ada di daftar putih remote."""
    return await _run(provider_admin.readiness, conversation_id=conversation_id, role=role)


@router.get("/api/providers")
async def list_providers() -> dict:
    return {"providers": await asyncio.to_thread(provider_admin.list_providers)}


@router.get("/api/providers/presets")
async def list_provider_presets() -> dict:
    """Preset bawaan untuk sheet Add provider (22.2-a). Tidak ada di daftar putih remote."""
    try:
        return {"presets": await asyncio.to_thread(provider_presets.load)}
    except provider_presets.PresetError:
        raise api_error(500, "presets_invalid", "The provider preset file is invalid.") from None


@router.post("/api/providers/probe")
async def probe_provider(body: ProbeBody) -> dict:
    """Uji sambungan dan ambil daftar model (22.2-b). Kunci tidak dikembalikan atau dicatat. Tidak ada di daftar putih remote."""
    return await _run(provider_admin.probe, body.kind, body.base_url, secret_name=body.secret_name, api_key=body.api_key)


def local_ready(provider: dict[str, Any]) -> bool:
    """38.8b: penyedia lokal ini sedang berjalan? Dipakai ``GET /api/secrets``."""
    runtime = local_runtime.RUNTIMES.get(provider["id"])
    try:
        port = urlsplit(provider["base_url"]).port
    except ValueError:
        port = None
    if runtime is None or port != runtime.port:
        return True  # URL lokal buatan sendiri tidak bisa diperiksa: dianggap siap
    return local_runtime.port_alive(runtime.port, timeout=0.5)


@router.get("/api/providers/local/status")
async def local_runtime_status() -> dict:
    """Ollama dan LM Studio: terpasang (lokasi resmi yang dipin) dan port menjawab (25.2). Tanpa path. Tidak ada di daftar putih remote."""
    return {"runtimes": await asyncio.to_thread(local_runtime.status)}


@router.post("/api/providers/local/start")
async def start_local_runtime(body: LocalStartBody) -> dict:
    """Nyalakan Ollama atau LM Studio sekali (25.2): perintah tetap, proses terlepas, tunggu port maks 20 dtk. Bukan tool agent. Tidak ada di daftar putih remote."""
    if body.preset_id not in local_runtime.RUNTIMES:
        try:
            known = {preset["id"] for preset in await asyncio.to_thread(provider_presets.load)}
        except provider_presets.PresetError:
            raise api_error(500, "presets_invalid", "The provider preset file is invalid.") from None
        if body.preset_id in known:
            raise api_error(400, "not_startable", "Works can only start Ollama and LM Studio.")
        raise api_error(404, "not_found", "Not found.")

    def record_spawn(ok: bool) -> None:  # dipanggil di thread `start` tepat setelah percobaan menjalankan, sebelum tunggu 20 dtk: baris ada walau permintaan batal
        audit.record_quietly("providers", "admin", "approved" if ok else "failed", summary=f"nyalakan server lokal {body.preset_id}", detail={"preset": body.preset_id, "result": "spawned" if ok else "failed"}, actor="user")

    return await asyncio.to_thread(local_runtime.start, body.preset_id, on_spawn=record_spawn)


@router.get("/api/providers/catalog")
async def get_model_catalog() -> dict:
    """Status katalog harga dan kapabilitas model (25.4). Tidak ada di daftar putih remote."""
    return await asyncio.to_thread(model_catalog.status)


@router.post("/api/providers/catalog/refresh")
async def refresh_model_catalog() -> dict:
    """Segarkan katalog dari models.dev dan OpenRouter tanpa kredensial (25.4). Gagal tetap memakai salinan terakhir. Tidak ada di daftar putih remote."""
    result = await asyncio.to_thread(model_catalog.refresh)
    await asyncio.to_thread(_audit, "segarkan katalog model", status=result["status"], last_error=result.get("last_error"))
    return result


@router.put("/api/providers/catalog/settings")
async def put_model_catalog_settings(body: CatalogSettingsBody) -> dict:
    """Ubah sakelar penyegaran otomatis harian katalog model (25.4). Tidak ada di daftar putih remote."""
    await asyncio.to_thread(model_catalog.set_auto_refresh, body.auto_refresh)
    await asyncio.to_thread(_audit, "atur penyegaran otomatis katalog model", auto_refresh=body.auto_refresh)
    return await asyncio.to_thread(model_catalog.status)


@router.put("/api/providers/catalog/price-source")
async def put_model_price_source(body: PriceSourceBody) -> dict:
    """Pilih sumber harga per model di app_settings (25.4, D-3/D-4). Harga katalog tidak ditulis ke provider_models. Tidak ada di daftar putih remote."""
    model = await _run(provider_admin.set_model_price_source, body.provider_id, body.model_id, body.source)
    await asyncio.to_thread(_audit, f"atur sumber harga model {body.model_id}", provider=body.provider_id, model=body.model_id, source=body.source)
    return {"model": model}


@router.post("/api/providers/quick-add")
async def quick_add_provider(request: Request) -> dict:
    """Tambah cepat (22.2-c): kunci + provider + model dalam satu transaksi; tidak menyentuh rute peran (K-9). Tidak ada di daftar putih remote."""
    try:  # divalidasi manual: galat validasi FastAPI memantulkan `input` (memuat api_key); di sini dibuang
        body = QuickAddBody.model_validate(await request.json())
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=exc.errors(include_input=False, include_url=False, include_context=False)) from None
    except ValueError:
        raise api_error(400, "invalid_json", "The request body is not valid JSON.") from None
    fields = body.model_dump()
    fields["models"] = [item.model_dump() for item in body.models]
    try:
        result = await _run(provider_admin.quick_add, **fields)
    except provider_presets.PresetError:
        raise api_error(500, "presets_invalid", "The provider preset file is invalid.") from None
    provider = result["provider"]
    await asyncio.to_thread(_audit, f"tambah cepat provider {provider['id']}", provider=provider["id"], preset=body.preset_id, kind=provider["kind"], api_key_ref=provider["api_key_ref"], models=[m["model_id"] for m in result["models"]])
    return result


@router.put("/api/providers/{provider_id}")
async def put_provider(provider_id: str, body: ProviderBody) -> dict:
    provider = await _run(provider_admin.put_provider, provider_id, **body.model_dump())
    await asyncio.to_thread(_audit, f"simpan provider {provider_id}", provider=provider_id, kind=body.kind, enabled=body.enabled, api_key_ref=body.api_key_ref, extra_key_refs=body.extra_key_refs)
    return {"provider": provider}


@router.post("/api/providers/{provider_id}/keys/reset")
async def reset_provider_keys(provider_id: str) -> dict:
    """Aktifkan lagi kunci yang dinonaktifkan (401/402/403-key) atau sedang cooldown, serta tutup circuit breaker model milik provider (15.3-e, 31b.1)."""
    provider = await _run(provider_admin.reset_keys, provider_id)
    await asyncio.to_thread(_audit, f"aktifkan ulang kunci {provider_id}", provider=provider_id)
    return {"provider": provider}


@router.post("/api/providers/{provider_id}/keys/import")
async def import_provider_keys(provider_id: str, request: Request) -> dict:
    """Impor teks satu kunci per baris ke pool provider (25.6): `{text}`. Hasil `{found, duplicates, invalid, total, provider}`; `total` > 50 menolak seluruh impor (409 `key_limit`).
    Badan dibatasi dan divalidasi manual: galat validasi FastAPI memantulkan `input` (berisi kunci). Nilai tidak masuk respons, log, atau audit."""
    limit = provider_admin.MAX_IMPORT_CHARS * 4 + 1024  # batas byte kasar (UTF-8 maks 4 byte per huruf) sebelum JSON dibaca; panjang teks yang tepat diperiksa di provider_admin
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > limit:
        raise api_error(413, "body_too_large", f"The request body can be at most {limit} bytes.")
    chunks = bytearray()
    async for chunk in request.stream():
        chunks.extend(chunk)
        if len(chunks) > limit:
            raise api_error(413, "body_too_large", f"The request body can be at most {limit} bytes.")
    raw = bytes(chunks)
    try:
        body = KeysImportBody.model_validate_json(raw)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=exc.errors(include_input=False, include_url=False, include_context=False)) from None
    try:
        result = await asyncio.to_thread(provider_admin.import_keys, provider_id, body.text)
    except provider_admin.KeyLimit as exc:
        raise HTTPException(status_code=409, detail={"code": "key_limit", "message": str(exc), **exc.counts}) from None
    except (provider_admin.AdminError, provider_admin.NotFound) as exc:
        raise _translate(exc) from None
    await asyncio.to_thread(_audit, f"impor kunci {provider_id}", provider=provider_id, found=result["found"], duplicates=result["duplicates"], invalid=result["invalid"], total=result["total"])
    return result


@router.delete("/api/providers/{provider_id}")
async def delete_provider(provider_id: str) -> dict:
    await _run(provider_admin.delete_provider, provider_id)
    await asyncio.to_thread(_audit, f"hapus provider {provider_id}", provider=provider_id)
    return {"deleted": True}


@router.get("/api/models")
async def list_models() -> dict:
    import provider_router

    # `selectable`: model yang boleh dipilih untuk percakapan (sama dengan `/model`); dipakai pemilih di halaman awal tanpa percakapan.
    return {"models": await asyncio.to_thread(provider_admin.list_models), "selectable": await asyncio.to_thread(provider_router.selectable_models)}


@router.post("/api/models/{model_id:path}/health/reset")
async def reset_model_health(model_id: str) -> dict:
    """Reset manual circuit breaker satu model ke ``closed`` (31b.1). Tidak ada di daftar putih remote."""
    health = await _run(provider_admin.reset_model_health, model_id)
    await asyncio.to_thread(_audit, f"reset circuit breaker model {model_id}", model=model_id)
    return {"model_id": model_id, "health": health}


@router.put("/api/models/{model_id:path}")
async def put_model(model_id: str, body: ModelBody) -> dict:
    model = await _run(provider_admin.put_model, model_id, **body.model_dump())
    await asyncio.to_thread(_audit, f"simpan model {model_id}", model=model_id, provider=body.provider_id)
    return {"model": model}


@router.delete("/api/models/{model_id:path}")
async def delete_model(model_id: str) -> dict:
    await _run(provider_admin.delete_model, model_id)
    await asyncio.to_thread(_audit, f"hapus model {model_id}", model=model_id)
    return {"deleted": True}


@router.get("/api/roles")
async def list_roles() -> dict:
    return {"roles": await asyncio.to_thread(provider_admin.list_roles)}


@router.put("/api/roles/{role}")
async def put_role(role: str, body: RoleBody) -> dict:
    models = await _run(provider_admin.put_role, role, body.models)
    await asyncio.to_thread(_audit, f"atur rute peran {role}", role=role, models=models)
    return {"role": role, "models": models}


# --- Katalog dan unduh model Ollama (25.5) ----------------------------------------------------------------------------------------------
# Blok terpisah di akhir berkas. Bukan tool agent dan tidak ada di daftar putih remote; satu-satunya nilai dari permintaan yang sampai ke Ollama
# adalah nama katalog yang sudah divalidasi (`local_models.begin_pull`).

_PULL_DECISION = {"started": "approved", "completed": "approved", "cancelled": "approved", "failed": "failed"}


class LocalPullBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    model: str = Field(max_length=100)


def _audit_pull(event: str, job: local_models.Job) -> None:
    """Dipanggil `local_models` untuk started/completed/cancelled/failed. Detail hanya nama katalog dan kode pendek (pesan Ollama dipotong 200 huruf)."""
    detail: dict[str, Any] = {"model": job.ref, "result": event}
    if event == "failed":
        detail.update(code=job.code, ollama_message=job.error_text)
    audit.record_quietly("providers", "admin", _PULL_DECISION[event], summary=f"unduh model {job.ref}: {event}", detail=detail, actor="user")


@router.get("/api/providers/local/models")
async def list_local_models() -> dict:
    """Katalog model Ollama digabung dengan yang terpasang (25.5). Tanpa path. Tidak ada di daftar putih remote."""
    try:
        return await asyncio.to_thread(local_models.list_models)
    except local_models.CatalogError:
        raise api_error(500, "catalog_invalid", "The Ollama model catalog is invalid.") from None


@router.post("/api/providers/local/pull")
async def pull_local_model(body: LocalPullBody):
    """Unduh satu model katalog lewat Ollama di loopback dan alirkan progresnya sebagai SSE (25.5). Satu unduhan sekaligus. Bukan tool agent. Tidak ada di daftar putih remote."""
    try:
        job = await asyncio.to_thread(local_models.begin_pull, body.model, _audit_pull)
    except local_models.CatalogError:
        raise api_error(500, "catalog_invalid", "The Ollama model catalog is invalid.") from None
    except local_models.NotInCatalog:
        raise api_error(404, "not_in_catalog", "That model is not in the Works catalog.") from None
    except local_models.Busy:
        raise api_error(409, "pull_in_progress", "Another model is already downloading.") from None
    except local_models.SigninRequired:
        raise api_error(409, "ollama_signin_required", "Sign in to Ollama to use cloud models.") from None
    except local_models.InsufficientDisk as exc:
        raise HTTPException(status_code=507, detail={"code": "insufficient_disk", "message": "Not enough free disk space for this model.", "required_bytes": exc.required, "free_bytes": exc.free}) from None
    except local_models.PullError as exc:
        if exc.code == "cancelled":
            raise api_error(409, "pull_cancelled", "The download was cancelled before it started.") from None
        if exc.code == "ollama_unreachable":
            raise api_error(503, "ollama_unreachable", "Ollama is not running. Start it and try again.") from None
        raise api_error(502, "ollama_error", "Ollama refused the download.") from None
    return StreamingResponse(local_models.stream(job), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no", "Connection": "keep-alive"})


@router.delete("/api/providers/local/pull")
async def cancel_local_pull() -> dict:
    """Batalkan unduhan yang berjalan (25.5). `status`: `cancelled` (berhenti), `idle` (tidak ada unduhan), `running` (sinyal batal terkirim tapi belum berhenti dalam 5 dtk; periksa lagi), atau keadaan akhir bila unduhan selesai/gagal tepat saat itu. Tidak ada di daftar putih remote."""
    job = await asyncio.to_thread(local_models.cancel)
    return {"status": "idle"} if job is None else {"status": job.state, "model": job.ref}
