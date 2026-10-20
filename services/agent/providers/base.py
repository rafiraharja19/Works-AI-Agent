"""Antarmuka adapter provider."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any, Iterator, Optional

from providers.messages import Message, Part
from providers.tools import Tool

TOOL_MODE_AUTO = "auto"
TOOL_MODE_NONE = "none"  # tool dideklarasikan tetapi dilarang dipanggil (riwayat tetap valid)
TOOL_MODE_ANY = "any"  # wajib memanggil salah satu tool di ``allowed_tools``


@dataclass
class TurnRequest:
    model: str
    messages: list[Message]
    system_instruction: Optional[str] = None
    tools: Optional[list[Tool]] = None
    temperature: float = 0.7
    max_output_tokens: Optional[int] = None
    tool_mode: str = TOOL_MODE_AUTO
    allowed_tools: Optional[list[str]] = None


@dataclass
class Delta:
    """Satu potongan keluaran stream.

    ``text``: potongan teks (bila ada). ``parts``: part tak kosong dari potongan ini (teks, tool_call, dst.), dengan
    ``provider_data`` bila provider memerlukannya. ``raw``: objek potongan asli provider, hanya untuk telemetri.
    """

    text: Optional[str] = None
    parts: list[Part] = field(default_factory=list)
    raw: Any = None


@dataclass
class GenerateResult:
    text: str
    tool_calls: list[Part] = field(default_factory=list)
    raw: Any = None


class ProviderAdapter(ABC):
    name: str = "provider"

    @abstractmethod
    def stream(self, request: TurnRequest) -> Iterator[Delta]:
        """Hasilkan Delta; galat dilempar apa adanya (klasifikasi lewat ``providers.errors.classify_error``)."""

    @abstractmethod
    def generate(self, request: TurnRequest) -> GenerateResult:
        """Satu panggilan non-stream."""
