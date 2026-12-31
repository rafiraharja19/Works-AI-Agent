"""Side Chat /btw (Phase 303): jendela chat samping yang memakai konteks percakapan tanpa menulis apa pun.

Giliran side chat berjalan lewat jalur incognito `/api/chat/stream` (tanpa baca/tulis pesan, status, memori, chip, atau
catatan Explain) dengan tiga perbedaan: riwayat = percakapan induk sampai `side_anchor` + riwayat side chat dari klien,
tool dibatasi ke pencarian web/kalkulator, dan pertanyaan tentang file/artifact main chat dijawab dengan pengalihan.
Tiap tab disimpan otomatis (`side_chats`, satu baris per tab) lewat endpoint server di `routers/side_chat.py`.
"""

from __future__ import annotations

import json
import logging
import re
from typing import Optional

from store import db

logger = logging.getLogger(__name__)

MAX_SIDE_TURNS = 20
MAX_TURN_CHARS = 8000
MAX_PIN_MESSAGES = 60

REDIRECT_TEXT = (
    "This question is about a file or artifact in the main conversation, which Side Chat cannot open. "
    "Ask it in the main chat instead."
)

SIDE_CHAT_INSTRUCTION = (
    "MODE SIDE CHAT (/btw): kamu membantu pengguna di tab side chat memakai konteks percakapan di atas. "
    "Kamu memiliki akses penuh ke tool yang sesuai mode percakapan induk (pembacaan dan penulisan berkas, "
    "shell, pencarian web, artifact, skill, dan memori). "
    "Semua balasanmu hanya tersimpan di tab side chat ini dan tidak mengubah riwayat percakapan induk. "
    "Untuk membawa hasil ke percakapan induk, panggil tool send_to_main (judul + isi ringkas): itu hanya MENGUSULKAN. "
    "Pemilik melihat pratinjau yang dapat disunting lalu menekan Send atau Don't send; tanpa konfirmasi pemilik, percakapan induk tidak berubah. "
    "Jangan menyatakan hasil sudah terkirim sebelum pemilik menekan Send."
)

MAX_MESSAGES_JSON_CHARS = 524288

# Pertanyaan tentang berkas/artifact hasil generate atau meminta pembuatan keluaran non-teks.
_MAIN_CHAT_RE = re.compile(
    r"\b(?:(?:file|berkas|dokumen|pdf|docx|xlsx|pptx|artifact|artefak|diagram|grafik|chart|kode|gambar)\s+"
    r"(?:yang\s+)?(?:kamu|anda|lo|kau)\s+(?:buat|bikin|hasilkan|generate)"
    r"|(?:unduh|download|ekspor|export|simpan)\s+(?:file|berkas|dokumen|pdf|artifact|diagram|gambar)"
    r"|(?:buatkan|buat|bikin|bikinkan|generate)\s+(?:aku\s+|saya\s+)?(?:sebuah\s+|satu\s+)?"
    r"(?:file|berkas|dokumen|pdf|docx|xlsx|pptx|artifact|diagram|grafik|chart|tabel|gambar|slide|presentasi)"
    r"|(?:file|artifact|diagram|dokumen)\s+(?:tadi|di\s+atas|itu|sebelumnya)"
    # AB-04-04: padanan Inggris.
    r"|(?:file|document|pdf|docx|xlsx|pptx|artifact|diagram|chart|code|image)\s+(?:that\s+)?you\s+(?:made|created|generated|built|wrote)"
    r"|(?:download|export|save)\s+(?:the\s+|this\s+|that\s+)?(?:file|document|pdf|artifact|diagram|image)"
    r"|(?:create|make|build|generate|write)\s+(?:me\s+)?(?:an?\s+)?(?:file|document|pdf|docx|xlsx|pptx|artifact|diagram|chart|table|image|slides?|presentation)"
    r"|(?:the\s+)?(?:file|artifact|diagram|document)\s+(?:above|from\s+before|earlier|you\s+just\s+made))\b",
    re.IGNORECASE,
)


def needs_main_chat(message: str) -> bool:
    """True bila pertanyaan hampir pasti butuh file/artifact main chat (heuristik murah, tanpa panggilan model)."""
    return bool(_MAIN_CHAT_RE.search(message or ""))


