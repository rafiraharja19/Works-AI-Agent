"""
chat_file_memory.py

"Ingatan file" percakapan (Fase 7 rencana penyimpanan file):

- digest: ringkasan singkat tiap file tersimpan, dibuat ASINKRON (thread latar) oleh Gemma
  (`gemma-4-26b-a4b-it`, cadangan `gemini-3.1-flash-lite`) dan disimpan di `chat_files.digest`;
- daftar file percakapan disuntikkan ke prompt (nama, tanggal, digest, id);
- tool `open_file(file_id, question)`: membaca file tersimpan lewat Gemini (byte inline, file <= 2 MB)
  lalu mengembalikan jawaban atas `question`, sehingga AI tidak perlu meminta unggah ulang.

File <= batas simpan sehingga dikirim INLINE; cache URI Gemini 48 jam tidak diperlukan. Semua kegagalan
bersifat lunak (digest kosong / error dikembalikan ke model), tidak pernah menjatuhkan chat.
"""

import os
import threading
from typing import Any, Callable, Dict, Optional, Tuple

from google.genai import types

from chat_files import CHAT_FILES_BUCKET
from request_context import record_provider_call

import logging

logger = logging.getLogger(__name__)

DIGEST_MODELS = ["gemma-4-26b-a4b-it", "gemini-3.1-flash-lite"]
OPEN_FILE_MODEL = os.getenv("CHAT_FILE_OPEN_MODEL", "gemini-3.1-flash-lite")
DIGEST_MAX_CHARS = 800
ANSWER_MAX_CHARS = 6000
LIST_LIMIT = 10

DIGEST_PROMPT = (
    "Ringkas file terlampir sebagai memori percakapan, dalam bahasa Indonesia, tanpa kalimat pembuka. "
    "Tulis (1) jenis dan topik file dalam satu kalimat, lalu (2) fakta kunci: angka, nama, tanggal, "
    f"bagian penting. Maksimal {DIGEST_MAX_CHARS} karakter."
)


def inline_supported(mime_type: Optional[str]) -> bool:
    """Tipe yang bisa dikirim sebagai byte inline ke Gemini/Gemma."""
    mime = (mime_type or "").lower()
    return mime == "application/pdf" or mime == "application/json" or mime.startswith(("image/", "text/"))


def _genai_client():
    from gemini_client import client  # impor malas: tes tidak butuh kunci API

    return client


def _ask(models: list, data: bytes, mime_type: str, prompt: str, client=None) -> Optional[str]:
    client = client or _genai_client()
    for model in models:
        try:
            record_provider_call("file_digest")
            response = client.models.generate_content(
                model=model,
                contents=[types.Part.from_bytes(data=data, mime_type=mime_type), prompt],
            )
            text = (getattr(response, "text", None) or "").strip()
            if text:
                return text
        except Exception as exc:
            logger.warning(f"{model} gagal: {type(exc).__name__}")
    return None


def generate_digest(name: str, mime_type: Optional[str], data: bytes, client=None) -> Optional[str]:
    if not data or not inline_supported(mime_type):
        return None
    prompt = f"{DIGEST_PROMPT}\n\nNama file: {name}"
    text = _ask(DIGEST_MODELS, data, mime_type or "application/octet-stream", prompt, client)
    return text[:DIGEST_MAX_CHARS] if text else None


def schedule_digest(file_id: str, name: str, mime_type: Optional[str], data: bytes, db=None) -> threading.Thread:
    """Buat digest di thread latar dan simpan ke `chat_files.digest` (tidak memblokir stream chat)."""

    def work():
        try:
            digest = generate_digest(name, mime_type, data)
            if not digest:
                return
            target = db
            if target is None:
                from rag import supabase as target
            target.table("chat_files").update({"digest": digest}).eq("id", file_id).execute()
        except Exception as exc:
            logger.warning(f"digest {file_id} gagal: {type(exc).__name__}")

    thread = threading.Thread(target=work, name=f"digest-{file_id[:8]}", daemon=True)
    thread.start()
    return thread


