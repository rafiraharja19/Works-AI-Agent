"""Percaya per folder untuk mesin CLI (37.3): ``GET|PUT|DELETE /api/conversations/{id}/project-trust``.

Hanya pemilik di aplikasi desktop (token akses lokal). Tidak ada di ``remote_access.ALLOWED``; permintaan yang ditandai gerbang kanal ditolak.
Folder selalu diambil dari percakapan di server, tidak pernah dari klien."""

import asyncio
import json
from typing import Any, Optional

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict

from cli_engine import project_hooks
from store import app_settings, audit, chat_data

router = APIRouter()
URL = "/api/conversations/{conversation_id}/project-trust"
MAX_SHOWN_CHARS = 20_000  # per berkas; lebih dari ini dipotong dan ditandai ``truncated``
MASK = "***"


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


def _text(value: Any) -> str:
    return value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)


def _items(label: str, data: dict) -> list[dict]:
    """Satu baris per hal yang bisa jalan: kapan (event hook) dan perintahnya. Bentuk yang tidak dikenal ditampilkan utuh, tidak dibuang."""
    found: list[dict] = []
    for key, value in data.items():
        if key in ("$schema", "permissions") or (key == "hooks" and value == {}):
            continue
        if key != "hooks" or not isinstance(value, dict):
            command = _text(value) if key == "apiKeyHelper" else None
            found.append({"file": label, "kind": "setting", "name": key, "matcher": None, "command": command})
            continue
        for event, groups in value.items():
            for group in groups if isinstance(groups, list) else [groups]:
                hooks = group.get("hooks") if isinstance(group, dict) else None
                matcher = _text(group["matcher"]) if isinstance(group, dict) and group.get("matcher") else None
                for hook in hooks if isinstance(hooks, list) and hooks else [group]:
                    if isinstance(hook, dict):  # ``args`` dan lainnya ikut bila ada: yang tampil = yang jalan
                        main = next((hook[name] for name in ("command", "url", "prompt") if name in hook), None)
                        command = _text(main) if main is not None and set(hook) <= {"type", "command", "url", "prompt", "timeout"} else _text(hook)
                    else:
                        command = _text(hook)
                    found.append({"file": label, "kind": "hook", "name": event, "matcher": matcher, "command": command})
    return found


def _mask_env(value: Any, names: set[str]) -> Any:
    """Salinan tanpa nilai variabel lingkungan (kunci ``env`` di kedalaman mana pun); nama variabelnya dikumpulkan."""
    if isinstance(value, list):
        return [_mask_env(item, names) for item in value]
    if not isinstance(value, dict):
        return value
    masked = {}
    for key, item in value.items():
        if key != "env":
            masked[key] = _mask_env(item, names)
        elif isinstance(item, dict):
            names.update(item)
            masked[key] = dict.fromkeys(item, MASK)
        else:
            masked[key] = MASK
    return masked


def _state(folder: Optional[str]) -> dict:
    state: dict[str, Any] = {"folder": folder, "status": "untrusted", "trustable": False, "sha256": None, "findings": [], "items": [], "env": [], "files": []}
    if not folder:
        return state
    findings, sha256, files = project_hooks.inspect(folder)
    names: set[str] = set()
    for label, raw in files:
        try:
            data = json.loads(raw.decode("utf-8-sig"))
            if len(raw) > project_hooks.MAX_BYTES or not isinstance(data, dict):
                raise ValueError
            masked = _mask_env(data, names)
            # Ditulis ulang dari nilai yang berlaku (kunci ganda: yang terakhir), supaya nilai ``env`` yang tertimpa tidak ikut terkirim.
            text = json.dumps(masked, indent=2, ensure_ascii=False)
        except (ValueError, RecursionError):  # tidak bisa diurai = tidak bisa disamarkan: isinya tidak dikirim
            state["files"].append({"name": label, "content": None, "truncated": False, "readable": False})
            continue
        state["items"] += _items(label, masked)
        state["files"].append({"name": label, "content": text[:MAX_SHOWN_CHARS], "truncated": len(text) > MAX_SHOWN_CHARS, "readable": True})
    stored = app_settings.trusted_folders().get(audit.normalize(folder))
    if stored is not None:
        state["status"] = "trusted" if project_hooks.is_trusted(folder, findings, sha256) else "changed"
    state.update(findings=findings, sha256=sha256, env=sorted(names), trustable=project_hooks.trustable(findings))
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

    return await asyncio.to_thread(work)
