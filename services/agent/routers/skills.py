"""Skill (Fase 7): daftar, pasang dari folder/zip/git (selalu lewat antrean), setujui/tolak usulan, rollback, nonaktifkan, hapus.

Semua rute memerlukan token sesi desktop. Agent tidak dapat menyetujui usulan (termasuk usulannya sendiri) atau memasang dari sumber luar:
itu hanya bisa dilakukan pengguna lewat API/UI.
"""

import asyncio
from typing import Literal, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

import skills_store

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


@router.get("/api/skills")
async def list_skills() -> dict:
    return {"skills": await asyncio.to_thread(skills_store.list_skills)}


@router.get("/api/skill-proposals")
async def list_skill_proposals() -> dict:
    return {"proposals": await asyncio.to_thread(skills_store.list_proposals)}


@router.get("/api/skill-proposals/{name}")
async def get_skill_proposal(name: str) -> dict:
    """Usulan + isi yang akan dipasang (SKILL.md terpotong 20.000 karakter, daftar berkas) untuk ditinjau sebelum menyetujui."""
    view = await asyncio.to_thread(skills_store.staged_view, name)
    if view is None:
        raise HTTPException(status_code=404, detail="Tidak ada usulan untuk skill itu.")
    return view


@router.get("/api/skills/{name}")
async def get_skill(name: str) -> dict:
    row = await asyncio.to_thread(skills_store.get, name)
    if row is None:
        raise HTTPException(status_code=404, detail="Skill tidak ditemukan.")
    try:
        content = await asyncio.to_thread(skills_store.load, name, None, False) if row["enabled"] and not row["tampered"] else None
    except skills_store.SkillError:
        content = None
    versions = await asyncio.to_thread(skills_store.versions, name)
    return {**row, "content": content, "versions": versions}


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


@router.post("/api/skill-proposals/{name}/approve")
async def approve_skill(name: str) -> dict:
    try:
        return await asyncio.to_thread(skills_store.approve, name)
    except skills_store.SkillError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from None


@router.post("/api/skill-proposals/{name}/reject")
async def reject_skill(name: str) -> dict:
    if not await asyncio.to_thread(skills_store.reject, name):
        raise HTTPException(status_code=404, detail="Tidak ada usulan untuk skill itu.")
    return {"rejected": True}


@router.post("/api/skills/{name}/rollback")
async def rollback_skill(name: str) -> dict:
    try:
        return await asyncio.to_thread(skills_store.rollback, name)
    except skills_store.SkillError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from None


@router.post("/api/skills/{name}/enabled")
async def set_skill_enabled(name: str, body: EnabledRequest) -> dict:
    if not await asyncio.to_thread(skills_store.set_enabled, name, body.enabled):
        raise HTTPException(status_code=404, detail="Skill tidak ditemukan.")
    return {"name": name, "enabled": body.enabled}


@router.post("/api/skills/{name}/feedback")
async def skill_feedback(name: str, body: FeedbackRequest) -> dict:
    if not await asyncio.to_thread(skills_store.record_outcome, name, body.success):
        raise HTTPException(status_code=404, detail="Skill tidak ditemukan.")
    return {"recorded": True}


@router.delete("/api/skills/{name}")
async def delete_skill(name: str) -> dict:
    if not await asyncio.to_thread(skills_store.remove, name):
        raise HTTPException(status_code=404, detail="Skill tidak ditemukan.")
    return {"removed": True}
