"""Fase 34.2 🔒: usulan `send_to_main`, antrean, dan kartu "From side chat" (KS-2, KS-3, D-6, D-7, D-10, D-12).

Agent side atau tombol manual hanya MEMBUAT usulan (`side_proposals`, status `proposed`). Satu baris pun tidak masuk ke tabel `messages` main
sebelum pemilik menekan Send. Bila main sedang berjalan atau menunggu kartu, Send berstatus `queued` dan server menyisipkan kartu setelah Run main
selesai (atau saat startup). Penyisipan = satu transaksi: baris `messages` (role `user`, kolom `side_card`) + status `sent` (tepat-sekali, FIFO).
Semua batas D-7 divalidasi ulang di sini; daftar berkas selalu dihitung server dari checkpoint tab.
"""

from __future__ import annotations

import json
import logging
import re
from pathlib import Path
from typing import Any, Optional

import side_chat
from api_errors import api_error
from fastapi import HTTPException
from side_chat import MAX_TITLE_CHARS, MAX_TURN_CHARS
from store import db

logger = logging.getLogger(__name__)

MAX_FILES = 50
MAX_OPEN_PROPOSALS = 20  # usulan `proposed` per tab; mencegah agent membanjiri pratinjau
_ABS_RE = re.compile(r"^([A-Za-z]:|[\\/])")
_CARD_TAG_RE = re.compile(r"<(\s*/?\s*side_chat_card)", re.IGNORECASE)


# --- validasi D-7 ---------------------------------------------------------------------------------------------------

def check_title(title: object) -> str:
    text = " ".join(str(title or "").split())
    if not text or len(text) > MAX_TITLE_CHARS:
        raise api_error(422, "invalid_proposal", "Title must be 1-%d characters." % MAX_TITLE_CHARS)
    return text


def check_content(content: object) -> str:
    text = str(content or "").strip()
    if not text or len(text) > MAX_TURN_CHARS:
        raise api_error(422, "invalid_proposal", "Content must be 1-%d characters." % MAX_TURN_CHARS)
    return text


def check_rel_path(path: object) -> str:
    """Path relatif tanpa `..`, tanpa drive/akar, tanpa NUL. ValueError-setara 422 bila tidak aman."""
    text = str(path or "").replace("\\", "/").strip()
    if not text or "\x00" in text or _ABS_RE.match(text) or any(part == ".." for part in text.split("/")):
        raise api_error(422, "invalid_proposal", "File paths must be relative and stay inside the work folder.")
    return text


def tab_files(conversation_id: str, side_chat_id: str) -> tuple[list[str], int]:
    """Berkas yang diubah tab ini (dari checkpoint, relatif ke folder kerja), maks 50, plus sisa `+N more`."""
    from store import chat_data

    folder = chat_data.get_work_folder(conversation_id)
    if not folder:
        return [], 0
    root = Path(folder).resolve()
    out: list[str] = []
    for row in db.rows("SELECT path, MIN(id) AS first FROM checkpoints WHERE side_chat_id = ? GROUP BY path ORDER BY first LIMIT 2000", (side_chat_id,)):
        try:
            rel = Path(row["path"]).resolve().relative_to(root).as_posix()
            out.append(check_rel_path(rel))
        except (ValueError, OSError, HTTPException):
            continue  # di luar folder kerja atau tak aman: tidak ditampilkan
    return out[:MAX_FILES], max(0, len(out) - MAX_FILES)


def tab_source_kind(tab: dict, tainted_by: Optional[str] = None) -> Optional[str]:
    """`web`/`browser`/... bila tab memakai sumber luar (nama tool di aktivitas, daftar sumber, atau taint Run); None bila bersih."""
    import learning

    names: list[str] = []
    has_sources = False
    raw = tab.get("messages")
    items = json.loads(raw) if isinstance(raw, str) else raw
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict):
            continue
        has_sources = has_sources or bool(item.get("sources"))
        names.extend(str(a.get("name") or a.get("tool") or "") for a in (item.get("tool_activity") or []) if isinstance(a, dict))
    return learning.untrusted_source(names, tainted_by=tainted_by) or ("web" if has_sources else None)


# --- baca ------------------------------------------------------------------------------------------------------------

def _public(row: Optional[dict]) -> Optional[dict]:
    if row is None:
        return None
    out = dict(row)
    out["files"] = json.loads(out.get("files") or "[]")
    return out


