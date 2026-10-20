"""Deklarasi tool netral. Bentuknya sengaja meniru ``function_declarations`` agar kode pemanggil tidak berubah."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Optional

from providers.schema import to_json_schema


@dataclass(frozen=True)
class FunctionDeclaration:
    name: str
    description: str = ""
    parameters: Optional[dict[str, Any]] = None  # JSON Schema (huruf kecil) atau gaya lama (``OBJECT``); dinormalkan di ``json_schema``

    @property
    def json_schema(self) -> dict[str, Any]:
        return to_json_schema(self.parameters) if self.parameters else {"type": "object", "properties": {}}


@dataclass(frozen=True)
class Tool:
    function_declarations: list[FunctionDeclaration] = field(default_factory=list)


def declaration_names(tools: Optional[list[Tool]]) -> set[str]:
    return {decl.name for tool in (tools or []) for decl in (tool.function_declarations or [])}
