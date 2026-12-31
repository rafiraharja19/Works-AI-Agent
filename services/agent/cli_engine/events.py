"""Skema event bersama semua mesin dan pemetaannya ke frame chat Works yang sudah ada.

``permission_request`` hanya mengubah status baris aktivitas; kartu izinnya dibuat penangan izin (37.3).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

import run_context
from tool_activity import ActivityTracker

EVENT_TYPES = ("text_delta", "message_done", "tool_started", "tool_output", "tool_finished", "permission_request", "usage", "turn_done", "error")
TURN_REASONS = ("completed", "interrupted", "max_turns", "error")
TOOL_KINDS = ("shell", "read", "edit", "search", "mcp", "other")
UNTRUSTED_SOURCE = run_context.ENGINE_TAINT


@dataclass(frozen=True)
class EngineEvent:
    type: str
    data: dict[str, Any] = field(default_factory=dict)

    def __post_init__(self) -> None:
        if self.type not in EVENT_TYPES or not isinstance(self.data, dict):
            raise ValueError("unknown engine event")


def to_frames(event: EngineEvent, tracker: ActivityTracker) -> list[dict[str, Any]]:
    """Frame SSE untuk satu event. Konten mesin menandai giliran tercemar, sama seperti keluaran tool web."""
    data, kind = event.data, event.type
    text = str(data.get("text") or "")
    call_id = str(data.get("call_id") or "")
    if kind in ("text_delta", "message_done", "tool_output", "tool_finished"):
        run_context.mark_tainted(UNTRUSTED_SOURCE)
    frame = None
    if kind == "text_delta" and text:
        frame = {"type": "token", "text": text}
    elif kind == "tool_started":
        args = data.get("input")
        tool_kind = data.get("kind")
        frame = tracker.call(str(data.get("name") or "tool"), args if isinstance(args, dict) else {}, call_id,
                             kind=tool_kind if tool_kind in TOOL_KINDS else "other")
    elif kind == "tool_output":
        frame = tracker.output(call_id, str(data.get("stream") or "stdout"), text)
    elif kind == "tool_finished":
        response: dict[str, Any] = {"output": str(data.get("output") or "")}
        if data.get("error"):
            response["error"] = str(data["error"])
        if isinstance(data.get("exit_code"), int):
            response["exit_code"] = data["exit_code"]
        frame = tracker.result(call_id, response)
    elif kind == "permission_request":
        frame = tracker.waiting(call_id)
    elif kind == "error":
        frame = {"type": "response_error", "code": str(data.get("code") or "engine_error")}
    return [frame] if frame else []
