"""
pending_expiry.py

14c-4 (AS-44): izin yang lewat masa berlaku ditutup sendiri, bukan menunggu pengguna menjawab.

``expire_pending`` adalah SATU fungsi untuk satu baris ``pending_tool_calls`` (Fase 23 memakainya lagi dan menambah jawaban "deny" ke CLI).
Idempoten: baris diklaim lewat ``pending_tool_calls.claim_pending_tool_call`` (lease), lalu difinalisasi dengan pesan "not run";
pemeriksa kedua yang bertabrakan mendapat ``ResumeInProgress`` atau baris sudah hilang, dan tidak melakukan apa-apa.
``expire_overdue`` menyapu semua baris dan dipanggil tiap ``INTERVAL_SECONDS`` oleh ``expiry_loop`` (main.py).
"""

from __future__ import annotations

import asyncio
import logging
import time
from typing import Any, Awaitable, Callable, Optional

import pending_tool_calls
import tools_local
from store import db
from store import jobs as job_store

logger = logging.getLogger(__name__)

INTERVAL_SECONDS = 30.0
EXPIRED_TEXT = "Expired. The action was not run."
CHANNEL_TELEGRAM = "telegram"

# Pengirim tambahan kanal tanpa antrean notifikasi (WhatsApp): (conversation_id, teks) -> None. Didaftarkan ``expiry_loop`` (dari main.py).
Sender = Callable[[str, str], Awaitable[None]]
_sender: Optional[tuple[Sender, asyncio.AbstractEventLoop]] = None


def _approval_of(state: Any) -> Optional[dict]:
    """Kartu izin pada state yang jeda, atau None bila baris ini bukan jeda izin (mis. ask_user_question biasa, propose_plan)."""
    approval = state.get("approval") if isinstance(state, dict) else None
    if not isinstance(approval, dict) or not approval.get("tool") or approval.get("tool") == "propose_plan":
        return None
    return approval


def _expired_activity(state: dict, approval: dict) -> Optional[list]:
    """``tool_activity`` dari state dengan panggilan yang menunggu izin ditandai ``approval_expired`` (baris "Expired" di chat)."""
    items = []
    for item in state.get("tool_activity") or []:
        if isinstance(item, dict) and approval.get("call_id") and item.get("id") == approval["call_id"] and item.get("status") == "waiting_approval":
            item = {**item, "status": "error", "error_code": "approval_expired",
                    "approval": {"decision": "deny", "answered_at": int(time.time() * 1000)}}
        items.append(item)
    return items or None