def list_conversation_files(user_id: str, conversation_id: str, db=None) -> list:
    """File tersimpan (belum kedaluwarsa) pada percakapan ini, terbaru dulu."""
    try:
        if db is None:
            from rag import supabase as db
        query = (
            db.table("chat_files")
            .select("id, name, mime_type, size, digest, created_at")
            .eq("user_id", user_id)
            .eq("conversation_id", conversation_id)
            .eq("status", "stored")
        )
        from tree_mode import enabled as tree_mode_enabled
        if tree_mode_enabled(db):
            path = db.rpc("conversation_active_path", {"p_conversation_id": conversation_id}).execute().data or []
            ids = [str(message.get("id")) for message in path if message.get("id")]
            if not ids:
                return []
            query = query.in_("message_id", ids)
        return query.order("created_at", desc=True).limit(LIST_LIMIT).execute().data or []
    except Exception as exc:
        logger.warning(f"gagal memuat daftar file: {type(exc).__name__}")
        return []


def format_stored_files_block(rows: list) -> str:
    """Teks untuk prompt; string kosong bila tidak ada file."""
    if not rows:
        return ""
    lines = []
    for row in rows:
        size_kb = max(1, round(int(row.get("size") or 0) / 1024))
        date = str(row.get("created_at") or "")[:10]
        digest = (row.get("digest") or "(ringkasan belum tersedia)").replace("\n", " ")
        mime = row.get("mime_type") or "?"
        lines.append(f'- id={row["id"]} | {row.get("name")} | {mime} | {size_kb} KB | {date} | {digest}')
    return "\n".join(lines)


OPEN_FILE_DECL = types.FunctionDeclaration(
    name="open_file",
    description=(
        "Baca file yang PERNAH diunggah pengguna di percakapan ini (lihat daftar STORED FILES) dan jawab "
        "sebuah pertanyaan tentang isinya. Pakai ini saat pengguna bertanya tentang file lama dan ringkasan "
        "di daftar belum cukup. Jangan meminta pengguna mengunggah ulang file yang ada di daftar."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {
            "file_id": {"type": "STRING", "description": "Nilai id dari daftar STORED FILES."},
            "question": {"type": "STRING", "description": "Pertanyaan spesifik tentang isi file."},
        },
        "required": ["file_id", "question"],
    },
)

OPEN_FILE_TOOL = types.Tool(function_declarations=[OPEN_FILE_DECL])
OPEN_FILE_TOOL_NAMES = {"open_file"}


def dispatch_open_file_tool_call(
    user_id: str,
    args: Dict[str, Any],
    db=None,
    answer: Optional[Callable[..., Optional[str]]] = None,
) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
    file_id = str((args or {}).get("file_id") or "").strip()
    question = str((args or {}).get("question") or "").strip()
    if not file_id or not question:
        return {"error": "file_id dan question wajib diisi."}, None
    try:
        if db is None:
            from rag import supabase as db
        rows = (
            db.table("chat_files")
            .select("name, mime_type, storage_path, status")
            .eq("id", file_id)
            .eq("user_id", user_id)  # kepemilikan dicek di sini, bukan hanya oleh RLS
            .limit(1)
            .execute()
            .data
            or []
        )
        row = rows[0] if rows else None
        if not row or row.get("status") != "stored" or not row.get("storage_path"):
            return {"error": "File tidak ditemukan atau sudah kedaluwarsa. Minta pengguna mengunggah ulang."}, None
        if not inline_supported(row.get("mime_type")):
            return {"error": "Jenis file ini tidak bisa dibaca ulang; gunakan ringkasan di daftar."}, None
        data = db.storage.from_(CHAT_FILES_BUCKET).download(row["storage_path"])
        ask = answer or _ask
        text = ask([OPEN_FILE_MODEL], data, row["mime_type"], f"Nama file: {row['name']}\n\n{question}")
        if not text:
            return {"error": "Gagal membaca file saat ini."}, None
        return {"file": row["name"], "answer": text[:ANSWER_MAX_CHARS]}, None
    except Exception as exc:
        logger.warning(f"open_file gagal: {type(exc).__name__}")
        return {"error": "Gagal membaca file saat ini."}, None
