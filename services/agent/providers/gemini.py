"""Adapter Gemini (``google-genai``). Satu-satunya tempat pesan/tool netral diterjemahkan ke tipe SDK Gemini dan sebaliknya."""

from __future__ import annotations

import base64
from typing import Any, Callable, Iterator, Optional

from google.genai import types

from providers.base import (
    TOOL_MODE_ANY,
    TOOL_MODE_NONE,
    DecisionResult,
    Delta,
    GenerateResult,
    ProviderAdapter,
    TurnRequest,
)
from providers.common import strip_cache_boundary, telemetry_chunk
from providers.errors import DECISION_BLOCK_CODES, DecisionBlocked, ProviderError
from providers.messages import Message, Part, local_replacement, normalize_role, text_part, tool_call_part, tool_result_part, unavailable_file_text
from providers.tools import Tool

# Part yang bukan teks; part yang hanya berisi teks kosong (penutup stream Gemini) tidak boleh masuk riwayat.
_NON_TEXT_PART_FIELDS = (
    "function_call",
    "function_response",
    "inline_data",
    "file_data",
    "executable_code",
    "code_execution_result",
    "thought_signature",
)


SKIP_THOUGHT_SIGNATURE = b"skip_thought_signature_validator"


def supports_thoughts(model: str) -> bool:
    """Model Gemini yang menerima ``thinking_config`` (2.5 ke atas); model lain tidak diberi konfigurasi itu supaya tidak ditolak."""
    return str(model).startswith(("gemini-2.5", "gemini-3"))


def is_empty_text_part(part: Any) -> bool:
    if getattr(part, "text", None) != "":
        return False
    return not any(getattr(part, field, None) for field in _NON_TEXT_PART_FIELDS)


def _to_sdk_part(part: Part) -> types.Part:
    raw = part.get("provider_data")
    if raw is not None:
        # Representasi asli Gemini (mis. thought_signature) dikirim balik tanpa rekonstruksi.
        return types.Part.model_validate(raw)
    kind = part.get("type")
    if kind == "text":
        return types.Part.from_text(text=part.get("text", ""))
    if kind == "file":
        if str(part.get("uri", "")).startswith("local://"):  # rujukan lokal (unggahan Gemini gagal) bukan URI Gemini Files: kirim isinya langsung (21.9-2, R-02)
            replacement = local_replacement(part, allow_pdf=True)
            if replacement is None:
                return types.Part.from_text(text=unavailable_file_text(part))
            return _to_sdk_part(replacement)
        return types.Part.from_uri(file_uri=part["uri"], mime_type=part.get("mime_type"))
    if kind == "inline":
        return types.Part.from_bytes(data=base64.b64decode(part["data"]), mime_type=part["mime_type"])
    if kind == "tool_call":
        # Panggilan tool yang berasal dari provider lain (fallback Groq -> Gemini di tengah loop tool) tidak punya thought_signature, dan
        # Gemini 3 menolaknya (400). Nilai ini adalah pintasan resmi untuk riwayat yang tidak dihasilkan Gemini (B2, 2026-10-21).
        return types.Part(function_call=types.FunctionCall(name=part["name"], args=dict(part.get("args") or {})), thought_signature=SKIP_THOUGHT_SIGNATURE)
    if kind == "tool_result":
        return types.Part.from_function_response(name=part["name"], response=part.get("response") or {})
    raise ValueError(f"tipe part tidak dikenal: {kind!r}")


def to_sdk_contents(messages: list[Message]) -> list[types.Content]:
    return [
        types.Content(role="model" if msg.get("role") == "assistant" else "user", parts=[_to_sdk_part(p) for p in msg.get("parts", [])])
        for msg in messages
    ]


def _to_sdk_tools(tools: Optional[list[Any]]) -> Optional[list[types.Tool]]:
    if not tools:
        return None
    converted: list[types.Tool] = []
    for tool in tools:
        if isinstance(tool, types.Tool):
            converted.append(tool)
            continue
        converted.append(
            types.Tool(
                function_declarations=[
                    types.FunctionDeclaration(name=decl.name, description=decl.description, parameters_json_schema=decl.json_schema)
                    for decl in tool.function_declarations
                ]
            )
        )
    return converted


def part_to_neutral(part: Any) -> Part:
    """Part SDK -> part netral, dengan representasi aslinya di ``provider_data``."""
    raw = part.model_dump(mode="json", exclude_none=True) if hasattr(part, "model_dump") else None
    call = getattr(part, "function_call", None)
    if call:
        return tool_call_part(call.name, dict(call.args or {}), getattr(call, "id", None), provider_data=raw)
    return text_part(getattr(part, "text", None) or "", provider_data=raw)


def _decision_error(exc: Exception) -> Optional[ProviderError]:
    """Galat HTTP Decision API (hirarki SDK sendiri, tanpa ``retry_after``) -> galat netral; None bila bukan galat berstatus."""
    status = getattr(exc, "status_code", None)
    if not isinstance(status, int):
        return None
    body = getattr(exc, "body", None)
    error = body.get("error", body) if isinstance(body, dict) else None
    if status == 400 and isinstance(error, dict):
        for field in ("code", "status"):
            code = str(error.get(field) or "").lower()
            if code in DECISION_BLOCK_CODES:
                return DecisionBlocked(code)
    headers = getattr(getattr(exc, "response", None), "headers", None)
    try:
        retry_after = float(headers.get("retry-after")) if headers is not None else None
    except (TypeError, ValueError):
        retry_after = None
    return ProviderError(str(exc), status=status, retry_after=retry_after)


