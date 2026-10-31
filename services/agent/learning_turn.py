"""Satu pintu pembelajaran setelah giliran selesai (Fase 21.5, A2 + A3).

Dulu `stream_response` memanggil tinjauan belajar dan ekstraksi memori sendiri-sendiri, sedangkan jalur resume (setelah kartu/`ask_user_question`) tidak
memanggil apa pun (AB-07-03), dan ekstraksi di-await sehingga memperlambat penutupan stream. Sekarang kedua jalur memanggil ``schedule``: pekerjaan
berjalan di thread latar, tidak pernah melempar, dan tunduk pada invarian yang sama (hanya giliran pemilik, bukan incognito, bukan side chat).
"""

from __future__ import annotations

import logging
import threading
from typing import Any, Callable, Optional

logger = logging.getLogger(__name__)


def last_owner_message(conversation_id: Optional[str]) -> str:
    """Pesan pemilik terakhir di percakapan (untuk jalur resume yang tidak membawa pesan awal); '' bila tidak ada."""
    if not conversation_id:
        return ""
    try:
        from store import db

        row = db.row(
            "SELECT content FROM messages WHERE conversation_id = ? AND role = 'user' AND origin = 'owner' ORDER BY created_at DESC LIMIT 1",
            (conversation_id,),
        )
        return str(row["content"] or "") if row else ""
    except Exception:  # noqa: BLE001
        return ""


def eligible(*, owner_turn: bool, incognito: bool, save_failed: bool, side_chat: bool) -> bool:
    """I1 (asal pemilik), I2 (incognito dan side chat tidak belajar), dan jawaban harus tersimpan."""
    return bool(owner_turn) and not incognito and not save_failed and not side_chat


def run(message: str, answer: str, trace: list[tuple[str, bool]], history: list[dict], conversation_id: Optional[str]) -> None:
    """Tinjauan belajar lalu ekstraksi memori (bila dinyalakan). Sinkron; dipakai thread latar dan tes."""
    import learning
    import memory_extract

    try:
        if learning.enabled():
            learning.review_after_turn(message, answer, trace, history, conversation_id)
    except Exception as exc:  # noqa: BLE001
        logger.warning("tinjauan belajar dilewati: %s", type(exc).__name__)
    try:
        if memory_extract.enabled():
            memory_extract.extract_and_store(message, answer, conversation_id=conversation_id)
    except Exception as exc:  # noqa: BLE001
        logger.warning("ekstraksi memori dilewati: %s", type(exc).__name__)


def schedule(
    message: str,
    answer: str,
    trace: list[tuple[str, bool]],
    history: list[dict],
    conversation_id: Optional[str],
    *,
    owner_turn: bool,
    incognito: bool,
    save_failed: bool,
    side_chat: bool,
    runner: Optional[Callable[..., Any]] = None,
) -> Optional[threading.Thread]:
    """Jadwalkan pembelajaran di thread latar bila giliran layak; None bila tidak. Tidak menunggu hasil dan tidak pernah melempar."""
    if not eligible(owner_turn=owner_turn, incognito=incognito, save_failed=save_failed, side_chat=side_chat):
        return None
    work = runner or run
    thread = threading.Thread(
        target=lambda: work(message, answer, list(trace or []), list(history or []), conversation_id),
        name=f"learn-{str(conversation_id)[:8]}",
        daemon=True,
    )
    thread.start()
    return thread


__all__ = ["eligible", "last_owner_message", "run", "schedule"]