def _owned(conversation_id: str, side_chat_id: str, proposal_id: str) -> dict:
    """Usulan milik tab ini DAN tab milik percakapan ini (anti-IDOR); selain itu 404 tanpa membocorkan keberadaan."""
    if side_chat.get_tab(conversation_id, side_chat_id) is not None:
        row = db.row(
            "SELECT * FROM side_proposals WHERE id = ? AND side_chat_id = ? AND conversation_id = ?",
            (proposal_id, side_chat_id, conversation_id),
        )
        if row is not None:
            return _public(row)  # type: ignore[return-value]
    raise api_error(404, "proposal_not_found", "Proposal not found.")


def list_for_tab(conversation_id: str, side_chat_id: str) -> list[dict]:
    if side_chat.get_tab(conversation_id, side_chat_id) is None:
        raise api_error(404, "side_chat_not_found", "Side chat not found.")
    rows = db.rows(
        "SELECT * FROM side_proposals WHERE side_chat_id = ? AND conversation_id = ? AND status IN ('proposed', 'queued') ORDER BY created_at, rowid",
        (side_chat_id, conversation_id),
    )
    return [_public(row) for row in rows]  # type: ignore[misc]


def list_queue(conversation_id: str) -> list[dict]:
    """Antrean main (FIFO). Memicu flush dulu: jaring pengaman bila Run main selesai tanpa melewati hook."""
    flush_queue(conversation_id)
    rows = db.rows("SELECT * FROM side_proposals WHERE conversation_id = ? AND status = 'queued' ORDER BY queued_at, rowid", (conversation_id,))
    return [_public(row) for row in rows]  # type: ignore[misc]


# --- tulis -----------------------------------------------------------------------------------------------------------

def create_proposal(conversation_id: str, side_chat_id: str, title: object, content: object, *, origin: str = "tool", tainted_by: Optional[str] = None) -> dict:
    tab = side_chat.get_tab(conversation_id, side_chat_id)
    if tab is None:
        raise api_error(404, "side_chat_not_found", "Side chat not found.")
    title_text, content_text = check_title(title), check_content(content)
    with db.transaction():
        if (db.scalar("SELECT COUNT(*) FROM side_proposals WHERE side_chat_id = ? AND status = 'proposed'", (side_chat_id,)) or 0) >= MAX_OPEN_PROPOSALS:
            raise api_error(409, "too_many_proposals", "Decide the open proposals first.")
        files, more = tab_files(conversation_id, side_chat_id)
        row = db.row(
            "INSERT INTO side_proposals (id, side_chat_id, conversation_id, title, content, files, files_more, source_kind, origin, status, created_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'proposed', ?) RETURNING *",
            (db.new_id(), side_chat_id, conversation_id, title_text, content_text, db.dumps(files), more, tab_source_kind(tab, tainted_by), origin, db.now_iso()),
        )
    return _public(row)  # type: ignore[return-value]


def _apply_edits(proposal: dict, title: object, content: object, files: Optional[list]) -> dict:
    """Suntingan pemilik pada pratinjau. Berkas hanya boleh MENGURANGI daftar server (bukan menambah dari input klien)."""
    edits: dict[str, Any] = {}
    if title is not None:
        edits["title"] = check_title(title)
    if content is not None:
        edits["content"] = check_content(content)
    if files is not None:
        if not isinstance(files, list) or len(files) > MAX_FILES:
            raise api_error(422, "invalid_proposal", "At most %d files." % MAX_FILES)
        wanted = {check_rel_path(item) for item in files}
        kept = [item for item in proposal["files"] if item in wanted]
        edits["files"] = db.dumps(kept)
        edits["files_more"] = proposal["files_more"] if len(kept) == len(proposal["files"]) else 0
    return edits


def _save_edits(proposal_id: str, status: str, edits: dict) -> None:
    if edits:
        sets = ", ".join(f"{column} = ?" for column in edits)  # nama kolom dari kamus tetap di atas, bukan input klien
        db.execute(f"UPDATE side_proposals SET {sets} WHERE id = ? AND status = ?", (*edits.values(), proposal_id, status))


