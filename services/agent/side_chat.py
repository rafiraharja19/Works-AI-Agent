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
    r"|(?:file|artifact|diagram|dokumen)\s+(?:tadi|di\s+atas|itu|sebelumnya))\b",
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


def cut_at_anchor(rows: list[dict], anchor_id: Optional[str]) -> list[dict]:
    """Potong riwayat induk pada pesan anchor (inklusif) agar konteks tetap lama saat main chat berlanjut."""
    if not anchor_id:
        return rows
    for index, row in enumerate(rows):
        if str(row.get("id")) == str(anchor_id):
            return rows[: index + 1]
    return rows


def validate_pin_messages(messages: object) -> list[dict]:
    """Validasi isi pin dari klien. Melempar ValueError bila bentuknya salah."""
    if not isinstance(messages, list) or len(messages) > MAX_PIN_MESSAGES:
        raise ValueError("messages harus berupa daftar maksimal %d item" % MAX_PIN_MESSAGES)
    clean: list[dict] = []
    for item in messages:
        if not isinstance(item, dict):
            raise ValueError("item pesan tidak valid")
        role, content = item.get("role"), item.get("content")
        if role not in ("user", "assistant") or not isinstance(content, str) or not content.strip():
            raise ValueError("role/content pesan tidak valid")
        if len(content) > MAX_TURN_CHARS:
            raise ValueError("pesan terlalu panjang")
        entry = {"role": role, "content": content}
        if isinstance(item.get("created_at"), str):
            entry["created_at"] = item["created_at"][:40]
        clean.append(entry)
    return clean


def get_pin(db, user_id: str, conversation_id: str) -> Optional[dict]:
    result = (
        db.table("side_chats")
        .select("id, conversation_id, anchor_message_id, messages, updated_at")
        .eq("user_id", user_id)
        .eq("conversation_id", conversation_id)
        .limit(1)
        .execute()
    )
    rows = result.data or []
    return rows[0] if rows else None


def put_pin(db, user_id: str, conversation_id: str, anchor_message_id: str, messages: list[dict]) -> dict:
    result = (
        db.table("side_chats")
        .upsert(
            {
                "user_id": user_id,
                "conversation_id": conversation_id,
                "anchor_message_id": anchor_message_id,
                "messages": messages,
            },
            on_conflict="user_id,conversation_id",
        )
        .execute()
    )
    rows = result.data or []
    return rows[0] if rows else {"conversation_id": conversation_id, "anchor_message_id": anchor_message_id, "messages": messages}


def delete_pin(db, user_id: str, conversation_id: str) -> None:
    db.table("side_chats").delete().eq("user_id", user_id).eq("conversation_id", conversation_id).execute()
