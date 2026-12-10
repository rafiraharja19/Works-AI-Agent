"""Coding rules (22.3-b, K-6): aturan "ubah sekecil mungkin" untuk giliran koding. Mati bawaan; level ``off`` tidak menambah satu byte pun ke prompt.

Teksnya salinan Ponytail (MIT) di ``catalog/coding_rules.json`` (atribusi: THIRD_PARTY_NOTICES.md, docs/PROVENANCE.md). Dua tempat memakainya:
prompt tugas ``coding_agent`` (``wrap_task``) dan giliran chat yang menawarkan tool tulis berkas (``chat_block``, disisipkan build_prompt
di bagian stabil, sebelum CACHE_BOUNDARY). Chat biasa tanpa tool lokal tidak menerimanya.
"""

from __future__ import annotations

import logging
from functools import lru_cache
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

RULES_FILE = Path(__file__).resolve().parent / "catalog" / "coding_rules.json"
LEVELS = ("off", "lite", "full", "ultra")
DEFAULT_LEVEL = "off"


@lru_cache(maxsize=1)
def _data() -> dict[str, Any]:
    import prompt_rules  # override valid di data pengguna (31.3c), kalau tidak katalog bawaan

    return prompt_rules.load("ponytail", RULES_FILE)


def level() -> str:
    """Level tersimpan (``ui.coding_rules``). Nilai rusak atau DB bermasalah = ``off``; chat tidak boleh jatuh karenanya."""
    try:
        from store import app_settings

        value = app_settings.get_ui_settings().get("coding_rules")
    except Exception:  # noqa: BLE001
        logger.warning("coding_rules level unreadable; using off", exc_info=True)
        return DEFAULT_LEVEL
    return value if value in LEVELS else DEFAULT_LEVEL


def block(chosen: str | None = None) -> str:
    """Satu blok aturan untuk level ``chosen`` (bawaan: level tersimpan). Kosong bila ``off``."""
    chosen = level() if chosen is None else chosen
    if chosen == "off" or chosen not in LEVELS:
        return ""
    data = _data()
    return f"CODING RULES (level: {chosen})\n\n{data['common']}\n\nLevel {chosen}: {data['levels'][chosen]}"


def wrap_task(task: str) -> str:
    """Tugas untuk agent ``coding_agent``: blok aturan di depan, lalu tugas. ``off`` mengembalikan ``task`` apa adanya."""
    rules = block()
    return f"{rules}\n\n---\nTASK\n\n{task}" if rules else task
