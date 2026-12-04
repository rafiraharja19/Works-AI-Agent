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
    temperature: Optional[float] = None  # None = default provider
    max_output_tokens: Optional[int] = None
    tool_mode: str = TOOL_MODE_AUTO
    allowed_tools: Optional[list[str]] = None
    response_schema: Any = None  # kelas Pydantic atau dict JSON Schema: minta keluaran JSON terstruktur
    include_thoughts: bool = False  # minta ringkasan pikiran model bila provider/modelnya mendukung (14b.B4c); selain itu diabaikan


@dataclass
class Delta:
    """Satu potongan keluaran stream.

    ``text``: potongan teks (bila ada). ``parts``: part tak kosong dari potongan ini (teks, tool_call, dst.), dengan
    ``provider_data`` bila provider memerlukannya. ``raw``: objek potongan asli provider, hanya untuk telemetri.
    """

    text: Optional[str] = None
    parts: list[Part] = field(default_factory=list)
    raw: Any = None
    thought: Optional[str] = None  # potongan ringkasan pikiran (bukan bagian jawaban dan tidak masuk riwayat)


@dataclass
class GenerateResult:
    text: str
    tool_calls: list[Part] = field(default_factory=list)
    raw: Any = None
    parsed: Any = None  # hasil terstruktur bila ``response_schema`` diminta


@dataclass
class DecisionResult:
    """Jawaban Decision API (26b.1): ``answers`` per id pertanyaan (``noul``/``choice``/``score``); ``raw`` hanya untuk telemetri."""

    answers: dict[str, dict[str, Any]]
    raw: Any = None


class ProviderAdapter(ABC):
    name: str = "provider"

    @abstractmethod
    def stream(self, request: TurnRequest) -> Iterator[Delta]:
        """Hasilkan Delta; galat dilempar apa adanya (klasifikasi lewat ``providers.errors.classify_error``)."""

    @abstractmethod
    def generate(self, request: TurnRequest) -> GenerateResult:
        """Satu panggilan non-stream."""

    def embed(self, model: str, texts: list[str], dimensions: int) -> list[list[float]]:
        """Embedding teks (``dimensions`` dimensi). Tidak semua provider mendukungnya."""
        raise NotImplementedError(f"{self.name} tidak mendukung embedding")

    def decide(self, model: str, input: Any, questions: dict[str, Any]) -> DecisionResult:
        """Pertanyaan keputusan terstruktur atas satu ``input``. Hanya Gemini (26b.1)."""
        raise NotImplementedError(f"{self.name} tidak mendukung decision")