def expire_pending(row: dict) -> Optional[dict]:
    """Tutup satu izin yang kedaluwarsa. Mengembalikan ``{pending_id, conversation_id, origin, summary}``, atau None bila tidak ada yang dikerjakan
    (belum kedaluwarsa, bukan jeda izin, sedang dijawab pengguna, atau sudah diselesaikan pemeriksa lain)."""
    state = row.get("state")
    approval = _approval_of(state)
    if approval is None or not tools_local._approval_expired(approval):
        return None
    pending_id, conversation_id, side_chat_id = row["id"], row["conversation_id"], row.get("side_chat_id")
    side_kwargs = {"side_chat_id": side_chat_id} if side_chat_id is not None else {}
    try:
        claimed = pending_tool_calls.claim_pending_tool_call(pending_id, conversation_id=conversation_id, **side_kwargs)
    except pending_tool_calls.ResumeInProgress:
        return None
    if not claimed or not claimed.get("attempt_id"):
        return None
    attempt_id = claimed["attempt_id"]
    tools_local.run_approval(approval, True)  # hanya mencatat audit "denied: timeout"; tool tidak dijalankan karena sudah kedaluwarsa
    message = {
        "content": EXPIRED_TEXT, "route": "approval_expired", "model": state.get("model"),
        "tool_activity": _expired_activity(state, approval), "parent_id": state.get("tree_parent_id"),
    }
    receipt = {"conversation_id": conversation_id, "route": "approval_expired", "message": EXPIRED_TEXT, "save_failed": False}
    try:
        done = pending_tool_calls.finalize_pending_tool_call(
            conversation_id, pending_id, attempt_id, state.get("tree_expected_leaf_id"), message, receipt,
            unread=False, **side_kwargs)  # bukan jawaban baru: tanpa titik oranye di sidebar
    except Exception as exc:  # noqa: BLE001 - satu baris gagal tidak boleh menghentikan penyapuan
        logger.warning("izin kedaluwarsa gagal ditutup (%s)", type(exc).__name__)
        done = {"outcome": "error"}
    if done.get("outcome") != "finalized":
        pending_tool_calls.release_pending_tool_call(conversation_id, pending_id, attempt_id)
        if done.get("outcome") == "stale":  # cabang percakapan sudah berpindah: kartu ini tidak bisa dijawab lagi
            pending_tool_calls.delete_pending_tool_call(pending_id)
        return None
    origin = db.scalar("SELECT origin_channel FROM conversations WHERE id = ?", (conversation_id,)) or "desktop"
    summary = str(approval.get("summary") or approval.get("tool") or "")[:200]
    if side_chat_id is None:  # D-1/D-11: kartu side chat tidak pernah bocor ke Telegram/WhatsApp
        _notify(pending_id, origin, summary, conversation_id)
        _send_whatsapp(conversation_id, origin, summary)  # satu-satunya tempat pesan kanal dikirim: penyapu dan pembacaan sama-sama lewat sini, hanya pemenang lease yang sampai
    else:
        job_store.add_notification("desktop", "approval_expired", "Approval expired", f"{EXPIRED_TEXT} {summary}".strip(), dedupe_key=f"approval_expired:{pending_id}", conversation_id=conversation_id)
    return {"pending_id": pending_id, "conversation_id": conversation_id, "side_chat_id": side_chat_id, "origin": origin, "summary": summary}


def _notify(pending_id: str, origin: str, summary: str, conversation_id: str) -> None:
    """Notifikasi desktop (stream yang sudah ada) selalu; Telegram lewat antrean pengirimnya. ``dedupe_key`` menjaga satu kali per izin."""
    body = f"{EXPIRED_TEXT} {summary}".strip()
    key = f"approval_expired:{pending_id}"
    channels = ["desktop"] + ([CHANNEL_TELEGRAM] if origin == CHANNEL_TELEGRAM else [])
    for channel in channels:
        job_store.add_notification(channel, "approval_expired", "Approval expired", body, dedupe_key=key, conversation_id=conversation_id)


def _send_whatsapp(conversation_id: str, origin: str, summary: str) -> None:
    """Pesan "not run" ke WhatsApp bila percakapan berasal dari sana. Dipanggil dari thread; pengirim berjalan di loop utama."""
    if _sender is None or origin != "whatsapp":
        return
    send, loop = _sender
    try:
        asyncio.run_coroutine_threadsafe(send(conversation_id, f"{EXPIRED_TEXT} {summary}".strip()), loop)
    except Exception as exc:  # noqa: BLE001 - gagal kirim tidak membatalkan penutupan izin
        logger.warning("pesan izin kedaluwarsa gagal dikirim (%s)", type(exc).__name__)


def expire_overdue() -> list[dict]:
    """Sapu semua baris jeda; kembalikan yang baru saja ditutup."""
    out = []
    for row in db.rows("SELECT id, conversation_id, side_chat_id, state, status FROM pending_tool_calls"):
        try:
            result = expire_pending(row)
        except Exception as exc:  # noqa: BLE001
            logger.warning("penyapu izin dilewati (%s)", type(exc).__name__)
            continue
        if result:
            out.append(result)
    return out


async def expiry_loop(send: Optional[Sender] = None, *, interval: float = INTERVAL_SECONDS) -> None:
    """Penyapu latar tiap ``interval`` detik. ``send`` mengirim teks ke kanal WhatsApp bila percakapan berasal dari sana (juga untuk izin yang ditutup saat dibaca)."""
    global _sender
    _sender = (send, asyncio.get_running_loop()) if send is not None else None
    while True:
        await asyncio.sleep(interval)
        try:
            await asyncio.to_thread(expire_overdue)
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # noqa: BLE001 - tidak boleh menjatuhkan aplikasi
            logger.warning("penyapu izin gagal: %s", type(exc).__name__)
