"""Satu pintu pembelajaran setelah giliran selesai (Fase 21.5, A2 + A3).

Dulu `stream_response` memanggil tinjauan belajar dan ekstraksi memori sendiri-sendiri, sedangkan jalur resume (setelah kartu/`ask_user_question`) tidak
memanggil apa pun (AB-07-03), dan ekstraksi di-await sehingga memperlambat penutupan stream. Sekarang kedua jalur memanggil ``schedule``: pekerjaan
berjalan di thread latar, tidak pernah melempar, dan tunduk pada invarian yang sama (hanya giliran pemilik, bukan incognito; side chat non-incognito ikut belajar sesuai ADR D-9).

31e.9b: tinjauan belajar per SESI. Giliran yang layak diantrekan di ``app_settings`` (tahan tutup aplikasi) dan ditinjau setelah chat diam 10 menit, saat chat lain
dibuka, atau sebelum kompaksi. Antrean dihapus setelah model menjawab: mati di tengah panggilan = diulang, sudah dijawab = tidak diulang.
Chat, side chat, atau pesan yang dihapus langsung keluar dari antrean lewat pemicu (migrasi 0095); belajar yang dimatikan mengosongkannya.
"""

from __future__ import annotations

import json
import logging
import threading
import time
from typing import Any, Callable, Optional

import agent_memory
from secret_redaction import redact_secrets
from store import db

logger = logging.getLogger(__name__)

QUEUE_KEY = "learning_queued_turns"
IDLE_SECONDS = 600
MAX_QUEUED = 100
TURNS_PER_CALL = 8
MAX_STORED_CHARS = 6000
_flush_lock = threading.Lock()


def _paused() -> bool:
    try:
        from store import app_settings

        return app_settings.automation_paused()
    except Exception:  # noqa: BLE001 - belajar tidak boleh menggagalkan giliran
        return False


def last_owner_message(conversation_id: Optional[str], *, side_chat_id: Optional[str] = None) -> str:
    """Pesan pemilik terakhir di percakapan (atau di tab side chat jika ``side_chat_id`` diset); '' bila tidak ada."""
    if not conversation_id:
        return ""
    try:
        from store import db

        if side_chat_id:
            import side_chat

            tab = side_chat.get_tab(conversation_id, side_chat_id)
            for item in reversed(side_chat.tab_history(tab)):
                if item.get("role") == "user":
                    return str(item.get("text") or "")
            return ""
        row = db.row(
            "SELECT content FROM messages WHERE conversation_id = ? AND role = 'user' AND origin = 'owner' ORDER BY created_at DESC LIMIT 1",
            (conversation_id,),
        )
        return str(row["content"] or "") if row else ""
    except Exception:  # noqa: BLE001
        return ""


def eligible(*, owner_turn: bool, incognito: bool, save_failed: bool, side_chat: bool = False) -> bool:
    """I1 (asal pemilik), I2 (bukan incognito; side chat non-incognito tetap belajar per D-9), dan jawaban harus tersimpan."""
    del side_chat
    return bool(owner_turn) and not incognito and not save_failed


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


def queued() -> list[dict[str, Any]]:
    """Giliran yang menunggu ditinjau, urut waktu."""
    try:
        value = json.loads(db.scalar("SELECT value FROM app_settings WHERE key = ?", (QUEUE_KEY,)) or "[]")
    except ValueError:
        return []
    return value if isinstance(value, list) else []


def _write(entries: list[dict[str, Any]]) -> None:
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (QUEUE_KEY, json.dumps(entries, ensure_ascii=False), db.now_iso()),
    )


def _remove(ids: set[str]) -> None:
    with db.transaction():
        _write([entry for entry in queued() if entry["id"] not in ids])


def clear() -> None:
    db.execute("DELETE FROM app_settings WHERE key = ?", (QUEUE_KEY,))


