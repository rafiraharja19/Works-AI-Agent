"""Pengunci tahap rilis produksi.

R09 harus aman walau environment hosting masih menyimpan flag rollout lama.
Di produksi, tahap yang tidak diset diperlakukan sebagai ``foundation`` dan
memaksa seluruh fitur opt-in kembali mati. Lokal/test tidak dikunci agar gate
fitur tetap dapat menjalankan kedua arah.
"""

from __future__ import annotations

import os

STAGE_ENV = "WORKS_RELEASE_STAGE"
FOUNDATION_STAGE = "foundation"
STAGES = (FOUNDATION_STAGE, "tree", "research", "canary")
_STAGE_INDEX = {name: index for index, name in enumerate(STAGES)}


def production_environment() -> bool:
    return bool(os.getenv("RENDER")) or os.getenv("APP_ENV", "").strip().lower() == "production"


def stage() -> str:
    value = (os.getenv(STAGE_ENV) or FOUNDATION_STAGE).strip().lower()
    return value if value in _STAGE_INDEX else FOUNDATION_STAGE


def foundation_locked() -> bool:
    return production_environment() and stage() == FOUNDATION_STAGE


def allows(capability: str) -> bool:
    """Return whether the current production stage admits a capability."""

    if not production_environment():
        return True
    required_stage = {
        "tree": "tree",
        "research": "research",
        "canary": "canary",
        "outline": "canary",
        "artifact_tools": "canary",
        "protocol_v2": "canary",
    }.get(capability)
    return required_stage is not None and _STAGE_INDEX[stage()] >= _STAGE_INDEX[required_stage]


def allow_opt_in(requested: bool, capability: str) -> bool:
    return requested and allows(capability)
