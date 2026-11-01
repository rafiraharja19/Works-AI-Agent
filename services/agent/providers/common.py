"""Bagian bersama adapter HTTP (OpenAI-compatible, Anthropic): klien httpx, SSE, pemetaan galat, bentuk telemetri, skema terstruktur."""

from __future__ import annotations

import json
import threading
from types import SimpleNamespace
from typing import Any, Iterator, Optional

import httpx

from providers.errors import ProviderError
from providers.messages import Message

DEFAULT_TIMEOUT_SECONDS = 120.0

# finish_reason provider -> nama gaya Gemini yang dipahami ``ResponseTelemetry``.
_FINISH_MAP = {
    "stop": "STOP", "tool_calls": "STOP", "end_turn": "STOP", "tool_use": "STOP", "stop_sequence": "STOP", "pause_turn": "STOP",
    "length": "MAX_TOKENS", "max_tokens": "MAX_TOKENS",
    "content_filter": "SAFETY", "refusal": "SAFETY",
}


# Penanda akhir awalan prompt yang stabil antar-giliran (15.3-a/b). Disisipkan build_prompt; adapter yang mendukung caching memecah di sini,
# adapter lain menghapusnya sehingga model tidak pernah melihatnya.
CACHE_BOUNDARY = "<<WORKS_CACHE_BOUNDARY>>"


def split_cache_boundary(system: Optional[str]) -> tuple[Optional[str], str]:
    """(awalan stabil, sisa). Awalan None bila tidak ada penanda atau awalannya kosong."""
    if not system:
        return None, ""
    if CACHE_BOUNDARY not in system:
        return None, system
    stable, rest = system.split(CACHE_BOUNDARY, 1)
    return (stable if stable.strip() else None), rest


def strip_cache_boundary(system: Optional[str]) -> Optional[str]:
    return system.replace(CACHE_BOUNDARY, "") if system else system


def prompt_cache_enabled() -> bool:
    """``AI_PROMPT_CACHE=off`` mematikan penanda cache (rollback)."""
    import os

    return os.getenv("AI_PROMPT_CACHE", "on").strip().lower() not in {"0", "off", "false", "no"}


def telemetry_chunk(
    model: Optional[str] = None,
    input_tokens: Optional[int] = None,
    output_tokens: Optional[int] = None,
    finish_reason: Optional[str] = None,
    cached_tokens: Optional[int] = None,
    cache_write_tokens: Optional[int] = None,
) -> SimpleNamespace:
    """Objek berbentuk potongan Gemini (``usage_metadata``, ``candidates``) agar telemetri tidak perlu tahu provider."""
    usage = None
    if input_tokens is not None or output_tokens is not None:
        total = (input_tokens or 0) + (output_tokens or 0)
        usage = SimpleNamespace(
            prompt_token_count=input_tokens, candidates_token_count=output_tokens, total_token_count=total,
            cached_content_token_count=cached_tokens, cache_write_token_count=cache_write_tokens,
        )
    candidates = []
    if finish_reason:
        candidates = [SimpleNamespace(finish_reason=_FINISH_MAP.get(finish_reason, finish_reason.upper()))]
    return SimpleNamespace(model_version=model, usage_metadata=usage, candidates=candidates)


def raise_for_status(response: httpx.Response) -> None:
    if response.status_code < 400:
        return
    response.read()
    try:
        detail = response.json()
        detail = (detail.get("error") or detail) if isinstance(detail, dict) else detail
        message = detail.get("message") if isinstance(detail, dict) else str(detail)
    except ValueError:
        message = response.text
    retry_after: Optional[float] = None
    try:
        retry_after = float(response.headers.get("retry-after", ""))
    except ValueError:
        pass  # bentuk tanggal HTTP diabaikan; pemanggil memakai cooldown bawaan
    raise ProviderError(f"HTTP {response.status_code}: {str(message)[:300]}", status=response.status_code, retry_after=retry_after)


