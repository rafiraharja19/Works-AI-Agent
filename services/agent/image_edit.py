"""Edit gambar lewat jalur ``IMAGE_GEN`` (Fase 15.2-f): gambar masukan + instruksi -> gambar baru.

Sumber gambar, berurutan: (1) gambar yang dilampirkan di giliran ini; (2) bila tidak ada lampiran, gambar yang dibuat Works di pesan
asisten terakhir percakapan ini ("ubah gambar tadi jadi hitam putih"). Permintaan dianggap edit hanya bila pesan memuat kata kerja edit
dan BUKAN pertanyaan membaca/menjelaskan gambar; untuk sumber (2) pesan juga harus menyebut gambarnya. Heuristik ini sengaja sempit:
salah tebak hanya berarti pengguna mendapat gambar hasil edit dan bisa meminta ulang, sedangkan pertanyaan tentang gambar tetap ke model teks.
"""

import logging
import mimetypes
import re
from pathlib import Path
from typing import Any, Optional


logger = logging.getLogger(__name__)

MAX_SOURCE_IMAGES = 3
MAX_SOURCE_BYTES = 4 * 1024 * 1024
SOURCE_MIME_TYPES = frozenset({"image/png", "image/jpeg", "image/webp"})

_EDIT_VERBS = re.compile(
    r"\b(ubah|ubahlah|ganti|gantilah|edit|editlah|modifikasi|hapus|hilangkan|buang|tambah|tambahkan|perbaiki|percantik|warnai|ubah warna|"
    r"jadikan|jadi|pertajam|perhalus|perbesar|perkecil|potong|crop|retouch|recolor|colorize|erase|remove|replace|change|add|make it|"
    r"turn it|turn this|turn the|adjust|brighten|darken|blur|sharpen|restyle|convert)\b",
    re.IGNORECASE,
)
_NOT_AN_EDIT = re.compile(
    r"\b(apa|siapa|dimana|di mana|kapan|mengapa|kenapa|bagaimana|jelaskan|deskripsikan|terjemahkan|terjemah|baca|bacakan|ocr|ringkas|rangkum|"
    r"analisis|identifikasi|what|who|where|why|how|explain|describe|translate|read|summarize|summarise|analyze|identify|ocr)\b|\?",
    re.IGNORECASE,
)
# AB-03-13: perubahan ke keluaran bukan-gambar (tabel/teks/csv/daftar) atau tambahan data, bukan edit gambar.
_NON_IMAGE_TARGET = re.compile(
    r"\b(?:jadi|menjadi|jadikan|into|to|as)\s+(?:sebuah\s+|satu\s+|a\s+|an\s+)?(?:tabel|teks|text|csv|excel|xlsx|json|markdown|kode|code|audio|suara|"
    r"daftar|list|poin|pdf|word|docx|spreadsheet|table|speech)\b|"
    r"\b(?:tambah(?:kan)?|add)\s+(?:juga\s+|the\s+)?(?:total(?:nya)?|jumlah(?:nya)?|kolom|baris|sum|column|row|subtotal)\b",
    re.IGNORECASE,
)
_IMAGE_WORDS = re.compile(r"\b(gambar|foto|ilustrasi|poster|logo|image|picture|photo|illustration)\b", re.IGNORECASE)


def wants_edit(message: str) -> bool:
    text = message or ""
    return bool(_EDIT_VERBS.search(text)) and not _NOT_AN_EDIT.search(text) and not _NON_IMAGE_TARGET.search(text)


def _uploaded_images(upload_candidates: Optional[list]) -> list[tuple[str, bytes]]:
    found: list[tuple[str, bytes]] = []
    for candidate in upload_candidates or []:
        mime = str(candidate.get("mime_type") or mimetypes.guess_type(str(candidate.get("name") or ""))[0] or "").lower()
        if mime not in SOURCE_MIME_TYPES:
            continue
        try:
            path = Path(candidate["path"])
            if path.stat().st_size > MAX_SOURCE_BYTES:
                continue
            data = path.read_bytes()
        except (OSError, KeyError, TypeError):
            continue
        if data:
            found.append((mime, data))
        if len(found) >= MAX_SOURCE_IMAGES:
            break
    return found


def last_generated_image(conversation_id: Optional[str]) -> Optional[tuple[str, bytes]]:
    """Gambar buatan Works di pesan asisten TERAKHIR percakapan ini (artifact ``image`` dengan ``storage_path``), atau None."""
    if not conversation_id:
        return None
    try:
        from chat_files import blob_path
        from store import chat_data

        last = next((row for row in reversed(chat_data.list_messages(conversation_id)) if row.get("role") == "assistant"), None)
        for artifact in (last or {}).get("artifacts") or []:
            path_text = artifact.get("storage_path") if isinstance(artifact, dict) and artifact.get("type") == "image" else None
            if not isinstance(path_text, str) or not path_text.startswith("ai-generated/"):
                continue
            target = blob_path(path_text)  # menolak path yang keluar dari folder files
            mime = mimetypes.guess_type(target.name)[0] or "image/png"
            if mime in SOURCE_MIME_TYPES and target.is_file() and target.stat().st_size <= MAX_SOURCE_BYTES:
                return mime, target.read_bytes()
    except (OSError, ValueError) as exc:
        logger.warning("gambar sebelumnya tidak bisa dibaca: %s", type(exc).__name__)
    return None


def resolve_sources(message: str, upload_candidates: Optional[list], conversation_id: Optional[str]) -> list[tuple[str, bytes]]:
    """Gambar sumber edit untuk giliran ini; daftar kosong = bukan permintaan edit."""
    if not wants_edit(message):
        return []
    uploaded = _uploaded_images(upload_candidates)
    if uploaded:
        return uploaded
    if _IMAGE_WORDS.search(message):
        previous = last_generated_image(conversation_id)
        if previous:
            return [previous]
    return []