class GeminiAdapter(ProviderAdapter):
    name = "gemini"

    def __init__(self, client_getter: Callable[[], Any]) -> None:
        # Getter, bukan klien: test mengganti klien modul pemakai dan harus tetap terbaca saat panggilan.
        self._client_getter = client_getter

    @property
    def client(self) -> Any:
        return self._client_getter()

    def _config(self, request: TurnRequest) -> types.GenerateContentConfig:
        kwargs: dict[str, Any] = {"system_instruction": strip_cache_boundary(request.system_instruction)}
        if request.temperature is not None:
            kwargs["temperature"] = request.temperature
        if request.response_schema is not None:
            kwargs["response_mime_type"] = "application/json"
            kwargs["response_schema"] = request.response_schema
        if request.max_output_tokens is not None:
            kwargs["max_output_tokens"] = request.max_output_tokens
        if request.include_thoughts and supports_thoughts(request.model):
            kwargs["thinking_config"] = types.ThinkingConfig(include_thoughts=True)
        tools = _to_sdk_tools(request.tools)
        if tools:
            kwargs["tools"] = tools
            if request.tool_mode == TOOL_MODE_NONE:
                kwargs["tool_config"] = types.ToolConfig(function_calling_config=types.FunctionCallingConfig(mode="NONE"))
            elif request.tool_mode == TOOL_MODE_ANY:
                kwargs["tool_config"] = types.ToolConfig(
                    function_calling_config=types.FunctionCallingConfig(mode="ANY", allowed_function_names=list(request.allowed_tools or []))
                )
                # Pipeline hanya butuh payload function_call; AFC SDK tidak punya fungsi Python untuk dijalankan.
                kwargs["automatic_function_calling"] = types.AutomaticFunctionCallingConfig(disable=True)
        return types.GenerateContentConfig(**kwargs)

    def stream(self, request: TurnRequest) -> Iterator[Delta]:
        response = self.client.models.generate_content_stream(
            model=request.model,
            contents=to_sdk_contents(request.messages),
            config=self._config(request),
        )
        for chunk in response:
            parts: list[Part] = []
            thoughts: list[str] = []
            candidates = getattr(chunk, "candidates", None)
            if candidates and candidates[0].content:
                for part in candidates[0].content.parts or []:
                    if getattr(part, "thought", None) is True:  # ringkasan pikiran: dilaporkan terpisah, tidak masuk jawaban atau riwayat
                        thoughts.append(getattr(part, "text", None) or "")
                    elif not is_empty_text_part(part):
                        parts.append(part_to_neutral(part))
            yield Delta(text=getattr(chunk, "text", None), parts=parts, raw=chunk, thought="".join(thoughts) or None)

    def embed(self, model: str, texts: list[str], dimensions: int) -> list[list[float]]:
        response = self.client.models.embed_content(model=model, contents=texts, config=types.EmbedContentConfig(output_dimensionality=dimensions))
        return [list(item.values) for item in response.embeddings]

    def decide(self, model: str, input: Any, questions: dict[str, Any]) -> DecisionResult:
        try:
            response = self.client.decisions.create(model=model if model.startswith("models/") else f"models/{model}", input=input, questions=questions)
        except Exception as exc:
            mapped = _decision_error(exc)
            if mapped is None:
                raise
            raise mapped from exc
        blocked = getattr(response.prompt_feedback, "block_reason", None)
        if blocked:
            raise DecisionBlocked(str(blocked))  # shortcut: token pada blokir berstatus 200 tidak dicatat; catat bila ternyata ditagih
        tokens = getattr(response.usage, "total_input_tokens", None)
        answers = {key: value.model_dump(mode="json", exclude_none=True) for key, value in (response.answers or {}).items()}
        return DecisionResult(answers=answers, raw=telemetry_chunk(model, tokens if isinstance(tokens, int) else 0, 0))

    def generate(self, request: TurnRequest) -> GenerateResult:
        response = self.client.models.generate_content(
            model=request.model,
            contents=to_sdk_contents(request.messages),
            config=self._config(request),
        )
        calls: list[Part] = []
        for candidate in getattr(response, "candidates", None) or []:
            for part in getattr(getattr(candidate, "content", None), "parts", None) or []:
                if getattr(part, "function_call", None):
                    calls.append(part_to_neutral(part))
        return GenerateResult(text=getattr(response, "text", None) or "", tool_calls=calls, raw=response, parsed=getattr(response, "parsed", None))


def legacy_contents_to_neutral(contents: list[dict]) -> list[Message]:
    """State pause lama menyimpan ``Content.model_dump`` Gemini; ubah ke pesan netral. Pesan netral dikembalikan apa adanya (salinan)."""
    converted: list[Message] = []
    for item in contents:
        parts = item.get("parts") or []
        if all(isinstance(part, dict) and "type" in part for part in parts):
            converted.append({"role": item.get("role", "user"), "parts": [dict(part) for part in parts]})
            continue
        neutral_parts: list[Part] = []
        for part in parts:
            call = part.get("function_call")
            response = part.get("function_response")
            if call:
                neutral_parts.append(tool_call_part(call.get("name", ""), call.get("args") or {}, call.get("id"), provider_data=part))
            elif response:
                neutral_parts.append(tool_result_part(response.get("name", ""), response.get("response") or {}, response.get("id")))
            else:
                neutral_parts.append(text_part(part.get("text") or "", provider_data=part))
        converted.append({"role": normalize_role(item.get("role")), "parts": neutral_parts})
    return converted