def main_busy(conversation_id: str) -> bool:
    """Run main aktif, atau main menunggu kartu izin / ask_user (pending_tool_calls main). Side chat tidak dihitung."""
    import run_manager

    return run_manager.manager.active_for(conversation_id) or bool(
        db.scalar("SELECT 1 FROM pending_tool_calls WHERE conversation_id = ? AND side_chat_id IS NULL", (conversation_id,))
    )


def decide_send(conversation_id: str, side_chat_id: str, proposal_id: str, *, title: object = None, content: object = None, files: Optional[list] = None) -> dict:
    """Send: kartu langsung bila main bebas, selain itu `queued`. Hanya dari `proposed` (sekali-putus)."""
    tab = side_chat.get_tab(conversation_id, side_chat_id)
    with db.transaction():
        proposal = _owned(conversation_id, side_chat_id, proposal_id)
        if proposal["status"] != "proposed":
            raise api_error(409, "proposal_already_decided", "This proposal was already decided.")
        _save_edits(proposal_id, "proposed", _apply_edits(proposal, title, content, files))
        kind = proposal.get("source_kind") or (tab_source_kind(tab) if tab else None)
        db.execute("UPDATE side_proposals SET source_kind = ? WHERE id = ?", (kind, proposal_id))
        if main_busy(conversation_id):
            db.execute("UPDATE side_proposals SET status = 'queued', queued_at = ? WHERE id = ? AND status = 'proposed'", (db.now_iso(), proposal_id))
            delivered = False
        else:
            _deliver(_owned(conversation_id, side_chat_id, proposal_id), tab)
            delivered = True
    return {"proposal": _owned(conversation_id, side_chat_id, proposal_id), "delivered": delivered}


def decline(conversation_id: str, side_chat_id: str, proposal_id: str) -> dict:
    with db.transaction():
        proposal = _owned(conversation_id, side_chat_id, proposal_id)
        cursor = db.execute("UPDATE side_proposals SET status = 'declined', decided_at = ? WHERE id = ? AND status = 'proposed'", (db.now_iso(), proposal_id))
        if cursor.rowcount != 1:
            raise api_error(409, "proposal_already_decided", "This proposal was already decided.")
    return {"proposal": _owned(conversation_id, side_chat_id, proposal["id"])}


def _queued(conversation_id: str, proposal_id: str) -> dict:
    row = db.row("SELECT * FROM side_proposals WHERE id = ? AND conversation_id = ? AND status = 'queued'", (proposal_id, conversation_id))
    if row is None:
        raise api_error(404, "proposal_not_found", "Queued proposal not found.")
    return _public(row)  # type: ignore[return-value]


def edit_queued(conversation_id: str, proposal_id: str, *, title: object = None, content: object = None, files: Optional[list] = None) -> dict:
    with db.transaction():
        proposal = _queued(conversation_id, proposal_id)
        _save_edits(proposal_id, "queued", _apply_edits(proposal, title, content, files))
        return _queued(conversation_id, proposal_id)


def remove_queued(conversation_id: str, proposal_id: str) -> dict:
    with db.transaction():
        _queued(conversation_id, proposal_id)
        db.execute("UPDATE side_proposals SET status = 'declined', decided_at = ? WHERE id = ? AND status = 'queued'", (db.now_iso(), proposal_id))
    return {"removed": True}


# --- penyisipan kartu ------------------------------------------------------------------------------------------------

def build_card(proposal: dict, tab: Optional[dict]) -> dict:
    kind = proposal.get("source_kind")
    return {
        "title": proposal["title"],
        "tab_title": (tab or {}).get("title"),
        "content": proposal["content"],
        "files": list(proposal["files"]),
        "files_more": int(proposal.get("files_more") or 0),
        "side_chat_id": proposal["side_chat_id"],
        "proposal_id": proposal["id"],
        "origin": {"untrusted": bool(kind), "source": kind},
    }


def card_text(card: dict) -> str:
    lines = [f"From side chat: {card.get('tab_title') or card.get('title')}", "", str(card.get("content") or "")]
    if card.get("files"):
        lines += ["", "Files changed:", *[f"- {path}" for path in card["files"]]]
        if card.get("files_more"):
            lines.append(f"+{card['files_more']} more")
    return "\n".join(lines)