def parse_side_history(raw: Optional[str]) -> list[dict]:
    """Riwayat side chat dari klien: JSON [{role: user|model|assistant, text}] -> format riwayat pipeline. Tidak melempar."""
    if not raw:
        return []
    try:
        data = json.loads(raw)
    except (ValueError, TypeError):
        return []
    if not isinstance(data, list):
        return []
    turns: list[dict] = []
    for turn in data:
        if not isinstance(turn, dict):
            continue
        role = turn.get("role")
        text = turn.get("text")
        if role == "assistant":
            role = "model"
        if role not in ("user", "model") or not isinstance(text, str) or not text.strip():
            continue
        turns.append({"role": role, "text": text.strip()[:MAX_TURN_CHARS]})
    return turns[-MAX_SIDE_TURNS:]


MISSING_ANCHOR_ROWS = 6  # anchor sudah terhapus: hanya ekor riwayat yang tersisa, bukan seluruh percakapan (21.7-10, AB-02-05)


def cut_at_anchor(rows: list[dict], anchor_id: Optional[str]) -> list[dict]:
    """Potong riwayat induk pada pesan anchor (inklusif) agar konteks tetap lama saat main chat berlanjut.

    Tanpa anchor: seluruh riwayat. Anchor yang tidak lagi ada (pesannya dihapus): hanya ``MISSING_ANCHOR_ROWS`` pesan terakhir, supaya
    isi main chat yang berlanjut sesudahnya tidak ikut masuk ke side chat dan konteks tidak dikosongkan."""
    if not anchor_id:
        return rows
    for index, row in enumerate(rows):
        if str(row.get("id")) == str(anchor_id):
            return rows[: index + 1]
    return rows[-MISSING_ANCHOR_ROWS:]


def validate_pin_messages(messages: object) -> list[dict]:
    """Validasi isi pin dari klien. Melempar ValueError bila bentuknya salah."""
    if not isinstance(messages, list) or len(messages) > MAX_PIN_MESSAGES:
        raise ValueError("messages must be a list of at most %d items" % MAX_PIN_MESSAGES)
    clean: list[dict] = []
    for item in messages:
        if not isinstance(item, dict):
            raise ValueError("a message item is not valid")
        role, content = item.get("role"), item.get("content")
        if role not in ("user", "assistant") or not isinstance(content, str) or not content.strip():
            raise ValueError("a message role or content is not valid")
        if len(content) > MAX_TURN_CHARS:
            raise ValueError("a message is too long")
        entry = {"role": role, "content": content}
        if isinstance(item.get("id"), str) and 0 < len(item["id"]) <= 64:
            entry["id"] = item["id"]
        if isinstance(item.get("created_at"), str):
            entry["created_at"] = item["created_at"][:40]
        if isinstance(item.get("tool_activity"), list):
            entry["tool_activity"] = compact_tool_activity(item["tool_activity"])
        if isinstance(item.get("model"), str) and item["model"].strip():
            entry["model"] = item["model"].strip()[:120]
        if isinstance(item.get("final_status"), str) and item["final_status"].strip():
            entry["final_status"] = item["final_status"].strip()[:40]
        clean.append(entry)
    if len(db.dumps(clean)) > MAX_MESSAGES_JSON_CHARS:
        raise ValueError("side chat messages exceed storage limit")
    return clean


MAX_TABS = 8
MAX_TITLE_CHARS = 120
_COLUMNS = "id, conversation_id, anchor_message_id, messages, title, position, created_at, updated_at"


def compact_tool_activity(items: object) -> list[dict]:
    """Ringkas aktivitas tool agar aman dan hemat kuota JSON di ``side_chats.messages``."""
    if not isinstance(items, list):
        return []
    out: list[dict] = []
    for item in items[:40]:
        if not isinstance(item, dict):
            continue
        compact: dict[str, object] = {}
        for key, limit in (("id", 80), ("name", 100), ("kind", 40), ("tool", 100), ("summary", 300), ("status", 40), ("error_code", 64)):
            val = item.get(key)
            if isinstance(val, str) and val.strip():
                compact[key] = val.strip()[:limit]
        if isinstance(item.get("ok"), bool):
            compact["ok"] = item["ok"]
        if compact:
            out.append(compact)
    return out


