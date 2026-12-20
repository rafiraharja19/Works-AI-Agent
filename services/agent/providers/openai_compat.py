"""Adapter OpenAI-compatible (Chat Completions): Groq, OpenRouter, Ollama, LM Studio, vLLM, dan provider berbayar lain."""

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
    prompt_cache_enabled,
    schema_dict,
    split_cache_boundary,
    strip_cache_boundary,
    telemetry_chunk,
)
from providers.messages import Message, Part, local_replacement, text_part, tool_call_part, unavailable_file_text


def to_openai_messages(messages: list[Message], system_instruction: Optional[str]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    if system_instruction:
        out.append({"role": "system", "content": system_instruction})
    for msg in pair_tool_ids(messages):
        parts = msg["parts"]
        if msg["role"] == "assistant":
            entry: dict[str, Any] = {"role": "assistant", "content": "".join(p.get("text", "") for p in parts if p["type"] == "text") or None}
            calls = [
                {"id": p["id"], "type": "function", "function": {"name": p["name"], "arguments": json.dumps(p.get("args") or {}, ensure_ascii=False)}}
                for p in parts
                if p["type"] == "tool_call"
            ]
            if calls:
                entry["tool_calls"] = calls
            out.append(entry)
            continue
        for p in parts:  # hasil tool menjadi pesan ``tool`` tersendiri, dan harus langsung mengikuti panggilannya
            if p["type"] == "tool_result":
                out.append({"role": "tool", "tool_call_id": p["id"], "content": json.dumps(p.get("response") or {}, ensure_ascii=False)})
        content: list[dict[str, Any]] = []
        for p in parts:
            if p["type"] == "text":
                content.append({"type": "text", "text": p.get("text", "")})
            elif p["type"] == "inline":
                if not p["mime_type"].startswith("image/"):
                    raise ValueError(f"adapter OpenAI-compatible tidak mendukung inline {p['mime_type']}")
                content.append({"type": "image_url", "image_url": {"url": f"data:{p['mime_type']};base64,{p['data']}"}})
            elif p["type"] == "file":
                replacement = local_replacement(p, allow_pdf=False)  # gambar dan teks bisa dikirim inline; PDF tidak didukung chat completions
                if replacement is None:
                    content.append({"type": "text", "text": unavailable_file_text(p)})
                elif replacement["type"] == "inline":
                    content.append({"type": "image_url", "image_url": {"url": f"data:{replacement['mime_type']};base64,{replacement['data']}"}})
                else:
                    content.append({"type": "text", "text": replacement.get("text", "")})
        if content:
            out.append({"role": "user", "content": content if len(content) > 1 or content[0]["type"] != "text" else content[0]["text"]})
    return out


def _tool_choice(request: TurnRequest) -> Any:
    if request.tool_mode == TOOL_MODE_NONE:
        return "none"
    if request.tool_mode == TOOL_MODE_ANY:
        names = request.allowed_tools or []
        return {"type": "function", "function": {"name": names[0]}} if len(names) == 1 else "required"
    return "auto"


class OpenAICompatAdapter(ProviderAdapter):
    name = "openai_compat"

    def __init__(
        self,
        base_url: str,
        api_key_getter: Callable[[], Optional[str]] = lambda: None,
        client: Optional[httpx.Client] = None,
        extra_headers: Optional[dict[str, str]] = None,
        timeout: float = DEFAULT_TIMEOUT_SECONDS,
        *,
        on_rate_limit: Optional[RateLimitCallback] = None,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self._api_key_getter = api_key_getter
        self._client = client
        self._extra_headers = extra_headers or {}
        self._timeout = timeout
        self._on_rate_limit = on_rate_limit

    def _headers(self) -> dict[str, str]:
        headers = {"Content-Type": "application/json", **self._extra_headers}
        key = self._api_key_getter()
        if key:
            headers["Authorization"] = f"Bearer {key}"
        return headers

    def _body(self, request: TurnRequest, stream: bool) -> dict[str, Any]:
        stable, rest = split_cache_boundary(request.system_instruction)
        messages = to_openai_messages(request.messages, strip_cache_boundary(request.system_instruction))
        if stable is not None and prompt_cache_enabled() and str(request.model).startswith("anthropic/") and messages and messages[0]["role"] == "system":
            # OpenRouter meneruskan cache_control ke Claude; provider lain (OpenAI, Groq, DeepSeek) menyimpan awalan secara otomatis.
            messages[0]["content"] = [{"type": "text", "text": stable, "cache_control": {"type": "ephemeral"}}] + ([{"type": "text", "text": rest}] if rest.strip() else [])
        body: dict[str, Any] = {"model": request.model, "messages": messages, "stream": stream}
        if stream:
            body["stream_options"] = {"include_usage": True}
        if request.temperature is not None:
            body["temperature"] = request.temperature
        if request.max_output_tokens is not None:
            body["max_tokens"] = request.max_output_tokens
        tools = [t for tool in (request.tools or []) for t in tool.function_declarations]
        if tools:
            body["tools"] = [{"type": "function", "function": {"name": d.name, "description": d.description, "parameters": d.json_schema}} for d in tools]
            body["tool_choice"] = _tool_choice(request)
        if request.response_schema is not None:
            body["response_format"] = {"type": "json_schema", "json_schema": {"name": "response", "schema": schema_dict(request.response_schema)}}
        return body

    def _post(self, body: dict[str, Any], stream: bool):
        client = build_client(self._client, self._timeout)
        try:
            return client, client.stream("POST", f"{self.base_url}/chat/completions", json=body, headers=self._headers()) if stream else client.post(f"{self.base_url}/chat/completions", json=body, headers=self._headers())
        except httpx.HTTPError as exc:
            raise map_transport_error(exc) from exc

    def generate(self, request: TurnRequest) -> GenerateResult:
        _, response = self._post(self._body(request, stream=False), stream=False)
        raise_for_status(response, on_rate_limit=self._on_rate_limit)
        if self._on_rate_limit is not None:
            emit_rate_limit(self._on_rate_limit, parse_rate_limit_headers(response.headers, status_code=response.status_code))
        data = response.json()
        choice = (data.get("choices") or [{}])[0]
        message = choice.get("message") or {}
        calls = [
            tool_call_part(c["function"]["name"], _loads(c["function"].get("arguments")), c.get("id"))
            for c in message.get("tool_calls") or []
        ]
        text = message.get("content") or ""
        usage = data.get("usage") or {}
        raw = telemetry_chunk(data.get("model"), usage.get("prompt_tokens"), usage.get("completion_tokens"), choice.get("finish_reason"), cached_tokens=_cached_tokens(usage), cache_write_tokens=_cache_write_tokens(usage))
        parsed = parse_structured(request.response_schema, text) if request.response_schema is not None and text else None
        return GenerateResult(text=text, tool_calls=calls, raw=raw, parsed=parsed)

    def embed(self, model: str, texts: list[str], dimensions: int) -> list[list[float]]:
        client = build_client(self._client, self._timeout)
        try:
            response = client.post(f"{self.base_url}/embeddings", json={"model": model, "input": texts, "dimensions": dimensions}, headers=self._headers())
        except httpx.HTTPError as exc:
            raise map_transport_error(exc) from exc
        raise_for_status(response)
        items = sorted(response.json().get("data") or [], key=lambda item: item.get("index", 0))
        return [list(item["embedding"]) for item in items]

    def stream(self, request: TurnRequest) -> Iterator[Delta]:
        client, context = self._post(self._body(request, stream=True), stream=True)
        text_chunks: list[str] = []
        calls: dict[int, dict[str, Any]] = {}
        finish: Optional[str] = None
        usage: dict[str, Any] = {}
        model: Optional[str] = None
        try:
            with context as response:
                raise_for_status(response, on_rate_limit=self._on_rate_limit)
                if self._on_rate_limit is not None:
                    emit_rate_limit(self._on_rate_limit, parse_rate_limit_headers(response.headers, status_code=response.status_code))
                for _event, data in iter_sse(response):
                    if data.strip() == "[DONE]":
                        break
                    event = json.loads(data)
                    model = event.get("model") or model
                    usage = event.get("usage") or usage
                    for choice in event.get("choices") or []:
                        delta = choice.get("delta") or {}
                        finish = choice.get("finish_reason") or finish
                        if delta.get("content"):
                            text_chunks.append(delta["content"])
                            yield Delta(text=delta["content"], raw=telemetry_chunk(model))
                        for call in delta.get("tool_calls") or []:
                            slot = calls.setdefault(call.get("index", 0), {"id": None, "name": "", "arguments": ""})
                            slot["id"] = call.get("id") or slot["id"]
                            function = call.get("function") or {}
                            slot["name"] = function.get("name") or slot["name"]
                            slot["arguments"] += function.get("arguments") or ""
        except httpx.HTTPError as exc:
            raise map_transport_error(exc) from exc
        parts: list[Part] = []
        if text_chunks:
            parts.append(text_part("".join(text_chunks)))
        parts.extend(tool_call_part(c["name"], _loads(c["arguments"]), c["id"]) for _, c in sorted(calls.items()) if c["name"])
        yield Delta(parts=parts, raw=telemetry_chunk(model, usage.get("prompt_tokens"), usage.get("completion_tokens"), finish, cached_tokens=_cached_tokens(usage), cache_write_tokens=_cache_write_tokens(usage)))


def _cached_tokens(usage: dict[str, Any]) -> Optional[int]:
    """Token masukan yang dilayani cache prompt (OpenAI, OpenRouter, DeepSeek, Groq melaporkannya di ``prompt_tokens_details``)."""
    details = usage.get("prompt_tokens_details") or {}
    value = details.get("cached_tokens") if isinstance(details, dict) else None
    return value if isinstance(value, int) and not isinstance(value, bool) else None


def _cache_write_tokens(usage: dict[str, Any]) -> Optional[int]:
    """Token masukan yang baru ditulis ke cache (OpenRouter melaporkannya di ``prompt_tokens_details.cache_write_tokens``)."""
    details = usage.get("prompt_tokens_details") or {}
    value = details.get("cache_write_tokens") if isinstance(details, dict) else None
    return value if isinstance(value, int) and not isinstance(value, bool) else None


def _loads(arguments: Optional[str]) -> dict[str, Any]:
    if not arguments:
        return {}
    try:
        value = json.loads(arguments)
    except ValueError:
        return {}
    return value if isinstance(value, dict) else {}
