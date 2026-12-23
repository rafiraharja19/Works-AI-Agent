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

import base64
import os
import re
import threading
from typing import Any, Callable, Dict, Optional, Tuple

from providers.messages import inline_part, message, text_part
from providers.tools import FunctionDeclaration, Tool

from chat_files import read_blob
from request_context import record_provider_call
import run_context
from secret_redaction import redact_secrets
from store import db, rpc
import work_mode

import logging

logger = logging.getLogger(__name__)

DIGEST_MODELS = ["gemma-4-26b-a4b-it", "gemini-3.1-flash-lite"]
OPEN_FILE_MODEL = os.getenv("CHAT_FILE_OPEN_MODEL", "gemini-3.1-flash-lite")
DIGEST_MAX_CHARS = 800
ANSWER_MAX_CHARS = 6000
LIST_LIMIT = 10

DIGEST_PROMPT = (
    "Ringkas file terlampir sebagai memori percakapan, dalam bahasa yang dipakai file itu (bahasa Indonesia bila tidak jelas), "
    "tanpa kalimat pembuka. "
    "Tulis (1) jenis dan topik file dalam satu kalimat, lalu (2) fakta kunci: angka, nama, tanggal, "
    f"bagian penting. Maksimal {DIGEST_MAX_CHARS} karakter."
)


NO_DIGEST_NOTE = "(tidak ada ringkasan otomatis untuk jenis file ini; isinya tidak bisa dibuka ulang oleh tool)"  # 21.7-7, D3-19
MAX_LISTED_NAME_CHARS = 120
MAX_LISTED_DIGEST_CHARS = DIGEST_MAX_CHARS


def base_mime(mime_type: Optional[str]) -> str:
    """Tipe MIME tanpa parameter (``text/plain; charset=utf-8`` -> ``text/plain``), huruf kecil."""
    return (mime_type or "").split(";")[0].strip().lower()


def inline_supported(mime_type: Optional[str]) -> bool:
    """Tipe yang bisa dikirim sebagai byte inline ke Gemini/Gemma."""
    mime = base_mime(mime_type)
    return mime == "application/pdf" or mime == "application/json" or mime.startswith(("image/", "text/"))


def _ask(models: list, data: bytes, mime_type: str, prompt: str, generate=None) -> Optional[str]:
    if generate is None:
        from gemini_client import generate_once as generate  # impor malas: tes tidak butuh kunci API
    messages = [message("user", [inline_part(mime_type, base64.b64encode(data).decode("ascii")), text_part(prompt)])]
    for model in models:
        try:
            record_provider_call("file_digest")
            text = (generate(model=model, messages=messages).text or "").strip()
            if text:
                return text
        except Exception as exc:
            logger.warning(f"{model} gagal: {type(exc).__name__}")
    return None


def generate_digest(name: str, mime_type: Optional[str], data: bytes, generate=None) -> Optional[str]:
    if not data or not inline_supported(mime_type):
        return None
    prompt = f"{DIGEST_PROMPT}\n\nNama file: {name}"
    text = _ask(DIGEST_MODELS, data, base_mime(mime_type) or "application/octet-stream", prompt, generate)
    return redact_secrets(text)[:DIGEST_MAX_CHARS] if text else None  # digest berasal dari isi file tak tepercaya: rahasia disamarkan sebelum disimpan (21.7-7, D3-18)


def schedule_digest(file_id: str, name: str, mime_type: Optional[str], data: bytes) -> threading.Thread:
    """Buat digest di thread latar dan simpan ke `chat_files.digest` (tidak memblokir stream chat)."""

    def work():
        try:
            digest = generate_digest(name, mime_type, data) if inline_supported(mime_type) else NO_DIGEST_NOTE
            if not digest:
                return
            db.execute("UPDATE chat_files SET digest = ? WHERE id = ?", (digest, file_id))
        except Exception as exc:
            logger.warning(f"digest {file_id} gagal: {type(exc).__name__}")

    thread = threading.Thread(target=work, name=f"digest-{file_id[:8]}", daemon=True)
    thread.start()
    return thread


