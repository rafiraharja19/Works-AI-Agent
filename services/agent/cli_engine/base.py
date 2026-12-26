"""Kontrak adapter mesin CLI. Adapter hanya menerjemahkan protokolnya; izin, batas, dan siklus hidup ada di ``session_manager``."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import AsyncIterator, Optional

import work_mode
from cli_engine.events import EngineEvent

AVAILABILITY_REASONS = ("not_installed", "not_signed_in", "version_too_old", "quota_exhausted", "detection_failed")
PROTOCOLS = ("agent-sdk", "app-server", "acp")


class EngineError(RuntimeError):
    """Galat dengan ``code`` stabil; kalimat tampil dibuat klien (K6)."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


class EngineProtocolError(EngineError):
    """Keluaran mesin rusak, melewati batas, atau tidak dikenal: proses harus dihentikan."""


@dataclass(frozen=True)
class EngineCapabilities:
    """Semua False secara bawaan. Flag yang punya metode dicocokkan ``registry`` dengan adapternya."""

    permission_callback: bool = False
    resume: bool = False
    fork: bool = False
    steer_native: bool = False
    interrupt: bool = False
    list_models: bool = False
    append_instructions: bool = False
    usage_report: bool = False
    mcp_tools: bool = False


@dataclass(frozen=True)
class EngineInfo:
    id: str
    label: str
    protocol: str
    min_version: str
    policy_checked_on: str
    automation_allowed_default: bool = False


@dataclass(frozen=True)
class Availability:
    installed: bool = False
    version: Optional[str] = None
    signed_in: bool = False
    reason: Optional[str] = None


@dataclass(frozen=True)
class ModelInfo:
    id: str
    label: str
    efforts: tuple[str, ...] = ()


@dataclass(frozen=True)
class SessionSpec:
    """``mode`` dan ``read_only`` wajib dan tanpa bawaan: kerangka tidak pernah memilihkan mode izin, apalagi mode tanpa kartu.

    ``read_only=True`` untuk giliran yang dipicu orang lain lewat kanal: berlaku di atas mode apa pun (juga Full access kelak).
    Adapter wajib memetakannya ke mode hanya-baca mesinnya, karena sebagian tool jalan tanpa bertanya.
    """

    mode: str
    read_only: bool
    cwd: Optional[str] = None
    model: Optional[str] = None
    resume_id: Optional[str] = None
    mcp_endpoint: Optional[str] = None
    append_instructions: str = ""
    builtin_tools: bool = False  # tool bawaan mesin (37.3); disetel ``session_manager`` hanya bila ada penangan izin
    mcp_token: Optional[str] = field(default=None, repr=False)  # token listener ``works``; hanya boleh masuk env anak

    def __post_init__(self) -> None:
        if not work_mode.valid(self.mode):
            raise EngineError("invalid_mode")
        if not isinstance(self.read_only, bool):
            raise EngineError("invalid_read_only")


class EngineSession(ABC):
    """Satu proses CLI. ``close`` wajib idempoten dan mematikan seluruh pohon prosesnya."""

    session_id: Optional[str] = None

    @abstractmethod
    async def send(self, text: str) -> None: ...

    @abstractmethod
    def events(self) -> AsyncIterator[EngineEvent]:
        """Event satu giliran; berakhir setelah ``turn_done``."""

    @abstractmethod
    async def close(self) -> None: ...

    async def kill(self) -> None:
        """``close`` tanpa penutupan rapi: hook penutup proyek (``SessionEnd``) tidak boleh sempat jalan."""
        await self.close()

    async def answer_permission(self, request_id: str, decision: str) -> None:
        raise EngineError("unsupported")

    async def steer(self, text: str) -> None:
        raise EngineError("unsupported")

    async def interrupt(self) -> None:
        raise EngineError("unsupported")

    async def fork(self) -> "EngineSession":
        raise EngineError("unsupported")


class AgentEngine(ABC):
    info: EngineInfo
    capabilities: EngineCapabilities
    session_class: type[EngineSession]

    @abstractmethod
    async def detect(self) -> Availability:
        """Tidak pernah membaca atau menyalin berkas kredensial CLI (K-4)."""

    async def list_models(self) -> list[ModelInfo]:
        raise EngineError("unsupported")

    @abstractmethod
    async def start(self, spec: SessionSpec) -> EngineSession:
        """Bila gagal atau dibatalkan, adapter membersihkan prosesnya sendiri."""
