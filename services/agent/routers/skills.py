"""Skill (Fase 7): daftar, pasang dari folder/zip/git (selalu lewat antrean), setujui/tolak usulan, rollback, nonaktifkan, hapus.

Semua rute memerlukan token sesi desktop. Agent tidak dapat menyetujui usulan (termasuk usulannya sendiri) atau memasang dari sumber luar:
itu hanya bisa dilakukan pengguna lewat API/UI.
"""

import asyncio
from typing import Literal, Optional

from fastapi import APIRouter, HTTPException
from api_errors import api_error
from pydantic import BaseModel, ConfigDict, Field

import secret_store
import skill_requirements
import skill_secrets
import skills_store
from store import audit

router = APIRouter()


class InstallRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source: Literal["folder", "zip", "git"]
    location: str = Field(min_length=1, max_length=2048)
    subdir: Optional[str] = Field(default=None, max_length=256)


class EnabledRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: bool


class FeedbackRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    success: bool


def _bad_request(exc: Exception) -> HTTPException:
    return HTTPException(status_code=400, detail=str(exc))


def _with_requirements(rows: list[dict]) -> list[dict]:
    return [{**row, "requirements_status": skills_store.requirements_status(row)} for row in rows]


@router.get("/api/skills")
async def list_skills(include_deleted: bool = False) -> dict:
    """Skill terpasang beserta prasyaratnya (``requirements``) dan apakah terpenuhi di komputer ini (``requirements_status``, 19.3)."""
    return {"skills": await asyncio.to_thread(lambda: _with_requirements(skills_store.list_skills(include_deleted)))}


@router.post("/api/skills/recheck")
async def recheck_skill_requirements() -> dict:
    """Tombol Recheck (19.3): kosongkan cache prasyarat lalu periksa ulang semua skill (setelah memasang program atau mengisi variabel)."""
    skill_requirements.recheck()
    rows = await asyncio.to_thread(skills_store.list_skills)
    return {"skills": [{"name": row["name"], **skills_store.requirements_status(row)} for row in rows]}


@router.get("/api/skill-proposals")
async def list_skill_proposals() -> dict:
    return {"proposals": await asyncio.to_thread(skills_store.list_proposals)}


@router.get("/api/skill-proposals/{name}")
async def get_skill_proposal(name: str) -> dict:
    """Usulan + isi yang akan dipasang (SKILL.md terpotong 20.000 karakter, daftar berkas) untuk ditinjau sebelum menyetujui."""
    view = await asyncio.to_thread(skills_store.staged_view, name)
    if view is None:
        raise api_error(404, "skill_proposal_not_found", "There is no proposal for that skill.")
    return view


@router.get("/api/skills/{name}")
async def get_skill(name: str) -> dict:
    row = await asyncio.to_thread(skills_store.get, name)
    if row is None:
        raise api_error(404, "skill_not_found", "Skill not found.")
    try:
        content = await asyncio.to_thread(skills_store.load, name, None, False) if row["enabled"] and not row["tampered"] else None
    except skills_store.SkillError:
        content = None
    versions = await asyncio.to_thread(skills_store.versions, name)
    return {**row, "content": content, "versions": versions, "requirements_status": skills_store.requirements_status(row)}


class SkillEnvValue(BaseModel):
    model_config = ConfigDict(extra="forbid")

    value: str = Field(min_length=1, max_length=secret_store.MAX_VALUE_CHARS)


def _skill_or_404(name: str) -> dict:
    row = skills_store.get(name)
    if row is None or row.get("deleted_at"):
        raise api_error(404, "skill_not_found", "Skill not found.")
    return row


@router.get("/api/skills/{name}/env")
async def get_skill_env(name: str) -> dict:
    """Variabel yang dideklarasikan skill dan apakah sudah diisi (19.4). Nilainya tidak pernah dikembalikan. Hanya desktop (tidak ada di akses jarak jauh)."""
    row = await asyncio.to_thread(_skill_or_404, name)
    return {"env": await asyncio.to_thread(skill_secrets.status, row)}


@router.put("/api/skills/{name}/env/{variable}")
async def put_skill_env(name: str, variable: str, body: SkillEnvValue) -> dict:
    """Simpan nilai satu variabel milik skill di brankas (hanya nama yang dideklarasikan; kunci Works ditolak). Disuntik hanya ke sandbox skill yang disetujui dari katalog."""
    row = await asyncio.to_thread(_skill_or_404, name)
    try:
        env = await asyncio.to_thread(skill_secrets.set_value, row, variable, body.value)
    except skill_secrets.SkillSecretError as exc:
        raise _bad_request(exc) from None
    await asyncio.to_thread(audit.record, f"skill:{name}", "admin", "approved", summary=f"isi env {variable} skill", detail={"variable": variable}, actor="user")  # tanpa nilai
    return {"env": env}


@router.delete("/api/skills/{name}/env/{variable}")
async def delete_skill_env(name: str, variable: str) -> dict:
    row = await asyncio.to_thread(_skill_or_404, name)
    try:
        removed = await asyncio.to_thread(skill_secrets.clear_value, row, variable)
    except skill_secrets.SkillSecretError as exc:
        raise _bad_request(exc) from None
    if not removed:
        raise api_error(404, "skill_env_not_found", "That skill has no stored value for this variable.")
    await asyncio.to_thread(audit.record, f"skill:{name}", "admin", "denied", summary=f"cabut env {variable} skill", detail={"variable": variable}, actor="user")
    return {"env": await asyncio.to_thread(skill_secrets.status, row)}


@router.post("/api/skills/install", status_code=202)
async def install_skill(body: InstallRequest) -> dict:
    """Masukkan ke antrean persetujuan (tidak pernah langsung aktif). Respons memuat laporan validasi dan, untuk pembaruan, diff."""
    try:
        result = await asyncio.to_thread(skills_store.install, body.source, body.location, subdir=body.subdir)
    except skills_store.SkillError as exc:
        raise _bad_request(exc) from None
    if not result["ok"]:
        raise HTTPException(status_code=422, detail={"errors": result["report"].get("errors", [])})
    return result


# Setujui/tolak usulan ada di routers/supervisor.py: usulan buatan agent harus lolos pipeline supervisor sebelum bisa disetujui.


@router.post("/api/skills/{name}/restore")
async def restore_skill(name: str) -> dict:
    """Pulihkan skill yang dihapus lunak (oleh agent atau pengguna)."""
    if not await asyncio.to_thread(skills_store.restore, name):
        raise api_error(404, "deleted_skill_not_found", "There is no deleted skill with that name.")
    return {"restored": True}


@router.post("/api/skills/{name}/rollback")
async def rollback_skill(name: str) -> dict:
    try:
        return await asyncio.to_thread(skills_store.rollback, name)
    except skills_store.SkillError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from None


@router.post("/api/skills/{name}/enabled")
async def set_skill_enabled(name: str, body: EnabledRequest) -> dict:
    if not await asyncio.to_thread(skills_store.set_enabled, name, body.enabled):
        raise api_error(404, "skill_not_found", "Skill not found.")
    return {"name": name, "enabled": body.enabled}


@router.post("/api/skills/{name}/feedback")
async def skill_feedback(name: str, body: FeedbackRequest) -> dict:
    if not await asyncio.to_thread(skills_store.record_outcome, name, body.success):
        raise api_error(404, "skill_not_found", "Skill not found.")
    return {"recorded": True}


@router.delete("/api/skills/{name}")
async def delete_skill(name: str) -> dict:
    if not await asyncio.to_thread(skills_store.remove, name):
        raise api_error(404, "skill_not_found", "Skill not found.")
    return {"removed": True}