def _fit_messages_budget(messages: list[dict], limit: int = MAX_MESSAGES_JSON_CHARS) -> list[dict]:
    """Pastikan serialisasi JSON ``side_chats.messages`` selalu <= ``limit`` karakter (patuhi CHECK SQLite)."""
    fitted = [dict(item) for item in messages]
    if len(db.dumps(fitted)) <= limit:
        return fitted
    # 1. Lepas metadata berat dari pesan terlama lebih dulu sebelum membuang giliran lama.
    for item in fitted[:-1]:
        changed = False
        for heavy in ("tool_activity", "artifacts", "sources"):
            if heavy in item:
                item.pop(heavy, None)
                changed = True
        if changed and len(db.dumps(fitted)) <= limit:
            return fitted
    # 2. Pangkas pesan paling lama sambil mempertahankan minimal pesan terakhir.
    while len(fitted) > 1 and len(db.dumps(fitted)) > limit:
        fitted.pop(0)
    if len(db.dumps(fitted)) <= limit:
        return fitted
    # 3. Pesan tunggal masih melewati batas: lepas metadata lalu potong teksnya.
    last = fitted[-1]
    for heavy in ("tool_activity", "artifacts", "sources"):
        last.pop(heavy, None)
    if len(db.dumps(fitted)) <= limit:
        return fitted
    overhead = len(db.dumps([{**last, "content": ""}]))
    keep = max(0, (limit - overhead) // 2 - 32)
    last["content"] = str(last.get("content") or "")[:keep]
    return fitted


def get_tab_by_id(tab_id: str) -> Optional[dict]:
    """Cari tab side chat berdasarkan id saja (tetap cek ``conversation_id`` di pemanggil)."""
    return db.row(f"SELECT {_COLUMNS} FROM side_chats WHERE id = ?", (tab_id,))


def has_pending_tool_call(side_chat_id: str) -> bool:
    return bool(db.scalar("SELECT 1 FROM pending_tool_calls WHERE side_chat_id = ?", (side_chat_id,)))


def tab_history(tab: Optional[dict]) -> list[dict]:
    """Konversi isi ``side_chats.messages`` di DB ke riwayat giliran pipeline (tanpa bergantung pada PATCH klien)."""
    raw = tab.get("messages") if isinstance(tab, dict) else None
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except (ValueError, TypeError):
            raw = []
    if not isinstance(raw, list):
        return []
    turns: list[dict] = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        role = item.get("role")
        content = item.get("content")
        if role == "assistant":
            role = "model"
        if role not in ("user", "model") or not isinstance(content, str) or not content.strip():
            continue
        turns.append({"role": role, "text": content.strip()[:MAX_TURN_CHARS]})
    return turns[-MAX_SIDE_TURNS:]


def _build_server_entry(entry: dict) -> Optional[dict]:
    role = entry.get("role")
    content = str(entry.get("content") or "")
    if role not in ("user", "assistant") or not content.strip():
        return None
    clean: dict[str, object] = {
        "id": db.new_id(),  # 34.2 D-2: kunci keputusan ActionArtifact (side_action_decisions.message_id)
        "role": role,
        "content": content[:MAX_TURN_CHARS],
        "created_at": str(entry.get("created_at") or db.now_iso())[:40],
    }
    activity = compact_tool_activity(entry.get("tool_activity"))
    if activity:
        clean["tool_activity"] = activity
    if role == "user" and entry.get("context_log"):  # skill dan plugin pilihan (38.2o): hanya nama
        clean["context_log"] = entry["context_log"]
    if isinstance(entry.get("artifacts"), list) and entry["artifacts"]:
        clean["artifacts"] = entry["artifacts"][:10]
    if isinstance(entry.get("sources"), list) and entry["sources"]:
        clean["sources"] = entry["sources"][:20]
    if isinstance(entry.get("model"), str) and entry["model"].strip():
        clean["model"] = entry["model"].strip()[:120]
    if isinstance(entry.get("final_status"), str) and entry["final_status"].strip():
        clean["final_status"] = entry["final_status"].strip()[:40]
    return clean


def append_message_conn(conn, conversation_id: str, tab_id: str, entry: dict) -> Optional[dict]:
    """Tambahkan satu entri pesan ke ``side_chats.messages`` pada koneksi transaksi aktif; patuhi batas 524.288 char."""
    clean = _build_server_entry(entry)
    if clean is None:
        return None
    tab = db.row(f"SELECT {_COLUMNS} FROM side_chats WHERE id = ? AND conversation_id = ?", (tab_id, conversation_id))
    if tab is None:
        return None
    current = tab.get("messages")
    if isinstance(current, str):
        try:
            current = json.loads(current)
        except (ValueError, TypeError):
            current = []
    if not isinstance(current, list):
        current = []
    updated = _fit_messages_budget([*[m for m in current if isinstance(m, dict)], clean])
    conn.execute(
        "UPDATE side_chats SET messages = ?, updated_at = ? WHERE id = ? AND conversation_id = ?",
        (db.dumps(updated), db.now_iso(), tab_id, conversation_id),
    )
    return db.row(f"SELECT {_COLUMNS} FROM side_chats WHERE id = ? AND conversation_id = ?", (tab_id, conversation_id))


def append_message(conversation_id: str, tab_id: str, entry: dict) -> Optional[dict]:
    """Tambahkan satu entri pesan ke ``side_chats.messages`` secara atomik (server sebagai penulis tunggal)."""
    with db.transaction() as conn:
        return append_message_conn(conn, conversation_id, tab_id, entry)


def list_tabs(conversation_id: str) -> list[dict]:
    """Tab side chat percakapan ini, berurutan (14b.B3b)."""
    return db.rows(f"SELECT {_COLUMNS} FROM side_chats WHERE conversation_id = ? ORDER BY position, created_at, id", (conversation_id,))


def get_tab(conversation_id: str, tab_id: str) -> Optional[dict]:
    return db.row(f"SELECT {_COLUMNS} FROM side_chats WHERE conversation_id = ? AND id = ?", (conversation_id, tab_id))


def create_tab(conversation_id: str, anchor_message_id: str, messages: list[dict], title: Optional[str] = None) -> dict:
    """Tab baru di urutan terakhir. ``ValueError`` bila sudah ``MAX_TABS``."""
    count = db.scalar("SELECT COUNT(*) FROM side_chats WHERE conversation_id = ?", (conversation_id,)) or 0
    if count >= MAX_TABS:
        raise ValueError("at most %d side chats per conversation" % MAX_TABS)
    position = db.scalar("SELECT COALESCE(MAX(position) + 1, 0) FROM side_chats WHERE conversation_id = ?", (conversation_id,))
    now = db.now_iso()
    return db.row(
        f"INSERT INTO side_chats (id, conversation_id, anchor_message_id, messages, title, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING {_COLUMNS}",
        (db.new_id(), conversation_id, anchor_message_id, db.dumps(messages), clean_title(title), position, now, now),
    )  # type: ignore[return-value]


def update_tab(conversation_id: str, tab_id: str, changes: dict) -> Optional[dict]:
    """Ubah ``title``, ``messages``, ``anchor_message_id``, atau ``position`` (urutan tab). ``None`` bila tab tidak ada."""
    if get_tab(conversation_id, tab_id) is None:
        return None
    sets, params = [], []
    if "title" in changes:
        sets.append("title = ?")
        params.append(clean_title(changes["title"]))
    if "messages" in changes:
        sets.append("messages = ?")
        params.append(db.dumps(changes["messages"]))
    if "anchor_message_id" in changes:
        sets.append("anchor_message_id = ?")
        params.append(changes["anchor_message_id"])
    if "position" in changes:
        sets.append("position = ?")
        params.append(max(0, int(changes["position"])))
    if sets:
        sets.append("updated_at = ?")
        params += [db.now_iso(), tab_id, conversation_id]
        db.execute(f"UPDATE side_chats SET {', '.join(sets)} WHERE id = ? AND conversation_id = ?", params)
    return get_tab(conversation_id, tab_id)


def delete_tab(conversation_id: str, tab_id: str) -> bool:
    """Hapus tab side chat; audit bila ada kartu izin tertunda (D-8). Checkpoint tidak ikut terhapus."""
    from store import audit

    with db.transaction() as conn:
        pending = db.row(
            "SELECT id, tool_name FROM pending_tool_calls WHERE conversation_id = ? AND side_chat_id = ?",
            (conversation_id, tab_id),
        )
        deleted = conn.execute(
            "DELETE FROM side_chats WHERE conversation_id = ? AND id = ?",
            (conversation_id, tab_id),
        ).rowcount > 0
        if deleted and pending is not None:
            audit.record_quietly(
                pending.get("tool_name") or "ask_user_question",
                "write",
                "denied",
                summary="Side chat tab deleted while awaiting decision",
                detail={"side_chat_id": tab_id, "pending_id": pending.get("id")},
                conversation_id=conversation_id,
                actor="user",
            )
        return deleted


def clean_title(title: object) -> Optional[str]:
    text = " ".join(str(title or "").split())[:MAX_TITLE_CHARS]
    return text or None
