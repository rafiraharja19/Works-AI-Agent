"""Kontrol rollout/canary perilaku baru AI (Phase 12).

Perilaku baru Phase 5-11 (routing registry, quality gate, kontrak berkas, memory preferensi, ringkasan percakapan,
jendela konteks adaptif, protokol segmen v2) diaktifkan PER PERMINTAAN menurut kohort, bukan langsung untuk semua traffic:

- ``AI_CANARY_MODE=off`` (DEFAULT bila tidak diset): semua permintaan memakai perilaku legacy (aman saat deploy pertama).
- ``allowlist``: hanya user_id di ``AI_CANARY_USER_IDS`` (dipisah koma) yang memakai perilaku baru.
- ``percent``: persentase stabil (hash user_id) ``AI_CANARY_PERCENT`` (0-100) memakai perilaku baru.
- ``all``: semua permintaan memakai perilaku baru (hanya setelah gate canary lulus).

Kohort ditentukan sekali per permintaan lewat ``begin_request`` (ContextVar) dan dibaca oleh helper flag masing-masing modul
(``is_legacy_request``). Flag per-fitur (``AI_QUALITY_GATE`` dst.) tetap berlaku di atas kohort untuk rollback granular.
``AI_RESPONSE_PROTOCOL_MAX=1`` memaksa protokol respons v1 untuk semua klien (kill switch protokol).
"""

from __future__ import annotations

import hashlib
import os
from contextvars import ContextVar
from typing import Optional

from release_guard import allows as release_allows, foundation_locked, stage as release_stage

MODE_ENV = "AI_CANARY_MODE"
USERS_ENV = "AI_CANARY_USER_IDS"
PERCENT_ENV = "AI_CANARY_PERCENT"
PROTOCOL_MAX_ENV = "AI_RESPONSE_PROTOCOL_MAX"

MODES = ("off", "allowlist", "percent", "all")
COHORT_CANARY = "canary"
COHORT_LEGACY = "legacy"

_legacy_request: ContextVar[bool] = ContextVar("ai_legacy_request", default=False)


def mode() -> str:
    if not release_allows("canary"):
        return "off"
    value = (os.getenv(MODE_ENV) or "off").strip().lower()
    return value if value in MODES else "off"


def _allowlist() -> set[str]:
    return {u.strip() for u in (os.getenv(USERS_ENV) or "").split(",") if u.strip()}


def percent() -> int:
    try:
        value = int(os.getenv(PERCENT_ENV, "0"))
    except ValueError:
        value = 0
    return max(0, min(value, 100))


def bucket(user_id: str) -> int:
    """Bucket stabil 0-99 dari user_id (user yang sama selalu di kohort yang sama)."""

    digest = hashlib.sha256(f"works-canary:{user_id}".encode("utf-8")).digest()
    return int.from_bytes(digest[:4], "big") % 100


def cohort_for(user_id: Optional[str]) -> str:
    """Kohort permintaan: ``canary`` (perilaku baru) atau ``legacy``."""

    current = mode()
    if current == "all":
        return COHORT_CANARY
    if not user_id or current == "off":
        return COHORT_LEGACY
    if current == "allowlist":
        return COHORT_CANARY if user_id in _allowlist() else COHORT_LEGACY
    return COHORT_CANARY if bucket(user_id) < percent() else COHORT_LEGACY


def begin_request(user_id: Optional[str]) -> str:
    """Tetapkan kohort untuk konteks permintaan saat ini dan kembalikan namanya."""

    cohort = cohort_for(user_id)
    _legacy_request.set(cohort == COHORT_LEGACY)
    return cohort


def is_legacy_request() -> bool:
    """True bila permintaan saat ini harus memakai perilaku legacy. Di luar permintaan (mis. tes unit) selalu False."""

    return _legacy_request.get()


def protocol_cap() -> int:
    if not release_allows("protocol_v2"):
        return 1
    try:
        return max(1, int(os.getenv(PROTOCOL_MAX_ENV, "2")))
    except ValueError:
        return 2


def snapshot() -> dict:
    """Ringkasan konfigurasi untuk audit deployment (tanpa daftar user)."""

    return {
        "release_stage": release_stage(),
        "foundation_lock": foundation_locked(),
        "canary_mode": mode(),
        "canary_percent": percent() if mode() == "percent" else None,
        "canary_allowlist_size": len(_allowlist()) if mode() == "allowlist" else None,
        "protocol_max": protocol_cap(),
        "flags": {
            name: (os.getenv(name) or "").strip().lower() or None
            for name in (
                "AI_ROUTING_MODE",
                "AI_QUALITY_GATE",
                "AI_QUALITY_GATE_OFF_CLASSES",
                "AI_FILE_EXTRACTION",
                "AI_ACCOUNT_MEMORY",
                "AI_CONVERSATION_SUMMARY",
                "AI_CONTEXT_BUDGET",
                "AI_RESPONSE_PLANNER_ENABLED",
                "AI_RESPONSE_TELEMETRY_ENABLED",
            )
        },
    }