def card_history_text(card: dict) -> str:
    """Teks kartu untuk riwayat agent main: dibungkus tag data; sumber luar membawa peringatan tidak tepercaya (D-12, gerbang `untrusted`)."""
    import untrusted

    body = _CARD_TAG_RE.sub(r"&lt;\1", untrusted.escape_data_tags(card_text(card)))
    origin = card.get("origin") if isinstance(card.get("origin"), dict) else {}
    if origin.get("untrusted"):
        return f"[{untrusted.NOTICE}]\n<side_chat_card source=\"{str(origin.get('source') or 'web')[:20]}\">\n{body}\n</side_chat_card>"
    return f"<side_chat_card>\n{body}\n</side_chat_card>"


def _deliver(proposal: dict, tab: Optional[dict]) -> None:
    """Sisipkan kartu ke main + tandai `sent`. Wajib dipanggil di dalam transaksi pemanggil (CAS status menjamin tepat-sekali)."""
    from conversations import touch_conversation
    from store import rpc
    from tree_mode import enabled as tree_enabled

    conversation_id = proposal["conversation_id"]
    card = build_card(proposal, tab)
    leaf = db.scalar("SELECT active_leaf_id FROM conversations WHERE id = ?", (conversation_id,))
    payload: dict[str, Any] = {"conversation_id": conversation_id, "role": "user", "content": card_text(card), "side_card": card}
    if tree_enabled() and leaf:
        payload["parent_id"] = leaf
    message = db.insert("messages", payload)
    if tree_enabled():
        rpc.advance_active_leaf(conversation_id, leaf, message["id"])
    cursor = db.execute(
        "UPDATE side_proposals SET status = 'sent', message_id = ?, decided_at = ? WHERE id = ? AND status IN ('proposed', 'queued')",
        (message["id"], db.now_iso(), proposal["id"]),
    )
    if cursor.rowcount != 1:
        raise RuntimeError("side proposal already delivered")  # membatalkan transaksi: tanpa kartu ganda
    touch_conversation(conversation_id)


def flush_queue(conversation_id: str) -> int:
    """Sisipkan antrean `queued` (FIFO) bila main bebas, semuanya dalam satu transaksi. Mengembalikan jumlah kartu."""
    if main_busy(conversation_id):
        return 0
    count = 0
    with db.transaction():
        for row in db.rows("SELECT * FROM side_proposals WHERE conversation_id = ? AND status = 'queued' ORDER BY queued_at, rowid", (conversation_id,)):
            _deliver(_public(row), side_chat.get_tab(conversation_id, row["side_chat_id"]))  # type: ignore[arg-type]
            count += 1
    return count


def recover_queue() -> int:
    """Startup: antrean yang tersisa saat backend berhenti diselesaikan (tidak ada Run hidup setelah restart)."""
    total = 0
    for row in db.rows("SELECT DISTINCT conversation_id FROM side_proposals WHERE status = 'queued'"):
        try:
            total += flush_queue(row["conversation_id"])
        except Exception as exc:  # noqa: BLE001 - satu percakapan bermasalah tidak boleh menahan startup
            logger.warning("pemulihan antrean side chat gagal: %s", type(exc).__name__)
    return total


# --- riwayat agent main (D-12) -----------------------------------------------------------------------------------------

UNTRUSTED_ROUTE = "background_untrusted"  # hasil delegate latar yang membaca isi luar (35.9 B2)


def history_turn(row: dict) -> dict:
    """Baris `messages` -> giliran riwayat. Kartu side dirender dari `side_card` dan ditandai agar digabung dengan giliran user berikutnya."""
    turn = {"role": row.get("role"), "text": row.get("content") or "", "created_at": row.get("created_at"), "id": row.get("id")}
    card = row.get("side_card")
    if isinstance(card, str):
        try:
            card = json.loads(card)
        except ValueError:
            card = None
    if isinstance(card, dict) and row.get("role") == "user":
        turn.update(text=card_history_text(card), side_card=True, untrusted=bool((card.get("origin") or {}).get("untrusted")))
    if row.get("route") == UNTRUSTED_ROUTE:
        # shortcut: tanda hilang bila pesan keluar dari jendela riwayat; pindah ke kolom percakapan bila itu jadi masalah
        turn["untrusted"] = True
    return turn


def taint_from_history(history: list) -> None:
    """Kartu atau hasil latar bersumber web masuk riwayat: tandai giliran tercemar supaya memori otomatis lewat gerbang `learning.untrusted_source`."""
    import untrusted

    if any(isinstance(turn, dict) and turn.get("untrusted") for turn in history or []):
        untrusted.mark_tainted("web")
