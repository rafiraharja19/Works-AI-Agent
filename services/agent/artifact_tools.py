"""Phase 287: artifact sebagai function calling dengan skema.

Artifact utama (tabel, chart, quiz, diagram, perbandingan, opsi, langkah) dapat dipanggil model sebagai tool `render_*`. Deklarasi
dibangkitkan dari model Pydantic yang SAMA dengan validasi artifact tag (`artifacts.JSON_MODEL_BY_TYPE`), sehingga bentuknya
dibatasi skema di sisi API dan divalidasi ulang di backend. Hasil valid diubah menjadi `ArtifactPayload` yang identik dengan jalur
tag, jadi frontend dan penyimpanan tidak berubah. Flag `AI_ARTIFACT_TOOLS` (default `off`); jalur tag tetap diterima.
"""

from __future__ import annotations

import copy
import os
from typing import Any, Iterable, Optional

from providers.tools import FunctionDeclaration, Tool
from pydantic import ValidationError

from artifacts import JSON_MODEL_BY_TYPE, validate_artifact_tag

FLAG_ENV = "AI_ARTIFACT_TOOLS"

# Nama tool stabil -> tipe artifact.
RENDER_TOOL_TYPES: dict[str, str] = {
    "render_table": "table",
    "render_chart": "chart",
    "render_quiz": "quiz",
    "render_diagram": "diagram",
    "render_comparison": "comparison-card",
    "render_options": "options-card",
    "render_steps": "carousel",
}
RENDER_TOOL_NAMES = frozenset(RENDER_TOOL_TYPES)
TOOL_BY_TYPE = {kind: name for name, kind in RENDER_TOOL_TYPES.items()}

_DESCRIPTIONS = {
    "table": "Tampilkan tabel perbandingan/data (kolom + baris) sebagai artifact interaktif.",
    "chart": "Tampilkan grafik dari data angka yang tersedia (jangan mengarang data).",
    "quiz": "Tampilkan kuis pilihan ganda; setiap opsi WAJIB punya `rationale` (kenapa benar / miskonsepsi kenapa salah).",
    "diagram": "Tampilkan diagram Mermaid untuk struktur besar/bercabang (struktur kecil cukup diagram ASCII di teks).",
    "comparison-card": "Tampilkan kartu perbandingan 2-3 opsi berdampingan.",
    "options-card": "Tampilkan beberapa pendekatan/opsi untuk satu masalah beserta poin singkat.",
    "carousel": "Tampilkan panduan langkah demi langkah (minimal 3 langkah) sebagai carousel.",
}


def enabled() -> bool:
    requested = os.getenv(FLAG_ENV, "off").strip().lower() in {"1", "true", "on", "yes"}
    return requested


def _inline_refs(node: Any, defs: dict) -> Any:
    if isinstance(node, dict):
        if "$ref" in node:
            target = defs.get(node["$ref"].split("/")[-1], {})
            return _inline_refs(copy.deepcopy(target), defs)
        # Buang anotasi `title` (string) dari Pydantic, BUKAN properti bernama "title" (nilainya dict skema).
        return {
            key: _inline_refs(value, defs)
            for key, value in node.items()
            if key != "$defs" and not (key == "title" and isinstance(value, str))
        }
    if isinstance(node, list):
        return [_inline_refs(item, defs) for item in node]
    return node


def _simplify_optional(node: Any) -> Any:
    """`anyOf: [X, {type: null}]` (Optional) -> X; Gemini menerima subset JSON Schema."""

    if isinstance(node, dict):
        options = node.get("anyOf")
        if isinstance(options, list):
            concrete = [option for option in options if option != {"type": "null"}]
            if len(concrete) == 1:
                merged = {key: value for key, value in node.items() if key not in {"anyOf", "default"}}
                merged.update(concrete[0])
                return _simplify_optional(merged)
        return {key: _simplify_optional(value) for key, value in node.items() if key != "default"}
    if isinstance(node, list):
        return [_simplify_optional(item) for item in node]
    return node


