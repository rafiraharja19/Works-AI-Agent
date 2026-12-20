"""Adapter Anthropic Messages API (Claude)."""

from __future__ import annotations

import json
from typing import Any, Callable, Iterator, Optional

import httpx

from providers.base import (
    TOOL_MODE_ANY,
    TOOL_MODE_NONE,
    Delta,
    GenerateResult,
    ProviderAdapter,
    TurnRequest,
)
from providers.common import (
    DEFAULT_TIMEOUT_SECONDS,
    RateLimitCallback,
    build_client,
    emit_rate_limit,
    iter_sse,
    map_transport_error,
    pair_tool_ids,
    parse_rate_limit_headers,
    parse_structured,
    raise_for_status,
    schema_dict,
    prompt_cache_enabled,
    split_cache_boundary,
    strip_cache_boundary,
    telemetry_chunk,
)
from providers.messages import Message, Part, local_replacement, text_part, tool_call_part, unavailable_file_text

API_VERSION = "2023-06-01"
DEFAULT_MAX_TOKENS = 4096  # Messages API mewajibkan max_tokens
STRUCTURED_TOOL = "respond_json"  # keluaran terstruktur dipaksa lewat satu tool, karena API tidak punya response_format


def to_anthropic_messages(messages: list[Message]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for msg in pair_tool_ids(messages):
        blocks: list[dict[str, Any]] = []
        for p in msg["parts"]:
            kind = p["type"]
            if kind == "text":
                if p.get("text"):
                    blocks.append({"type": "text", "text": p["text"]})
            elif kind == "inline":
                block_type = "image" if p["mime_type"].startswith("image/") else "document"
                blocks.append({"type": block_type, "source": {"type": "base64", "media_type": p["mime_type"], "data": p["data"]}})
            elif kind == "file":
                replacement = local_replacement(p, allow_pdf=True)
                if replacement is None:
                    blocks.append({"type": "text", "text": unavailable_file_text(p)})
                elif replacement["type"] == "inline":
                    block_type = "image" if replacement["mime_type"].startswith("image/") else "document"
                    blocks.append({"type": block_type, "source": {"type": "base64", "media_type": replacement["mime_type"], "data": replacement["data"]}})
                else:
                    blocks.append({"type": "text", "text": replacement.get("text", "")})
            elif kind == "tool_call":
                blocks.append({"type": "tool_use", "id": p["id"], "name": p["name"], "input": p.get("args") or {}})
            elif kind == "tool_result":
                blocks.append({"type": "tool_result", "tool_use_id": p["id"], "content": json.dumps(p.get("response") or {}, ensure_ascii=False)})
        if not blocks:
            continue
        # tool_result harus mendahului teks dalam pesan user yang sama.
        blocks.sort(key=lambda b: 0 if b["type"] == "tool_result" else 1)
        role = "assistant" if msg["role"] == "assistant" else "user"
        if out and out[-1]["role"] == role:  # API menuntut peran bergantian
            out[-1]["content"].extend(blocks)
        else:
            out.append({"role": role, "content": blocks})
    return out


def _usage_chunk(model: Optional[str], usage: dict[str, Any], stop_reason: Optional[str]):
    """``input_tokens`` Anthropic tidak termasuk token cache; telemetri memakai total masukan seperti Gemini dan memisahkan baca/tulis cache."""
    read, write = usage.get("cache_read_input_tokens"), usage.get("cache_creation_input_tokens")
    base = usage.get("input_tokens")
    total = None if base is None else base + (read or 0) + (write or 0)
    return telemetry_chunk(model, total, usage.get("output_tokens"), stop_reason, cached_tokens=read, cache_write_tokens=write)


class AnthropicAdapter(ProviderAdapter):
    name = "anthropic"

    def __init__(
        self,
        api_key_getter: Callable[[], Optional[str]],
        base_url: str = "https://api.anthropic.com",
        client: Optional[httpx.Client] = None,
        timeout: float = DEFAULT_TIMEOUT_SECONDS,
        *,
        on_rate_limit: Optional[RateLimitCallback] = None,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self._api_key_getter = api_key_getter
        self._client = client
        self._timeout = timeout
        self._on_rate_limit = on_rate_limit

    def _headers(self) -> dict[str, str]:
        return {"content-type": "application/json", "anthropic-version": API_VERSION, "x-api-key": self._api_key_getter() or ""}

    def _body(self, request: TurnRequest, stream: bool) -> dict[str, Any]:
        body: dict[str, Any] = {
            "model": request.model,
            "max_tokens": request.max_output_tokens or DEFAULT_MAX_TOKENS,
            "messages": to_anthropic_messages(request.messages),
            "stream": stream,
        }
        stable, rest = split_cache_boundary(request.system_instruction)
        if stable is not None and prompt_cache_enabled():
            # Titik cache 1: awalan stabil (mencakup tools + system). Titik 2: blok terakhir percakapan (loop tool menambah di belakangnya).
            body["system"] = [{"type": "text", "text": stable, "cache_control": {"type": "ephemeral"}}] + ([{"type": "text", "text": rest}] if rest.strip() else [])
            if body["messages"] and body["messages"][-1]["content"]:
                body["messages"][-1]["content"][-1]["cache_control"] = {"type": "ephemeral"}
        elif request.system_instruction:
            body["system"] = strip_cache_boundary(request.system_instruction)
        if request.temperature is not None:
            body["temperature"] = request.temperature
        tools = [
            {"name": d.name, "description": d.description, "input_schema": d.json_schema}
            for tool in (request.tools or [])
            for d in tool.function_declarations
        ]
        if request.response_schema is not None:
            tools.append({"name": STRUCTURED_TOOL, "description": "Kirim jawaban akhir sebagai JSON sesuai skema.", "input_schema": schema_dict(request.response_schema)})
            body["tool_choice"] = {"type": "tool", "name": STRUCTURED_TOOL}
        elif tools:
            if request.tool_mode == TOOL_MODE_NONE:
                body["tool_choice"] = {"type": "none"}
            elif request.tool_mode == TOOL_MODE_ANY:
                names = request.allowed_tools or []
                body["tool_choice"] = {"type": "tool", "name": names[0]} if len(names) == 1 else {"type": "any"}
            else:
                body["tool_choice"] = {"type": "auto"}
        if tools:
            body["tools"] = tools
        return body

    def generate(self, request: TurnRequest) -> GenerateResult:
        client = build_client(self._client, self._timeout)
        try:
            response = client.post(f"{self.base_url}/v1/messages", json=self._body(request, stream=False), headers=self._headers())
        except httpx.HTTPError as exc:
            raise map_transport_error(exc) from exc
        raise_for_status(response, on_rate_limit=self._on_rate_limit, provider_hint="anthropic")
        if self._on_rate_limit is not None:
            emit_rate_limit(
                self._on_rate_limit,
                parse_rate_limit_headers(response.headers, provider_hint="anthropic", status_code=response.status_code),
            )
        data = response.json()
        texts: list[str] = []
        calls: list[Part] = []
        parsed: Any = None
        for block in data.get("content") or []:
            if block.get("type") == "text":
                texts.append(block.get("text", ""))
            elif block.get("type") == "tool_use":
                if block.get("name") == STRUCTURED_TOOL and request.response_schema is not None:
                    parsed = parse_structured(request.response_schema, json.dumps(block.get("input") or {}))
                else:
                    calls.append(tool_call_part(block["name"], block.get("input") or {}, block.get("id")))
        raw = _usage_chunk(data.get("model"), data.get("usage") or {}, data.get("stop_reason"))
        return GenerateResult(text="".join(texts), tool_calls=calls, raw=raw, parsed=parsed)

    def stream(self, request: TurnRequest) -> Iterator[Delta]:
        client = build_client(self._client, self._timeout)
        blocks: dict[int, dict[str, Any]] = {}
        model: Optional[str] = None
        input_tokens = output_tokens = None
        cache_read = cache_write = None
        stop_reason: Optional[str] = None
        try:
            with client.stream("POST", f"{self.base_url}/v1/messages", json=self._body(request, stream=True), headers=self._headers()) as response:
                raise_for_status(response, on_rate_limit=self._on_rate_limit, provider_hint="anthropic")
                if self._on_rate_limit is not None:
                    emit_rate_limit(
                        self._on_rate_limit,
                        parse_rate_limit_headers(response.headers, provider_hint="anthropic", status_code=response.status_code),
                    )
                for event_name, data in iter_sse(response):
                    event = json.loads(data)
                    kind = event.get("type") or event_name
                    if kind == "message_start":
                        message = event.get("message") or {}
                        model = message.get("model")
                        start_usage = message.get("usage") or {}
                        input_tokens = start_usage.get("input_tokens")
                        cache_read, cache_write = start_usage.get("cache_read_input_tokens"), start_usage.get("cache_creation_input_tokens")
                    elif kind == "content_block_start":
                        block = event.get("content_block") or {}
                        blocks[event["index"]] = {"type": block.get("type"), "id": block.get("id"), "name": block.get("name"), "text": "", "json": ""}
                    elif kind == "content_block_delta":
                        delta = event.get("delta") or {}
                        slot = blocks.setdefault(event["index"], {"type": "text", "id": None, "name": None, "text": "", "json": ""})
                        if delta.get("type") == "text_delta":
                            slot["text"] += delta.get("text", "")
                            yield Delta(text=delta.get("text", ""), raw=telemetry_chunk(model))
                        elif delta.get("type") == "thinking_delta":  # hanya dibaca bila provider mengirimnya; Works belum memintanya
                            yield Delta(thought=delta.get("thinking", ""), raw=telemetry_chunk(model))
                        elif delta.get("type") == "input_json_delta":
                            slot["json"] += delta.get("partial_json", "")
                    elif kind == "message_delta":
                        stop_reason = (event.get("delta") or {}).get("stop_reason") or stop_reason
                        output_tokens = (event.get("usage") or {}).get("output_tokens", output_tokens)
                    elif kind == "error":
                        error = event.get("error") or {}
                        raise ProviderErrorFromEvent.build(error)
        except httpx.HTTPError as exc:
            raise map_transport_error(exc) from exc
        parts: list[Part] = []
        for _, slot in sorted(blocks.items()):
            if slot["type"] == "text" and slot["text"]:
                parts.append(text_part(slot["text"]))
            elif slot["type"] == "tool_use":
                try:
                    args = json.loads(slot["json"]) if slot["json"] else {}
                except ValueError:
                    args = {}
                parts.append(tool_call_part(slot["name"], args if isinstance(args, dict) else {}, slot["id"]))
        total_input = None if input_tokens is None else input_tokens + (cache_read or 0) + (cache_write or 0)
        yield Delta(parts=parts, raw=telemetry_chunk(model, total_input, output_tokens, stop_reason, cached_tokens=cache_read, cache_write_tokens=cache_write))


class ProviderErrorFromEvent:
    """Galat di tengah stream (``event: error``) dipetakan ke ``ProviderError`` (overloaded -> 529/transient)."""

    @staticmethod
    def build(error: dict[str, Any]):
        from providers.errors import ProviderError

        err_type = str(error.get("type") or "")
        status = {
            "overloaded_error": 529,
            "rate_limit_error": 429,
            "api_error": 500,
            "authentication_error": 401,
            "billing_error": 402,
            "not_found_error": 404,
        }.get(err_type)
        return ProviderError(
            f"{err_type}: {str(error.get('message', ''))[:200]}",
            status=status,
            error_type=err_type or None,
        )