def _gone(entry: dict) -> bool:
    """Chat, tab side chat, atau jawabannya sudah dihapus."""
    if entry["c"] and not db.scalar("SELECT 1 FROM conversations WHERE id = ?", (entry["c"],)):
        return True
    if entry["tab"] and not db.scalar("SELECT 1 FROM side_chats WHERE id = ?", (entry["tab"],)):
        return True
    return bool(entry["message_id"] and not entry["side"] and not db.scalar("SELECT 1 FROM messages WHERE id = ?", (entry["message_id"],)))


def _scope(conversation_id: Optional[str]) -> Optional[list[str]]:
    scope = agent_memory.scope_of(conversation_id)
    return list(scope) if scope else None


def enqueue(
    message: str,
    answer: str,
    trace: list[tuple[str, bool]],
    history: list[dict],
    conversation_id: Optional[str],
    *,
    message_id: Optional[str] = None,
    tainted_by: Optional[str] = None,
    external: bool = False,
    side_chat: bool = False,
    tab: Optional[str] = None,
) -> None:
    """Antrekan satu giliran bila layak ditinjau. Tanda sumber luar dicatat per giliran, sekarang, selagi konteksnya ada."""
    import learning
    import run_context

    trigger = learning.trigger_for(message, trace, history, conversation_id)
    if trigger is None:
        return
    entry = {
        "id": db.new_id(), "c": conversation_id, "side": side_chat, "tab": tab, "scope": _scope(conversation_id), "at": time.time(), "message_id": message_id, "trigger": trigger,
        "message": redact_secrets(message or "")[:MAX_STORED_CHARS], "answer": redact_secrets(answer or "")[:MAX_STORED_CHARS], "trace": [list(step) for step in (trace or [])[:40]],
        "history": [{"role": turn.get("role"), "text": redact_secrets(str(turn.get("text") or ""))[:600]} for turn in (history or [])[-2:] if isinstance(turn, dict)],
        "tainted_by": tainted_by or run_context.tainted_by(), "external": external or bool(run_context.turn_taint()),
    }
    with db.transaction():
        if _gone(entry):  # dihapus sementara jawabannya selesai: pemicu sudah lewat, jangan dimasukkan lagi
            return
        _write([*queued(), entry][-MAX_QUEUED:])  # ponytail: antrean penuh membuang yang terlama; naikkan bila terbukti kurang


def _due(entries: list[dict], idle_seconds: Optional[float] = IDLE_SECONDS, conversation_id: Optional[str] = None, except_conversation: Optional[str] = None) -> list[dict]:
    if conversation_id is not None:
        return [e for e in entries if e["c"] == conversation_id]
    if except_conversation is not None:
        return [e for e in entries if e["c"] != except_conversation]
    newest = {(e["c"], e["side"]): e["at"] for e in entries}
    limit = time.time() - (idle_seconds or 0)
    return [e for e in entries if newest[(e["c"], e["side"])] <= limit]


def _stale(entry: dict) -> bool:
    """Dihapus, atau chat pindah Team/Bot: bahan itu tidak dipelajari."""
    return _gone(entry) or _scope(entry["c"]) != entry["scope"]


def flush(*, idle_seconds: Optional[float] = IDLE_SECONDS, conversation_id: Optional[str] = None, except_conversation: Optional[str] = None) -> None:
    """Tinjau sesi yang jatuh tempo: satu panggilan per sesi dan tanda sumber luar, sehingga isi web tidak pernah sekalimat dengan giliran bersih."""
    if _paused() or not _flush_lock.acquire(blocking=False):
        return
    try:
        import learning

        due = _due(queued(), idle_seconds, conversation_id, except_conversation)
        if not due:
            return
        dropped = due if not learning.enabled() else [e for e in due if _stale(e)]
        _remove({e["id"] for e in dropped})
        groups: dict[tuple, list[dict]] = {}
        for entry in due:
            if entry not in dropped:
                kind = learning.untrusted_source([name for name, _ in entry["trace"]], tainted_by=entry["tainted_by"])
                groups.setdefault((entry["c"], entry["side"], kind, entry["external"]), []).append(entry)
        for group in groups.values():
            for start in range(0, len(group), TURNS_PER_CALL):
                waiting = {e["id"] for e in queued()}  # dihapus selagi sesi lain ditinjau = tidak dikirim
                chunk = [e for e in group[start : start + TURNS_PER_CALL] if e["id"] in waiting]
                if not chunk:
                    continue
                ids = {e["id"] for e in chunk}
                after_id = _last_proposal_id()
                learning.review_turns(chunk, chunk[0]["c"], on_answer=lambda ids=ids: _remove(ids))
                _remove(ids)  # dilewati atau galat: tidak diulang, seperti tinjauan per giliran dulu
                if chunk[-1]["message_id"]:
                    _link_to_message(chunk[-1]["message_id"], chunk[-1]["c"], after_id, [])
    except Exception as exc:  # noqa: BLE001 - belajar latar tidak boleh menjatuhkan aplikasi
        logger.warning("belajar per sesi dilewati: %s", type(exc).__name__)
    finally:
        _flush_lock.release()


