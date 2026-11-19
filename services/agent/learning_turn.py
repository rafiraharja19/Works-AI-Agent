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


def _paused() -> bool:
    try:
        from store import app_settings

        return app_settings.automation_paused()
    except Exception:  # noqa: BLE001 - belajar tidak boleh menggagalkan giliran
        return False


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


def _last_proposal_id() -> int:
    try:
        from store import db

        return int(db.scalar("SELECT COALESCE(MAX(id), 0) FROM learning_proposals") or 0)
    except Exception:  # noqa: BLE001
        return 0


def _link_to_message(message_id: str, conversation_id: Optional[str], after_id: int, extracted: list[dict]) -> None:
    """Tautkan hasil belajar giliran ini ke pesan asisten (14b.B4f): usulan baru dari tinjauan, dan baris riwayat untuk memori hasil ekstraksi."""
    from store import db

    db.execute(
        "UPDATE learning_proposals SET message_id = ? WHERE id > ? AND conversation_id IS ? AND message_id IS NULL",
        (message_id, after_id, conversation_id),
    )
    import json

    for memory in extracted:
        if not isinstance(memory, dict) or not memory.get("id") or memory.get("duplicate"):
            continue
        db.execute(
            "INSERT INTO learning_proposals (kind, trigger_kind, payload, conversation_id, status, decided_at, result, message_id) VALUES ('memory', 'extraction', ?, ?, 'approved', ?, ?, ?)",
            (json.dumps({"content": str(memory.get("content") or "")[:400]}, ensure_ascii=False), conversation_id, db.now_iso(), json.dumps({"memory_id": memory["id"], "auto": True}), message_id),
        )


def run(message: str, answer: str, trace: list[tuple[str, bool]], history: list[dict], conversation_id: Optional[str], message_id: Optional[str] = None) -> None:
    """Tinjauan belajar lalu ekstraksi memori (bila dinyalakan). Sinkron; dipakai thread latar dan tes."""
    import learning
    import memory_extract

    after_id = _last_proposal_id() if message_id else 0
    extracted: list[dict] = []
    try:
        if learning.enabled():
            learning.review_after_turn(message, answer, trace, history, conversation_id)
    except Exception as exc:  # noqa: BLE001
        logger.warning("tinjauan belajar dilewati: %s", type(exc).__name__)
    try:
        if memory_extract.enabled():
            extracted = memory_extract.extract_and_store(message, answer, conversation_id=conversation_id, source_kind=learning.untrusted_source([name for name, _ in trace or []])) or []
    except Exception as exc:  # noqa: BLE001
        logger.warning("ekstraksi memori dilewati: %s", type(exc).__name__)
    if message_id:
        try:
            _link_to_message(message_id, conversation_id, after_id, extracted)
        except Exception as exc:  # noqa: BLE001
            logger.warning("hasil belajar tidak ditautkan ke pesan: %s", type(exc).__name__)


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
    message_id: Optional[str] = None,
) -> Optional[threading.Thread]:
    """Jadwalkan pembelajaran di thread latar bila giliran layak; None bila tidak. Tidak menunggu hasil dan tidak pernah melempar."""
    if not eligible(owner_turn=owner_turn, incognito=incognito, save_failed=save_failed, side_chat=side_chat):
        return None
    if _paused():
        return None  # henti darurat (22.6-b): belajar latar diam
    work = runner or run
    thread = threading.Thread(
        target=lambda: work(message, answer, list(trace or []), list(history or []), conversation_id, **({"message_id": message_id} if message_id else {})),
        name=f"learn-{str(conversation_id)[:8]}",
        daemon=True,
    )
    thread.start()
    return thread


LEARNING_TAIL_SECONDS = 6.0  # batas tunggu hasil belajar di ekor stream; lewat itu klien menarik `learned` dari active-path


async def update_frame(thread: Optional[threading.Thread], message_id: Optional[str], seconds: float = LEARNING_TAIL_SECONDS) -> Optional[dict[str, Any]]:
    """Frame ``learning_update`` (14b.B4f/N14b-4) bila thread belajar selesai dalam ``seconds``; ``None`` bila tidak ada giliran belajar atau belum selesai.

    ``items`` memakai bentuk ``learned`` di active-path. Giliran yang tidak menghasilkan apa pun tidak mengirim frame (urutan frame giliran biasa tidak berubah);
    klien tetap punya polling cadangan. Tidak pernah melempar.
    """
    if thread is None or not message_id:
        return None
    import asyncio

    try:
        await asyncio.to_thread(thread.join, seconds)
        if thread.is_alive():
            return None
        import learning

        items = (await asyncio.to_thread(learning.learned_for_messages, [message_id])).get(message_id, [])
    except Exception as exc:  # noqa: BLE001
        logger.warning("frame learning_update dilewati: %s", type(exc).__name__)
        return None
    if not items:
        return None
    return {"type": "learning_update", "message_id": message_id, "items": items}


__all__ = ["LEARNING_TAIL_SECONDS", "eligible", "last_owner_message", "run", "schedule", "update_frame"]
