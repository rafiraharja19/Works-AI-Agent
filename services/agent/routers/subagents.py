"""Pengaturan subagent (Fase 5) untuk GUI: pengaturan global, profil (termasuk checklist tool), katalog tool, dan riwayat.

Semua nilai disimpan di database dan dapat diubah pengguna; kebijakan keamanan yang tidak boleh diubah (izin <= induk, tanpa subagent
bersarang, tindakan berisiko tidak otomatis, tanpa artifact) ada di ``subagents.py`` dan tidak muncul sebagai opsi.
"""

import asyncio
from typing import Any, Optional

from fastapi import APIRouter, HTTPException, Query
from api_errors import api_error
from pydantic import BaseModel, ConfigDict, Field

import subagents
from store import subagent_proposals as proposals
from store import subagents as store

router = APIRouter()


class SettingsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: Optional[bool] = None
    max_parallel: Optional[int] = None
    max_per_task: Optional[int] = None
    max_items_per_call: Optional[int] = None
    default_profile: Optional[str] = None
    max_tokens_per_subagent: Optional[int] = None  # 0 = tanpa batas
    max_tokens_per_task: Optional[int] = None  # 0 = tanpa batas
    skill_char_budget: Optional[int] = None  # 0 = tanpa batas


class ProfileCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=32)
    name: str = Field(min_length=1, max_length=80)
    description: str = Field(default="", max_length=300)
    instruction: str = Field(min_length=1, max_length=4000)
    model: Optional[str] = Field(default=None, max_length=100)
    tools: list[str] = Field(default_factory=list)
    skills: list[str] = Field(default_factory=list)
    max_seconds: int = 120
    max_steps: int = 6
    max_result_chars: int = 2000
    enabled: bool = True
    icon: str = Field(default=store.DEFAULT_ICON, max_length=20)
    tint: str = Field(default=store.DEFAULT_TINT, max_length=20)


class ProfileUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Optional[str] = Field(default=None, max_length=80)
    description: Optional[str] = Field(default=None, max_length=300)
    instruction: Optional[str] = Field(default=None, max_length=4000)
    model: Optional[str] = Field(default=None, max_length=100)
    tools: Optional[list[str]] = None
    skills: Optional[list[str]] = None
    max_seconds: Optional[int] = None
    max_steps: Optional[int] = None
    max_result_chars: Optional[int] = None
    enabled: Optional[bool] = None  # sakelar per profil; profil default tidak bisa dimatikan (409)
    icon: Optional[str] = Field(default=None, max_length=20)
    tint: Optional[str] = Field(default=None, max_length=20)


class ProposalCreate(BaseModel):
    """Pemilik membuat profil dari usulan; setiap field yang dikirim menggantikan isi usulan ("Edit then create"). Profil selalu mulai mati."""

    model_config = ConfigDict(extra="forbid")

    id: Optional[str] = Field(default=None, min_length=1, max_length=32)
    name: Optional[str] = Field(default=None, max_length=80)
    description: Optional[str] = Field(default=None, max_length=300)
    instruction: Optional[str] = Field(default=None, max_length=4000)
    model: Optional[str] = Field(default=None, max_length=100)
    tools: Optional[list[str]] = None
    skills: Optional[list[str]] = None
    max_seconds: Optional[int] = None
    max_steps: Optional[int] = None
    max_result_chars: Optional[int] = None

class DuplicateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    new_id: str = Field(min_length=1, max_length=32)
    name: Optional[str] = Field(default=None, max_length=80)


def _bad(exc: Exception) -> HTTPException:
    return HTTPException(status_code=400, detail=str(exc))


def _ready() -> None:
    store.ensure_defaults()


