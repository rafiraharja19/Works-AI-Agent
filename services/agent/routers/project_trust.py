"""Percaya per folder untuk mesin CLI (37.3): ``GET|PUT|DELETE /api/conversations/{id}/project-trust``.

Hanya pemilik di aplikasi desktop (token akses lokal). Tidak ada di ``remote_access.ALLOWED``; permintaan yang ditandai gerbang kanal ditolak.
Folder selalu diambil dari percakapan di server, tidak pernah dari klien."""

import asyncio
from typing import Any, Optional

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict

from cli_engine import project_hooks, session_manager
from store import app_settings, audit, chat_data

router = APIRouter()
URL = "/api/conversations/{conversation_id}/project-trust"


class TrustBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    sha256: str


def _refuse(status: int, code: str, message: str) -> HTTPException:
    return HTTPException(status_code=status, detail={"code": code, "message": message})


def _folder(conversation_id: str, request: Request) -> Optional[str]:
    if request.scope.get("works_channel") is not None:  # desktop tidak pernah diberi tanda kanal
        raise _refuse(403, "desktop_only", "Folder trust can only be changed in the desktop app.")
    if chat_data.get_conversation(conversation_id) is None:
        raise _refuse(404, "conversation_not_found", "Conversation not found.")
    return chat_data.get_work_folder(conversation_id)


def _state(folder: Optional[str]) -> dict:
    state: dict[str, Any] = {"folder": folder, "status": "untrusted", "trustable": False, "sha256": None, "findings": [], "items": [], "env": [], "files": [], "instructions": []}
    if not folder:
        return state
    findings, sha256, files = project_hooks.inspect(folder)
    state["files"], state["items"], state["env"], _ = project_hooks.view(files)
    stored = app_settings.trusted_folders().get(audit.normalize(folder))
    if stored is not None:
        state["status"] = "trusted" if project_hooks.is_trusted(folder, findings, sha256) else "changed"
    state.update(findings=findings, sha256=sha256, trustable=project_hooks.trustable(findings))
    labels = [item.removeprefix(project_hooks.INSTRUCTION) for item in findings if item.startswith(project_hooks.INSTRUCTION)]
    state["instructions"] = project_hooks.shown_instructions(folder, labels)
    return state


@router.get(URL)
async def get_project_trust(conversation_id: str, request: Request) -> dict:
    return await asyncio.to_thread(lambda: _state(_folder(conversation_id, request)))


@router.put(URL)
async def put_project_trust(conversation_id: str, body: TrustBody, request: Request) -> dict:
    def work() -> dict:
        folder = _folder(conversation_id, request)
        state = _state(folder)
        if state["sha256"] is not None and body.sha256 != state["sha256"]:
            raise _refuse(409, "settings_changed", "The settings files changed. Review them again.")
        if not state["trustable"]:
            raise _refuse(409, "cannot_trust", "There is nothing here that can be trusted.")
        audit.record("project_trust", "admin", "approved", summary=f"trust folder: {folder}"[:200],  # audit gagal = tidak dipercaya
                     detail={"path": folder, "sha256": body.sha256}, conversation_id=conversation_id, actor="user")
        app_settings.trust_folder(folder, body.sha256)
        return {**state, "status": "trusted"}

    return await asyncio.to_thread(work)


@router.delete(URL)
async def delete_project_trust(conversation_id: str, request: Request) -> dict:
    def work() -> dict:
        folder = _folder(conversation_id, request)
        if folder and app_settings.untrust_folder(folder):
            audit.record_quietly("project_trust", "admin", "denied", summary=f"revoke folder trust: {folder}"[:200],
                                 detail={"path": folder}, conversation_id=conversation_id, actor="user")
        return _state(folder)

    state = await asyncio.to_thread(work)
    if state["folder"]:
        await session_manager.sessions.close_folder(state["folder"])  # di event loop: sesi terikat padanya
    return state
