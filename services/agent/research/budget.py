"""Anggaran deterministik untuk satu job riset, tanpa I/O eksternal."""

from __future__ import annotations

from dataclasses import dataclass
from time import time
from typing import Any

from config import (
    RESEARCH_MAX_FETCHES,
    RESEARCH_MAX_PROVIDER_CALLS,
    RESEARCH_MAX_SEARCHES,
    RESEARCH_MAX_SUBQUESTIONS,
    RESEARCH_TIME_CAP_SECONDS,
)


@dataclass(frozen=True)
class ResearchBudgetLimits:
    max_subquestions: int = RESEARCH_MAX_SUBQUESTIONS
    max_searches: int = RESEARCH_MAX_SEARCHES
    max_fetches: int = RESEARCH_MAX_FETCHES
    max_provider_calls: int = RESEARCH_MAX_PROVIDER_CALLS
    time_cap_seconds: int = RESEARCH_TIME_CAP_SECONDS


class ResearchBudget:
    """Melarang reservasi yang membuat pemakaian melampaui rencana.

    Snapshot disimpan pada setiap checkpoint agar pengulangan tahap tidak
    menghapus hitungan pemakaian yang sudah dikomit.
    """

    _KEYS = ("subquestions", "searches", "fetches", "provider_calls")

    def __init__(self, snapshot: dict[str, Any] | None = None, *, limits: ResearchBudgetLimits | None = None) -> None:
        snapshot = snapshot or {}
        self.limits = limits or ResearchBudgetLimits()
        self.used = {key: max(0, int((snapshot.get("used") or {}).get(key, 0) or 0)) for key in self._KEYS}
        # Epoch, bukan monotonic process-local: checkpoint harus tetap dapat
        # dibatasi setelah API restart pada mesin/proses lain.
        self.started_at = float(snapshot.get("started_at_unix", time()))
        self.exhausted_reason: str | None = snapshot.get("exhausted_reason")

    def _limit(self, key: str) -> int:
        return {
            "subquestions": self.limits.max_subquestions,
            "searches": self.limits.max_searches,
            "fetches": self.limits.max_fetches,
            "provider_calls": self.limits.max_provider_calls,
        }[key]

    def can_consume(self, key: str, amount: int = 1) -> bool:
        if key not in self._KEYS or amount < 0:
            return False
        if time() - self.started_at >= self.limits.time_cap_seconds:
            self.exhausted_reason = "time_cap"
            return False
        if self.used[key] + amount > self._limit(key):
            self.exhausted_reason = f"{key}_cap"
            return False
        return True

    def consume(self, key: str, amount: int = 1) -> bool:
        if not self.can_consume(key, amount):
            return False
        self.used[key] += amount
        return True

    def snapshot(self) -> dict[str, Any]:
        return {
            "limits": {
                "subquestions": self.limits.max_subquestions,
                "searches": self.limits.max_searches,
                "fetches": self.limits.max_fetches,
                "provider_calls": self.limits.max_provider_calls,
                "time_cap_seconds": self.limits.time_cap_seconds,
            },
            "used": dict(self.used),
            "started_at_unix": self.started_at,
            "exhausted_reason": self.exhausted_reason,
        }
