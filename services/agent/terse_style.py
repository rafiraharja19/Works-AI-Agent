"""Level Terse (22.3-c): nilai keempat preferensi ``response_length``. Blok gaya disalin dari Caveman (Apache-2.0) di ``catalog/terse_style.json``
(atribusi: NOTICE, THIRD_PARTY_NOTICES.md, docs/PROVENANCE.md). Blok hanya ditambahkan bila preferensi = ``terse`` dan giliran tidak berisiko tinggi;
level lain tidak menambah satu byte pun ke prompt.
"""

from __future__ import annotations

import logging
from functools import lru_cache
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

STYLE_FILE = Path(__file__).resolve().parent / "catalog" / "terse_style.json"

_SCOPE = (
    "TERSE STYLE (the user chose terse answers)\n\n"
    "Apply this style to the chat prose of your reply only. Do not apply it to artifact content (render tool calls, document, "
    "table, chart), to anything that is saved (documents, memory entries, files) or sent to others (messages, emails), or to "
    "safety, legal, medical or financial warnings: write those in full, plain sentences.\n\n"
)


@lru_cache(maxsize=1)
def _data() -> dict[str, Any]:
    import prompt_rules  # override valid di data pengguna (31.3c), kalau tidak katalog bawaan

    return prompt_rules.load("caveman", STYLE_FILE)


def selected(values: dict[str, str]) -> bool:
    return values.get("response_length") == "terse"


def block(message: str = "") -> str:
    """Blok gaya Terse; kosong untuk giliran berisiko tinggi (risiko dibaca dari pesan dengan penilai yang sama dengan planner)."""
    from response_planner import _risk_groups

    if _risk_groups(message or ""):
        return ""
    return _SCOPE + _data()["text"]


def block_for_turn(message: str, memory: Any = None) -> str:
    """Untuk jalur chat: kosong bila fitur preferensi mati, preferensi bukan ``terse``, atau membaca gagal (chat tidak boleh jatuh karenanya)."""
    try:
        from account_memory import AccountMemory, enabled

        if not enabled():
            return ""
        if not selected((memory or AccountMemory()).active_values()):
            return ""
    except Exception:  # noqa: BLE001
        logger.warning("terse preference unreadable; skipping", exc_info=True)
        return ""
    return block(message)
