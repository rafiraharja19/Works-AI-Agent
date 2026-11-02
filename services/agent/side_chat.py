"""Side Chat /btw (Phase 303): jendela chat samping yang memakai konteks percakapan tanpa menulis apa pun.

Giliran side chat berjalan lewat jalur incognito `/api/chat/stream` (tanpa baca/tulis pesan, status, memori, chip, atau
catatan Explain) dengan tiga perbedaan: riwayat = percakapan induk sampai `side_anchor` + riwayat side chat dari klien,
tool dibatasi ke pencarian web/kalkulator, dan pertanyaan tentang file/artifact main chat dijawab dengan pengalihan.
Hanya /btw yang di-pin disimpan (`side_chats`, Phase 301), lewat endpoint server di `routers/side_chat.py`.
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
    "Pertanyaan ini menyangkut file atau artifact di percakapan utama, dan itu tidak bisa dibuka dari Side Chat. "
    "Tanyakan langsung di main chat ya."
)

SIDE_CHAT_INSTRUCTION = (
    "MODE SIDE CHAT (/btw): kamu menjawab pertanyaan sampingan pengguna dengan konteks percakapan di atas. "
    "Jawab hanya dengan teks (markdown, rumus, dan blok kode singkat boleh). JANGAN membuat artifact, tag <artifact>, "
    "diagram Mermaid, tabel interaktif, file, atau gambar, dan jangan mengusulkan aksi pengingat/ruang. "
    "Jawab ringkas dan langsung; jangan menawarkan membuat file."
)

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
        if isinstance(item.get("created_at"), str):
            entry["created_at"] = item["created_at"][:40]
        clean.append(entry)
    return clean


MAX_TABS = 8
MAX_TITLE_CHARS = 120
_COLUMNS = "id, conversation_id, anchor_message_id, messages, title, position, created_at, updated_at"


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
    return db.execute("DELETE FROM side_chats WHERE conversation_id = ? AND id = ?", (conversation_id, tab_id)).rowcount > 0


def clean_title(title: object) -> Optional[str]:
    text = " ".join(str(title or "").split())[:MAX_TITLE_CHARS]
    return text or None


# --- pin tunggal lama (endpoint ``/side-chat`` sampai 14b.10c): beroperasi pada tab pertama ------------------------------------------------


def get_pin(conversation_id: str) -> Optional[dict]:
    """Pin side chat lama = tab pertama percakapan ini."""
    tabs = list_tabs(conversation_id)
    return tabs[0] if tabs else None


def put_pin(conversation_id: str, anchor_message_id: str, messages: list[dict]) -> dict:
    """Simpan/ganti pin lama: perbarui tab pertama, atau buat tab pertama."""
    first = get_pin(conversation_id)
    if first is None:
        return create_tab(conversation_id, anchor_message_id, messages)
    return update_tab(conversation_id, first["id"], {"anchor_message_id": anchor_message_id, "messages": messages})  # type: ignore[return-value]


def delete_pin(conversation_id: str) -> None:
    first = get_pin(conversation_id)
    if first is not None:
        delete_tab(conversation_id, first["id"])