def _annotated(profile: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    """Profil + ``warnings`` (kombinasi tool yang berisiko) untuk ditampilkan GUI di samping checklist."""
    if profile is None:
        return None
    return {**profile, "warnings": subagents.tool_warnings(profile["tools"]), "availability_warnings": subagents.profile_warnings(profile)}


@router.get("/api/subagents/settings")
async def get_settings() -> dict:
    def load() -> dict:
        _ready()
        return store.get_settings()

    return await asyncio.to_thread(load)


@router.put("/api/subagents/settings")
async def update_settings(body: SettingsUpdate) -> dict:
    changes = body.model_dump(exclude_unset=True)
    changes = {key: value for key, value in changes.items() if value is not None}

    def save() -> dict:
        _ready()
        return store.update_settings(changes)

    try:
        return await asyncio.to_thread(save)
    except store.SubagentConfigError as exc:
        raise _bad(exc) from None


@router.get("/api/subagents/tools")
async def tool_catalog() -> dict:
    """Katalog untuk checklist di GUI: tool yang bisa dipilih (dengan tingkat izin dan penanda 'butuh persetujuan'), dan yang terkunci beserta alasannya."""

    def load() -> dict:
        ceiling = subagents.parent_ceiling()
        return {"tools": [{**item, "available_to_parent": item["name"] in ceiling} for item in subagents.catalog()]}

    return await asyncio.to_thread(load)


@router.get("/api/subagents/profiles")
async def list_profiles() -> dict:
    def load() -> list:
        _ready()
        return store.list_profiles()

    return {"profiles": [_annotated(p) for p in await asyncio.to_thread(load)]}


@router.get("/api/subagents/tool-warnings")
async def tool_warnings(tools: str = Query(default="", description="Daftar tool dipisah koma, mis. isi checklist saat ini")) -> dict:
    """Peringatan langsung saat pengguna mencentang tool di GUI (tanpa menyimpan)."""
    return {"warnings": subagents.tool_warnings([name for name in (n.strip() for n in tools.split(",")) if name])}


@router.post("/api/subagents/profiles", status_code=201)
async def create_profile(body: ProfileCreate) -> dict:
    fields = body.model_dump(exclude={"id"})

    def create() -> dict:
        _ready()
        return store.create_profile(body.id, fields, subagents.selectable_tool_names())

    try:
        return _annotated(await asyncio.to_thread(create))
    except store.ProfileInUseError as exc:
        raise api_error(409, "default_profile_in_use", str(exc)) from None
    except store.SubagentConfigError as exc:
        raise _bad(exc) from None


@router.get("/api/subagents/profiles/{profile_id}")
async def get_profile(profile_id: str) -> dict:
    profile = await asyncio.to_thread(store.get_profile, profile_id)
    if profile is None:
        raise api_error(404, "profile_not_found", "Profile not found.")
    return _annotated(profile)


@router.patch("/api/subagents/profiles/{profile_id}")
async def update_profile(profile_id: str, body: ProfileUpdate) -> dict:
    changes = body.model_dump(exclude_unset=True)
    if "model" in changes and changes["model"] is None:
        changes["model"] = None  # eksplisit: kembali ke model peran

    def save() -> Optional[dict[str, Any]]:
        return store.update_profile(profile_id, changes, subagents.selectable_tool_names())

    if changes.get("enabled") is None:
        changes.pop("enabled", None)  # null = tidak diubah

    try:
        profile = await asyncio.to_thread(save)
    except store.ProfileInUseError as exc:
        raise api_error(409, "default_profile_in_use", str(exc)) from None
    except store.SubagentConfigError as exc:
        raise _bad(exc) from None
    if profile is None:
        raise api_error(404, "profile_not_found", "Profile not found.")
    return _annotated(profile)


@router.delete("/api/subagents/profiles/{profile_id}")
async def delete_profile(profile_id: str) -> dict:
    if not await asyncio.to_thread(store.delete_profile, profile_id):
        raise api_error(404, "profile_not_found", "Profile not found.")
    return {"removed": True}


@router.post("/api/subagents/profiles/{profile_id}/duplicate", status_code=201)
async def duplicate_profile(profile_id: str, body: DuplicateRequest) -> dict:
    try:
        return _annotated(await asyncio.to_thread(store.duplicate_profile, profile_id, body.new_id, body.name))
    except store.SubagentConfigError as exc:
        raise _bad(exc) from None


@router.post("/api/subagents/profiles-reset-defaults")
async def reset_defaults() -> dict:
    """Kembalikan profil bawaan (Peneliti, Peringkas) ke nilai aslinya; profil buatan pengguna tidak disentuh."""
    return {"profiles": [_annotated(p) for p in await asyncio.to_thread(store.reset_defaults)]}

def _proposal_view(proposal: dict[str, Any]) -> dict[str, Any]:
    """Usulan + peringatan yang sama dengan profil biasa (campuran tool berisiko, skill/tool tidak tersedia) supaya pemilik menimbang sebelum membuat."""
    fields = proposal["fields"]
    preview = {"id": proposal["profile_id"], "tools": fields.get("tools", []), "skills": fields.get("skills", [])}
    return {**proposal, "warnings": subagents.tool_warnings(preview["tools"]), "availability_warnings": subagents.profile_warnings(preview)}


def _owner_audit(decision: str, summary: str, detail: dict[str, Any]) -> None:
    """Keputusan pemilik atas usulan tercatat dengan pelaku ``user`` (usulan oleh agent tercatat dengan pelaku ``agent`` di tool)."""
    from store import audit

    try:
        audit.record("propose_subagent_profile", "write", decision, summary=summary[:200], detail=detail, channel="desktop", actor="user")
    except Exception:  # noqa: BLE001 - audit gagal tidak boleh menggagalkan keputusan pemilik
        pass


def _proposal_error(exc: proposals.ProposalError) -> HTTPException:
    status = 404 if exc.code == "not_found" else 409 if exc.code == "already_decided" else 400
    return api_error(status, exc.code, exc.message)


@router.get("/api/subagents/proposals")
async def list_proposals() -> dict:
    """Usulan profil dari model utama yang menunggu keputusan pemilik (``?status=`` tidak ada: hanya yang terbuka)."""
    rows = await asyncio.to_thread(proposals.list_proposals, "pending")
    return {"proposals": [_proposal_view(row) for row in rows], "max_open": proposals.MAX_OPEN}


@router.post("/api/subagents/proposals/{proposal_id}/create", status_code=201)
async def create_from_proposal(proposal_id: str, body: ProposalCreate) -> dict:
    """Pemilik membuat profil dari usulan. Selalu mulai MATI; pemilik menyalakannya sendiri. Tidak ada jalur lain dari usulan ke profil."""
    changes = {key: value for key, value in body.model_dump(exclude_unset=True).items() if value is not None}
    new_id = changes.pop("id", None)

    def create() -> dict[str, Any]:
        _ready()
        return proposals.create(proposal_id, subagents.selectable_tool_names(), changes, new_id)

    try:
        profile = await asyncio.to_thread(create)
    except proposals.ProposalError as exc:
        raise _proposal_error(exc) from None
    _owner_audit("approved", f"created profile {profile['id']} from a suggestion", {"proposal": proposal_id, "enabled": False})
    return _annotated(profile)


@router.post("/api/subagents/proposals/{proposal_id}/dismiss")
async def dismiss_proposal(proposal_id: str) -> dict:
    try:
        row = await asyncio.to_thread(proposals.dismiss, proposal_id)
    except proposals.ProposalError as exc:
        raise _proposal_error(exc) from None
    if row is None:
        raise api_error(404, "not_found", "Suggestion not found.")
    _owner_audit("denied", f"dismissed suggestion for profile {row['profile_id']}", {"proposal": proposal_id})
    return {"dismissed": True, "id": proposal_id}


@router.post("/api/subagents/proposals-reset-dismissed")
async def reset_dismissed_proposals() -> dict:
    """Lupakan penolakan: id yang pernah ditolak boleh diusulkan lagi."""
    return {"cleared": await asyncio.to_thread(proposals.reset_dismissed)}


@router.get("/api/subagents/runs/{run_id}/events")
async def run_events(run_id: str, after: int = Query(default=0, ge=0), limit: int = Query(default=200, ge=1, le=400)) -> dict:
    run = await asyncio.to_thread(store.get_run, run_id)
    if run is None:
        raise api_error(404, "run_not_found", "Subagent run not found.")
    return {"run_id": run_id, "status": run["status"], "events": await asyncio.to_thread(store.list_events, run_id, after, limit)}


@router.post("/api/subagents/runs/{run_id}/stop")
async def stop_run(run_id: str) -> dict:
    """Hentikan satu run subagen; run lain (dan induknya) tidak terpengaruh (14b.B4b)."""
    run = await asyncio.to_thread(store.get_run, run_id)
    if run is None:
        raise api_error(404, "run_not_found", "Subagent run not found.")
    if run["status"] not in ("running", "waiting") or not subagents.request_stop(run_id):
        raise api_error(409, "run_not_running", "This subagent is not running.")
    return {"stopping": True}


@router.get("/api/subagents/runs")
async def list_runs(parent_task_id: Optional[str] = Query(default=None), limit: int = Query(default=100, ge=1, le=500)) -> dict:
    return {"runs": await asyncio.to_thread(store.list_runs, parent_task_id, limit)}
