"""Kompaksi otomatis sebelum giliran (31c.2, ADR 31c §2.2): pemicu, batas waktu, dan event. Ringkasannya tetap ``compaction.compact_conversation``."""

from __future__ import annotations

import asyncio
import logging
import threading
from typing import Any, Callable, Optional, Sequence

import compaction
import context_manager
import context_usage
import conversation_summary
import memory_extract
from conversations import get_or_create_conversation, get_recent_messages, set_compact_upto
from store import audit, db

logger = logging.getLogger(__name__)

TRIGGER_RATIO = 0.80
TIMEOUT_SECONDS = 20.0
COMPACTED_MESSAGE = "Earlier messages were summarized to fit this model."
FAILED_MESSAGE = "Couldn't summarize earlier messages. This reply may miss some of them."
_SUMMARY_FIELDS = ("running_summary", "summary_upto", "summary_leaf_id", "compact_upto")


def _triggered(conversation: dict, history: list, sent: int, summary: Optional[str], models: Sequence[str]) -> bool:
    # B: ada pesan yang jatuh dari jendela dan belum tercakup ringkasan
    covered = str(conversation.get("summary_upto") or "") if summary else ""
    if any(str(turn.get("created_at") or "") > covered for turn in history[: len(history) - sent]):
        return True
    # A: perkiraan total >= 80% jendela terkecil yang diketahui di rantai
    windows = [window for window in map(context_manager._window, models) if window]
    if not windows:
        return False
    # hanya riwayat yang bisa dikecilkan: overhead prompt/tool/instruksi sendiri tidak boleh memicu tiap giliran (31c.10, A2)
    older = [t for t in history[: -compaction.KEEP_LAST] if str(t.get("created_at") or "") > covered]
    if sum(conversation_summary.estimate_tokens(str(t.get("text") or "")) for t in older) < conversation_summary.MIN_TOKENS_TO_SUMMARIZE:
        return False
    rows = [{"id": t.get("id"), "role": t.get("role"), "content": t.get("text"), "created_at": t.get("created_at")} for t in history]
    used = context_usage.usage({**conversation, "running_summary": summary}, rows)["used_tokens"]
    return used >= min(windows) * TRIGGER_RATIO


def _waiting_card_cut(conversation_id: str, history: list) -> Optional[str]:
    """``created_at`` pesan pengguna yang kartunya masih menunggu; batas kompaksi harus berhenti sebelum pesan itu."""
    pending = db.row("SELECT created_at FROM pending_tool_calls WHERE conversation_id = ? AND side_chat_id IS NULL", (conversation_id,))
    if pending is None:
        return None
    asked = [str(t["created_at"]) for t in history if t.get("role") == "user" and t.get("created_at") and str(t["created_at"]) <= pending["created_at"]]
    return max(asked, default="")  # tidak ketemu: tidak ada pesan yang aman dipadatkan


def _with_older(conversation_id: str, turns: list) -> list:
    """Riwayat giliran hanya pesan-pesan terbaru: yang lebih lama harus ikut diringkas sebelum batas boleh melewatinya (31c.10, A4)."""
    if not turns:
        return turns
    first = str(turns[0].get("created_at") or "")
    stored = get_recent_messages(conversation_id, conversation_summary.ALL_MESSAGES)
    return [m for m in stored if str(m.get("created_at") or "") < first] + turns


async def run(
    conversation: dict,
    history: list,
    *,
    sent: int,
    summary: Optional[str],
    models: Sequence[str],
    save_fn: Callable[..., None],
    generate_fn: Callable[[str], Optional[str]],
) -> Optional[dict[str, Any]]:
    """Padatkan bila perlu. Mengembalikan frame SSE (berhasil atau gagal) atau None; ``conversation`` diperbarui di tempat bila berhasil."""
    if not conversation_summary.enabled():
        return None
    lock = threading.Lock()
    state = {"abandoned": False, "committed": False}

    def commit(conversation_id: str, upto: str) -> None:
        with lock:
            if not state["abandoned"]:
                set_compact_upto(conversation_id, upto)
                state["committed"] = True

    def work() -> Optional[dict[str, Any]]:
        if conversation_summary.backing_off(conversation["id"], history) or not _triggered(conversation, history, sent, summary, models):
            return None
        conversation_id = conversation["id"]
        cut = _waiting_card_cut(conversation_id, history)
        turns = history if cut is None else [t for t in history if str(t.get("created_at") or "") < cut]
        return compaction.compact_conversation(
            conversation,
            None,
            fetch_fn=lambda cid, _limit: _with_older(cid, turns),  # jalur giliran ini (juga edit/regenerate) plus yang lebih lama
            save_fn=save_fn,
            set_compact_fn=commit,
            generate_fn=lambda prompt: None if state["abandoned"] else generate_fn(prompt),
            flush_fn=(lambda pending: len(memory_extract.extract_from_turns(pending, conversation_id=conversation_id))) if memory_extract.enabled() else None,
        )

    try:
        result = await asyncio.wait_for(asyncio.to_thread(work), TIMEOUT_SECONDS)
    except Exception as exc:  # noqa: BLE001 - kompaksi gagal tidak boleh menggagalkan giliran
        logger.warning("kompaksi otomatis gagal: %s", type(exc).__name__)
        result = {"compacted": False, "reason": "timeout" if isinstance(exc, asyncio.TimeoutError) else "error"}
    finally:
        with lock:  # thread yang masih berjalan (batas waktu/stop) tidak boleh menggeser batas belakangan
            state["abandoned"] = True
    if result is not None and result.get("reason") in ("timeout", "error"):
        conversation_summary.note_failure(conversation["id"], history)
    if state["committed"]:
        result = result if result.get("compacted") else {"compacted": True}
    if result is None or result.get("reason") in ("nothing_to_compact", "summary_disabled"):
        return None

    count = result.get("messages_summarized") or 0
    await asyncio.to_thread(
        audit.record_quietly, "conversation:compact", "admin", "approved",
        summary="kompaksi otomatis", detail={"conversation_id": conversation["id"], "compacted": result["compacted"], "reason": result.get("reason"), "messages": count}, actor="system",
    )
    if result["compacted"]:
        fresh = await asyncio.to_thread(get_or_create_conversation, conversation["id"])
        conversation.update({key: fresh[key] for key in _SUMMARY_FIELDS if key in fresh})
    return {
        "type": "context_compaction",
        "status": "compacted" if result["compacted"] else "failed",
        "messages": count,
        "message": COMPACTED_MESSAGE if result["compacted"] else FAILED_MESSAGE,
    }
