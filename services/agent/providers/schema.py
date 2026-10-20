"""Normalisasi skema tool ke JSON Schema standar.

Deklarasi tool warisan memakai gaya Gemini (``"type": "OBJECT"``); provider lain menuntut JSON Schema (``"object"``).
"""

from __future__ import annotations

from typing import Any


def to_json_schema(schema: Any) -> Any:
    """Salinan skema dengan nilai ``type`` berhuruf kecil, rekursif. Nilai non-dict/list dikembalikan apa adanya."""
    if isinstance(schema, dict):
        out: dict[str, Any] = {}
        for key, value in schema.items():
            if key == "type" and isinstance(value, str):
                out[key] = value.lower()
            elif key in ("properties", "$defs", "definitions") and isinstance(value, dict):
                out[key] = {name: to_json_schema(sub) for name, sub in value.items()}
            else:
                out[key] = to_json_schema(value)
        return out
    if isinstance(schema, (list, tuple)):
        return [to_json_schema(item) for item in schema]
    return schema
