"""Pesan netral: dict yang bisa diserialisasi JSON (dipakai juga untuk state pause/resume).

Pesan = ``{"role": "user" | "assistant", "parts": [part, ...]}``. Part:

* ``{"type": "text", "text": str}``
* ``{"type": "file", "uri": str, "mime_type": str | None}``       (rujukan file yang sudah diunggah ke provider)
* ``{"type": "inline", "mime_type": str, "data": str(base64)}``
* ``{"type": "tool_call", "name": str, "args": dict, "id": str | None}``
* ``{"type": "tool_result", "name": str, "response": dict, "id": str | None}``

Part dari model boleh membawa ``provider_data``: representasi asli provider (mis. ``thought_signature`` Gemini) yang
HARUS dikirim balik apa adanya ke provider yang sama pada giliran berikutnya; adapter lain mengabaikannya.
"""

from __future__ import annotations

from typing import Any, Optional

Part = dict[str, Any]
Message = dict[str, Any]

_ROLE_ALIASES = {"model": "assistant", "assistant": "assistant", "user": "user"}


def normalize_role(role: Optional[str]) -> str:
    return _ROLE_ALIASES.get((role or "user").lower(), "user")


def text_part(text: str, provider_data: Any = None) -> Part:
    part: Part = {"type": "text", "text": text}
    if provider_data is not None:
        part["provider_data"] = provider_data
    return part


def file_part(uri: str, mime_type: Optional[str] = None) -> Part:
    return {"type": "file", "uri": uri, "mime_type": mime_type}


def unavailable_file_text(part: Part) -> str:
    """AB-04-01: rujukan file Gemini Files tidak bisa dibaca provider lain. Adapter non-Gemini mengganti part itu dengan catatan ini
    (jangan melempar: satu lampiran PDF/teks tidak boleh menggagalkan seluruh giliran)."""
    kind = str(part.get("mime_type") or "file")
    return f"[An attached {kind} was uploaded for another provider and is not readable by this model. Tell the user, and ask them to paste the relevant text or switch model.]"


def inline_part(mime_type: str, data_b64: str) -> Part:
    return {"type": "inline", "mime_type": mime_type, "data": data_b64}


def tool_call_part(name: str, args: Optional[dict] = None, call_id: Optional[str] = None, provider_data: Any = None) -> Part:
    part: Part = {"type": "tool_call", "name": name, "args": dict(args or {}), "id": call_id}
    if provider_data is not None:
        part["provider_data"] = provider_data
    return part


def tool_result_part(name: str, response: dict, call_id: Optional[str] = None) -> Part:
    return {"type": "tool_result", "name": name, "response": response, "id": call_id}


def message(role: str, parts: list[Part]) -> Message:
    return {"role": normalize_role(role), "parts": parts}


def from_turns(turns: list[dict], file_refs: Optional[list] = None) -> list[Message]:
    """Giliran polos ``{"role", "text"}`` dari prompt_builder -> pesan netral; ``file_refs`` ditempel di awal giliran terakhir."""
    messages = [message(turn.get("role", "user"), [text_part(turn.get("text", ""))]) for turn in turns]
    if file_refs and messages:
        files = [file_part(ref.uri, getattr(ref, "mime_type", None)) for ref in file_refs]
        messages[-1]["parts"][0:0] = files
    return messages


def tool_calls(parts: list[Part]) -> list[Part]:
    return [part for part in parts if part.get("type") == "tool_call"]