def map_transport_error(exc: Exception) -> ProviderError:
    if isinstance(exc, httpx.TimeoutException):
        return ProviderError(f"timeout: {type(exc).__name__}", kind="transient")
    return ProviderError(f"connection: {type(exc).__name__}", kind="transient")


def iter_sse(response: httpx.Response) -> Iterator[tuple[Optional[str], str]]:
    """Hasilkan (event, data) dari respons ``text/event-stream``."""
    event: Optional[str] = None
    data: list[str] = []
    for line in response.iter_lines():
        if line == "":
            if data:
                yield event, "\n".join(data)
            event, data = None, []
        elif line.startswith("event:"):
            event = line[6:].strip()
        elif line.startswith("data:"):
            data.append(line[5:].lstrip())
    if data:
        yield event, "\n".join(data)


def schema_dict(schema: Any) -> dict[str, Any]:
    """Kelas Pydantic atau dict -> JSON Schema."""
    if hasattr(schema, "model_json_schema"):
        return schema.model_json_schema()
    return dict(schema)


def parse_structured(schema: Any, text: str) -> Any:
    """Teks JSON -> dict, atau instans Pydantic bila ``schema`` kelas Pydantic."""
    data = json.loads(text)
    if hasattr(schema, "model_validate"):
        return schema.model_validate(data)
    return data


_shared_clients: dict[float, httpx.Client] = {}
_shared_lock = threading.Lock()


def build_client(client: Optional[httpx.Client], timeout: float) -> httpx.Client:
    """Klien yang disuntikkan, atau SATU klien bersama per nilai timeout (koneksi dipakai ulang, tidak bocor satu per panggilan; 21.7-3b, AB-04-05)."""
    if client is not None:
        return client
    with _shared_lock:
        shared = _shared_clients.get(timeout)
        if shared is None or shared.is_closed:
            shared = _shared_clients[timeout] = httpx.Client(timeout=timeout)
        return shared


def call_id_for(counter: list[int]) -> str:
    counter[0] += 1
    return f"call_{counter[0]}"


def pair_tool_ids(messages: list[Message]) -> list[Message]:
    """Salinan pesan dengan ``id`` terisi di tiap tool_call/tool_result (FIFO per nama) agar format ber-ID bisa dibentuk."""
    counter = [0]
    pending: dict[str, list[str]] = {}
    answered: set[str] = set()
    out: list[Message] = []
    for msg in messages:
        parts = []
        for part in msg.get("parts", []):
            part = dict(part)
            if part.get("type") == "tool_call":
                part["id"] = part.get("id") or call_id_for(counter)
                pending.setdefault(part["name"], []).append(part["id"])
            elif part.get("type") == "tool_result":
                queue = pending.get(part["name"])
                part["id"] = part.get("id") or (queue.pop(0) if queue else call_id_for(counter))
                answered.add(part["id"])
            parts.append(part)
        out.append({"role": msg.get("role"), "parts": parts})
    return _close_orphan_calls(out, answered)


def _close_orphan_calls(messages: list[Message], answered: set[str]) -> list[Message]:
    """AB-04-02: tool_call tanpa tool_result (giliran terputus) membuat API OpenAI/Anthropic menolak seluruh permintaan.
    Tambalkan hasil sintetis tepat setelah pesan pemanggilnya (digabung ke pesan hasil berikutnya bila ada)."""
    out: list[Message] = []
    index = 0
    while index < len(messages):
        msg = messages[index]
        out.append(msg)
        orphans = [p for p in msg.get("parts", []) if p.get("type") == "tool_call" and p.get("id") not in answered]
        index += 1
        if not orphans:
            continue
        patches = [{"type": "tool_result", "name": p["name"], "response": {"error": "no result was recorded for this call"}, "id": p["id"]} for p in orphans]
        following = messages[index] if index < len(messages) else None
        if following is not None and any(p.get("type") == "tool_result" for p in following.get("parts", [])):
            out.append({"role": following.get("role"), "parts": [*patches, *following["parts"]]})
            index += 1
        else:
            out.append({"role": "user", "parts": patches})
    return out