def flush_soon(**which: Any) -> Optional[threading.Thread]:
    """``flush`` di thread latar, hanya bila ada yang jatuh tempo. Tidak pernah melempar."""
    try:
        if not _due(queued(), **which):
            return None
    except Exception as exc:  # noqa: BLE001
        logger.warning("antrean belajar tidak terbaca: %s", type(exc).__name__)
        return None
    thread = threading.Thread(target=flush, kwargs=which, name="learn-session", daemon=True)
    thread.start()
    return thread


def run(
    message: str,
    answer: str,
    trace: list[tuple[str, bool]],
    history: list[dict],
    conversation_id: Optional[str],
    message_id: Optional[str] = None,
    tainted_by: Optional[str] = None,
    external: bool = False,
    side_chat: bool = False,
    tab: Optional[str] = None,
) -> None:
    """Antrekan giliran untuk tinjauan sesi, lalu ekstraksi memori (bila dinyalakan). Sinkron; dipakai thread latar dan tes."""
    import learning
    import memory_extract

    after_id = _last_proposal_id() if message_id else 0
    extracted: list[dict] = []
    try:
        enqueue(message, answer, trace, history, conversation_id, message_id=message_id, tainted_by=tainted_by, external=external, side_chat=side_chat, tab=tab)
    except Exception as exc:  # noqa: BLE001
        logger.warning("giliran tidak diantrekan untuk belajar: %s", type(exc).__name__)
    try:
        if memory_extract.enabled():
            source_kind = learning.untrusted_source([name for name, _ in trace or []], tainted_by=tainted_by)
            extracted = memory_extract.extract_and_store(message, answer, conversation_id=conversation_id, source_kind=source_kind) or []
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
    tainted_by: Optional[str] = None,
) -> Optional[threading.Thread]:
    """Jadwalkan pembelajaran di thread latar bila giliran layak; None bila tidak. Tidak menunggu hasil dan tidak pernah melempar."""
    if not eligible(owner_turn=owner_turn, incognito=incognito, save_failed=save_failed, side_chat=side_chat):
        return None
    if _paused():
        return None  # henti darurat (22.6-b): belajar latar diam
    import run_context

    effective_taint = tainted_by or run_context.tainted_by()
    work = runner or run
    kwargs: dict[str, Any] = {}
    if message_id:
        kwargs["message_id"] = message_id
    if effective_taint and work is run:
        kwargs["tainted_by"] = effective_taint
    if work is run and run_context.turn_taint():
        kwargs["external"] = True  # 31e.9b: dibaca di sini karena thread latar tidak membawa konteks giliran
    if side_chat and work is run:
        kwargs["side_chat"] = True
        kwargs["tab"] = run_context.current().side_chat_id
    thread = threading.Thread(
        target=lambda: work(message, answer, list(trace or []), list(history or []), conversation_id, **kwargs),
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


__all__ = ["IDLE_SECONDS", "LEARNING_TAIL_SECONDS", "eligible", "enqueue", "flush", "flush_soon", "last_owner_message", "queued", "run", "schedule", "update_frame"]