def parameters_schema(kind: str) -> dict:
    """Skema parameter tool untuk satu tipe artifact (tanpa field internal `type`/`schema_version`)."""

    if kind == "diagram":
        return {
            "type": "object",
            "properties": {
                "title": {"type": "string", "description": "Judul singkat diagram."},
                "mermaid": {"type": "string", "description": "Kode Mermaid valid (graph/flowchart/sequenceDiagram/mindmap/...), panah ASCII -->."},
            },
            "required": ["title", "mermaid"],
        }
    schema = JSON_MODEL_BY_TYPE[kind].model_json_schema()
    defs = schema.get("$defs", {})
    schema = _simplify_optional(_inline_refs(schema, defs))
    properties = dict(schema.get("properties", {}))
    for internal in ("type", "schema_version"):
        properties.pop(internal, None)
    required = [field for field in schema.get("required", []) if field not in {"type", "schema_version"}]
    return {"type": "object", "properties": properties, "required": required}


def declaration(kind: str) -> FunctionDeclaration:
    return FunctionDeclaration(
        name=TOOL_BY_TYPE[kind],
        description=_DESCRIPTIONS[kind],
        parameters=parameters_schema(kind),
    )


def tool_for(kinds: Iterable[str]) -> Optional[Tool]:
    """Satu `Tool` berisi deklarasi render untuk tipe yang didukung; None bila tidak ada."""

    supported = [kind for kind in dict.fromkeys(kinds) if kind in TOOL_BY_TYPE]
    if not supported:
        return None
    return Tool(function_declarations=[declaration(kind) for kind in supported])


def validate_call(name: str, args: dict) -> tuple[Optional[Any], Optional[str]]:
    """(payload, None) bila valid; (None, pesan galat singkat untuk model) bila tidak."""

    kind = RENDER_TOOL_TYPES.get(name)
    if kind is None:
        return None, "Tool render tidak dikenal."
    if kind == "diagram":
        payload = validate_artifact_tag("diagram", str(args.get("title") or "") or None, str(args.get("mermaid") or ""))
        return (payload, None) if payload is not None else (None, "Kode Mermaid tidak valid atau kosong.")
    data = {**(args or {}), "type": kind, "schema_version": "1.0"}
    try:
        return JSON_MODEL_BY_TYPE[kind].model_validate(data), None
    except ValidationError as exc:
        first = exc.errors()[0]
        location = ".".join(str(part) for part in first.get("loc", ()))
        return None, f"Argumen tidak valid di '{location}': {first.get('msg')}."


def build_tool_artifact(data: Any) -> Optional[Any]:
    """Artifact dari hasil tool biasa (kunci internal ``__artifact__``, mis. ``text_to_speech``), divalidasi skema yang sama; None bila tidak valid."""

    if not isinstance(data, dict):
        return None
    model = JSON_MODEL_BY_TYPE.get(str(data.get("type") or ""))
    if model is None:
        return None
    try:
        return model.model_validate({**data, "schema_version": data.get("schema_version", "1.0")})
    except ValidationError:
        return None


def build_tool_artifacts(data: Any) -> list[Any]:
    """``build_tool_artifact`` untuk satu dict atau daftar dict (run_shell bisa membuat beberapa berkas); entri tidak valid dibuang."""

    items = data if isinstance(data, list) else [data]
    return [built for item in items if (built := build_tool_artifact(item)) is not None]


def short_module_text(kind: str) -> str:
    """Pengganti spesifikasi tag di prompt dinamis untuk tipe yang ditoolkan."""

    return (
        f"{kind.upper()} -- panggil tool `{TOOL_BY_TYPE[kind]}` (bentuk dijamin skema tool); jangan menulis blok "
        f"<artifact type=\"{kind}\">. Letakkan panggilan tepat setelah kalimat yang memperkenalkannya.\n\n"
    )