def list_conversation_files(conversation_id: str) -> list:
    """File tersimpan pada percakapan ini (pada mode pohon: hanya yang terkait pesan di jalur aktif), terbaru dulu."""
    try:
        sql = (
            "SELECT id, name, mime_type, size, digest, created_at FROM chat_files "
            "WHERE conversation_id = ? AND status = 'stored'"
        )
        params: list = [conversation_id]
        from tree_mode import enabled as tree_mode_enabled
        if tree_mode_enabled():
            ids = [str(message["id"]) for message in rpc.conversation_active_path(conversation_id) if message.get("id")]
            if not ids:
                return []
            sql += f" AND message_id IN ({', '.join('?' for _ in ids)})"
            params.extend(ids)
        return db.rows(sql + " ORDER BY created_at DESC LIMIT ?", (*params, LIST_LIMIT))
    except Exception as exc:
        logger.warning(f"gagal memuat daftar file: {type(exc).__name__}")
        return []


_CONTROL_RE = re.compile(r"[\x00-\x1f\x7f\u2028\u2029]+")


def _one_line(value: Any, limit: int) -> str:
    """Satu baris polos: nama dan digest berasal dari berkas pengguna, jadi tanpa baris baru atau karakter kontrol yang bisa memalsukan baris daftar (21.7-7, D3-18)."""
    return redact_secrets(_CONTROL_RE.sub(" ", str(value or ""))).strip()[:limit]


def format_stored_files_block(rows: list) -> str:
    """Teks untuk prompt; string kosong bila tidak ada file. Full access: tanpa ringkasan, isi berkas baru masuk lewat tool (31d.1)."""
    if not rows:
        return ""
    bare = work_mode.full_access_active()
    if not bare and any(row.get("digest") not in (None, "", NO_DIGEST_NOTE) for row in rows):  # ringkasan isi berkas ikut prompt: giliran sudah membaca isi luar (31d.1)
        run_context.mark_external("attachment")
    lines = []
    for row in rows:
        size_kb = max(1, round(int(row.get("size") or 0) / 1024))
        date = str(row.get("created_at") or "")[:10]
        digest = _one_line(row.get("digest") or "(ringkasan belum tersedia)", MAX_LISTED_DIGEST_CHARS)
        mime = _one_line(base_mime(row.get("mime_type")) or "?", 80)
        name = _one_line(row.get("name"), MAX_LISTED_NAME_CHARS).replace("|", "/")
        lines.append(f'- id={row["id"]} | {name} | {size_kb} KB | {date}' if bare else f'- id={row["id"]} | {name} | {mime} | {size_kb} KB | {date} | {digest}')
    return "\n".join(lines)


OPEN_FILE_DECL = FunctionDeclaration(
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

OPEN_FILE_TOOL = Tool(function_declarations=[OPEN_FILE_DECL])
OPEN_FILE_TOOL_NAMES = {"open_file"}


def dispatch_open_file_tool_call(
    args: Dict[str, Any],
    answer: Optional[Callable[..., Optional[str]]] = None,
) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
    file_id = str((args or {}).get("file_id") or "").strip()
    question = str((args or {}).get("question") or "").strip()
    if not file_id or not question:
        return {"error": "file_id dan question wajib diisi."}, None
    try:
        row = db.row("SELECT name, mime_type, storage_path, status, conversation_id FROM chat_files WHERE id = ?", (file_id,))
        if not row or row.get("status") != "stored" or not row.get("storage_path"):
            return {"error": "File tidak ditemukan atau sudah kedaluwarsa. Minta pengguna mengunggah ulang."}, None
        current = run_context.current().conversation_id
        if current and row.get("conversation_id") and row["conversation_id"] != current:  # hanya berkas percakapan ini (21.7-7, D3-17)
            return {"error": "File tidak ditemukan di percakapan ini."}, None
        if not inline_supported(row.get("mime_type")):
            return {"error": "Jenis file ini tidak bisa dibuka ulang oleh tool. Minta pengguna menempelkan bagian yang relevan atau mengirim file itu lagi dalam bentuk teks, PDF, atau gambar."}, None
        data = read_blob(row["storage_path"])
        ask = answer or _ask
        text = ask([OPEN_FILE_MODEL], data, base_mime(row["mime_type"]), f"Nama file: {_one_line(row['name'], MAX_LISTED_NAME_CHARS)}\n\n{question}")
        if not text:
            return {"error": "Gagal membaca file saat ini."}, None
        run_context.mark_external("attachment")  # isi lampiran masuk giliran ini (31d.1)
        return {"file": row["name"], "answer": text[:ANSWER_MAX_CHARS]}, None
    except Exception as exc:
        logger.warning(f"open_file gagal: {type(exc).__name__}")
        return {"error": "Gagal membaca file saat ini."}, None
