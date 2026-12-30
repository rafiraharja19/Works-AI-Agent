"""Giliran chat yang dijawab mesin CLI (37.2): percakapan dengan ``engine_id`` tidak pernah jatuh ke loop Works.

shortcut: edit/regenerate pohon mengirim ulang ke sesi CLI yang sama, riwayat Works tidak diserahterimakan ke mesin, dan side chat
(juga incognito) tetap loop Works; benahi bersama serah terima riwayat.
"""

from __future__ import annotations

import asyncio
import dataclasses
from contextlib import aclosing
from typing import Any, AsyncIterator, Optional

from fastapi import HTTPException

import provider_router
import run_context
import work_mode
from cli_engine import live_cards, permissions as engine_permissions
from cli_engine.base import EngineError, SessionSpec
from cli_engine.events import to_frames
from cli_engine.session_manager import sessions
from store import chat_data, db, usage_calls

TOKEN_KEYS = ("input_tokens", "output_tokens", "cached_tokens", "cache_write_tokens")
USAGE_ENGINES = {"claude-code": "claude_code", "codex": "codex"}  # nilai yang diterima CHECK usage_calls.engine
GENERIC_MESSAGE = "The engine could not finish this reply. Send the message again."
MESSAGES = {
    "engine_owner_only": "This conversation uses a command-line engine, which only answers messages from you.",
    "engine_others_conversation": "This conversation was started by an email or webhook, so a command-line engine does not run here. Start a new chat to use it.",
    "engine_attachments_unsupported": "Attachments are not supported with this engine yet. Send the message without files.",
    "not_signed_in": "Claude Code is not signed in. Run `claude auth login` in a terminal, then send the message again.",
    "quota_exhausted": "The engine's usage limit is reached. Try again after it resets.",
    "engine_disabled": "This engine is turned off. Turn it on, or switch this conversation back to Works.",
    "not_installed": "The engine is not installed on this computer.",
    "version_too_old": "The installed engine is too old. Update it, then send the message again.",
    "busy": "The engine is still answering the previous message in this conversation.",
    "provider_error": "The engine's provider returned an error. Try again in a moment.",
}


def _error(code: str, status_code: int = 503) -> HTTPException:
    return HTTPException(status_code=status_code, detail={"code": code, "message": MESSAGES.get(code, GENERIC_MESSAGE)})


def check_turn(has_files: bool) -> None:
    """Tolak sebelum apa pun disimpan: giliran pemicu orang lain (webhook, email, jadwal) dan lampiran."""
    if run_context.current_origin() != run_context.ORIGIN_OWNER:
        raise _error("engine_owner_only", 403)
    if work_mode.opened_by_others(run_context.current()):  # giliran pemilik pun membaca teks orang lain, sedangkan mesin punya alat sendiri
        raise _error("engine_others_conversation", 403)
    if has_files:
        raise _error("engine_attachments_unsupported", 400)


def route_for(route: Any, engine_id: str, model: Optional[str]) -> Any:
    return dataclasses.replace(route, task_kind="TEXT", model=model or engine_id, fallback_model=None)


def _work_folder(conversation_id: str) -> str:
    folder = chat_data.get_work_folder(conversation_id)
    if not folder:
        path = db.data_dir() / "engine-workspace"
        path.mkdir(parents=True, exist_ok=True)
        folder = str(path)
    return folder


async def stream(engine_id: str, model: Optional[str], conversation_id: str, message: str, finalizer: Any,
                 usage: dict[str, Any]) -> AsyncIterator[dict[str, Any]]:
    """Frame SSE satu giliran mesin. Teks masuk ``finalizer``; token dicatat ke ``usage``; galat menjadi ``HTTPException``."""
    folder = await asyncio.to_thread(_work_folder, conversation_id)
    mode = await asyncio.to_thread(work_mode.get, conversation_id)  # bukan run_context.work_mode mentah: giliran Bot memakai yang tersempit
    spec = SessionSpec(mode=mode, read_only=False, cwd=folder, model=model)  # giliran bukan pemilik sudah ditolak check_turn
    failure: Optional[str] = None
    ran = False
    try:
        handler = engine_permissions.make_handler(folder, live_cards.ask)
        async with aclosing(sessions.run_turn(conversation_id, engine_id, spec, message, handler)) as events:
            async for event in events:
                ran = True
                if event.type == "usage":
                    for key in TOKEN_KEYS:
                        value = event.data.get(key)
                        if isinstance(value, int):
                            usage[key] = usage.get(key, 0) + value
                elif event.type == "error":
                    failure = failure or event.data["code"]
                elif event.type == "turn_done" and event.data.get("reason") == "error":
                    failure = failure or "provider_error"
                for frame in to_frames(event, finalizer.activity):
                    if frame["type"] == "token":
                        for item in finalizer.iter_accept_text(frame["text"]):
                            yield item
                    elif frame["type"] != "response_error":  # galat dikirim sekali, lewat HTTPException di bawah
                        yield frame
    except EngineError as exc:
        failure = exc.code
    finally:
        label = USAGE_ENGINES.get(engine_id)
        if ran and label:  # token tetap terpakai walau giliran gagal atau dihentikan
            usage_calls.record(
                day=provider_router.today(), provider_id=engine_id, model_id=model, input_tokens=usage.get("input_tokens"),
                output_tokens=usage.get("output_tokens"), cached=usage.get("cached_tokens", 0),
                written=usage.get("cache_write_tokens", 0), cost_usd=None, engine=label,
            )
    for item in finalizer.iter_end_text():
        yield item
    if failure:
        raise _error(failure)
