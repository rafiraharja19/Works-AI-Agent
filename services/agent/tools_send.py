"""Tool ``send_message`` (Fase 15.6-c): agent mengirim teks, berkas, atau suara KE RUTE PERCAKAPAN YANG SEDANG BERJALAN, tidak ke tempat lain.

Tool ini sengaja tidak punya argumen tujuan. Tujuan selalu diturunkan dari konteks tugas (``run_context``: kanal + id rute yang mengawali percakapan):

* ``telegram``: chat Telegram yang sedang berbicara dengan agent (harus masih ada di daftar putih ID);
* kanal lain (desktop, web-remote, jadwal, webhook): notifikasi di aplikasi (riwayat + desktop); berkas dan suara hanya didukung di Telegram.

Argumen apa pun yang menyebut tujuan (``chat_id``, ``to``, ``channel``, ...) ditolak. Teks langsung dikirim (maks 5 pesan per tugas); BERKAS
meninggalkan komputer lewat layanan pihak ketiga, jadi selalu lewat kartu persetujuan yang menyebut berkas dan tujuannya, dan hanya dari folder
yang diizinkan (bukan berkas rahasia, maks 10 MB). Tujuan dikunci saat kartu dibuat, bukan saat dijawab. Tidak tersedia untuk subagent.
"""

from __future__ import annotations

import asyncio
import logging
import mimetypes
import os
from typing import Any, Optional

import run_context
import upload_limits
from permissions import PermissionDenied, is_link_like, is_secret_filename, resolve_path
from providers.tools import FunctionDeclaration, Tool
from secret_redaction import redact_secrets
from store import audit
from store import jobs as job_store

logger = logging.getLogger(__name__)

MAX_PER_TASK = 5
MAX_TEXT_CHARS = 3800
MAX_SPEECH_CHARS = 1200
DELIVER_TIMEOUT = 60.0
NOTIFY_CHANNELS = ("history", "desktop")
ALLOWED_ARGS = frozenset({"text", "file_path", "speech"})

SEND_MESSAGE = FunctionDeclaration(
    name="send_message",
    description=(
        "Kirim pesan ke percakapan yang SEDANG berjalan lewat salurannya (mis. chat Telegram pengguna; di aplikasi desktop berupa notifikasi). Tidak ada "
        "argumen tujuan dan tidak bisa mengirim ke tempat lain. text = pesan singkat (berguna untuk kabar kemajuan tugas panjang); file_path = berkas di folder "
        "yang diizinkan (Telegram saja, butuh persetujuan pengguna); speech = teks pendek yang dibacakan sebagai suara (Telegram saja). Isi minimal satu. Maks 5 per tugas. "
        "Pakai file_path bila pengguna meminta berkas yang SUDAH ADA dikirim kepadanya (mis. 'kirim laporan.pdf ke saya'); jangan membuat dokumen baru sebagai gantinya."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {
            "text": {"type": "STRING", "description": f"Pesan teks (maks {MAX_TEXT_CHARS} karakter)."},
            "file_path": {"type": "STRING", "description": "Jalur berkas yang akan dikirim (folder yang diizinkan, maks 10 MB)."},
            "speech": {"type": "STRING", "description": f"Teks yang dibacakan (maks {MAX_SPEECH_CHARS} karakter)."},
        },
    },
)
SEND_TOOL = Tool(function_declarations=[SEND_MESSAGE])
SEND_TOOL_NAMES = {"send_message"}

_sent: dict[str, int] = {}


def _error(code: str, message: str) -> dict[str, Any]:
    return {"error": code, "message": message}


def _route() -> tuple[str, Optional[str]]:
    context = run_context.current()
    return context.channel, context.route


def _audit(decision: str, summary: str, detail: Optional[dict[str, Any]] = None) -> None:
    context = run_context.current()
    try:
        audit.record("send_message", "network", decision, summary=summary[:200], detail=detail, channel=context.channel, task_id=context.task_id, conversation_id=context.conversation_id)
    except Exception:  # noqa: BLE001
        logger.warning("gagal menulis audit_log untuk send_message")


def _telegram_target(route: Optional[str]) -> Optional[int]:
    """ID chat Telegram dari rute, atau None bila bukan ID yang masih diizinkan."""
    from store import remote

    if not route or not route.lstrip("-").isdigit():
        return None
    chat_id = int(route)
    return chat_id if remote.telegram_allowed(chat_id) else None


def _check_file(path_text: Any) -> tuple[Optional[str], Optional[dict[str, Any]]]:
    """(jalur kanonik, None) atau (None, galat). Hanya folder diizinkan, bukan berkas rahasia/pintasan, ukuran dibatasi."""
    if not isinstance(path_text, str) or not path_text.strip():
        return None, _error("invalid_arguments", "file_path must be a path.")
    try:
        resolved = resolve_path(path_text.strip(), "read")
    except PermissionDenied as exc:
        return None, _error("permission_denied", str(exc))
    if not resolved.is_file() or is_link_like(resolved):
        return None, _error("not_a_file", "file_path must be a regular file.")
    if is_secret_filename(resolved.name):
        return None, _error("secret_file", "That file looks like it holds secrets and is not sent.")
    size = resolved.stat().st_size
    if size == 0 or size > upload_limits.MAX_UPLOAD_FILE_BYTES:
        return None, _error("file_size", f"The file must be between 1 byte and {upload_limits.MAX_UPLOAD_FILE_BYTES // upload_limits.MB} MB.")
    return str(resolved), None


def dispatch_send_tool_call(name: str, args: dict[str, Any]) -> tuple[dict[str, Any], None]:
    args = args if isinstance(args, dict) else {}
    if name != "send_message":
        return _error("unknown_tool", f"Unknown tool: {name}"), None
    context = run_context.current()
    if context.subagent:
        return _error("not_available", "Subagents cannot send messages."), None
    unknown = set(args) - ALLOWED_ARGS
    if unknown:
        _audit("blocked", "other destinations are refused", {"args": sorted(unknown)[:5]})
        return _error("destination_not_allowed", "send_message can only send to the conversation that is running now; it has no destination argument."), None
    text, file_path, speech = args.get("text"), args.get("file_path"), args.get("speech")
    if not any(isinstance(v, str) and v.strip() for v in (text, file_path, speech)):
        return _error("invalid_arguments", "Give text, file_path or speech."), None
    for value, limit, label in ((text, MAX_TEXT_CHARS, "text"), (speech, MAX_SPEECH_CHARS, "speech")):
        if value is not None and (not isinstance(value, str) or len(value) > limit):
            return _error("invalid_arguments", f"{label} must be a string of at most {limit} characters."), None
    channel, route = _route()
    is_telegram = channel == "telegram"
    if is_telegram and _telegram_target(route) is None:
        _audit("blocked", "Telegram route is not allowed")
        return _error("route_unavailable", "This Telegram chat is no longer allowed, so nothing was sent."), None
    if (file_path or speech) and not is_telegram:
        return _error("not_supported_here", "Files and audio can only be sent to a Telegram chat. Send text instead."), None
    key = context.task_id or ""
    if _sent.get(key, 0) >= MAX_PER_TASK:
        _audit("blocked", "per-task limit")
        return _error("limit_reached", f"At most {MAX_PER_TASK} messages per task."), None
    path = None
    if isinstance(file_path, str) and file_path.strip():
        path, problem = _check_file(file_path)
        if problem:
            _audit("blocked", f"file refused: {problem['error']}")
            return problem, None
        import tools_local

        request = {"file_path": path, "text": redact_secrets(text or "")[:MAX_TEXT_CHARS] or None, "speech": None, "channel": channel, "route": route}
        label = os.path.basename(path)
        return tools_local.request_approval("send_message", request, f"Send the file {label} to your Telegram chat", f"File: {path}\nSize: {os.path.getsize(path)} bytes\nIt leaves this computer through Telegram."), None
    outcome = _deliver({"text": redact_secrets(text or "")[:MAX_TEXT_CHARS] or None, "speech": redact_secrets(speech or "")[:MAX_SPEECH_CHARS] or None, "file_path": None, "channel": channel, "route": route})
    if outcome.get("ok"):
        if len(_sent) > 500:
            _sent.clear()
        _sent[key] = _sent.get(key, 0) + 1
    return outcome, None


def apply(args: dict[str, Any]) -> dict[str, Any]:
    """Kirim berkas yang sudah disetujui ke tujuan yang dikunci saat kartu dibuat. Diperiksa ulang; tidak pernah melempar."""
    try:
        path, problem = _check_file(args.get("file_path"))
        if problem:
            return problem
        outcome = _deliver({**args, "file_path": path})
        if outcome.get("ok"):
            key = run_context.current().task_id or ""
            _sent[key] = _sent.get(key, 0) + 1
        return outcome
    except Exception as exc:  # noqa: BLE001
        logger.warning("send_message apply gagal: %s", type(exc).__name__)
        return _error("send_failed", "The message could not be sent.")


def _deliver(request: dict[str, Any]) -> dict[str, Any]:
    channel, route = request.get("channel"), request.get("route")
    try:
        if channel == "telegram":
            chat_id = _telegram_target(route)
            if chat_id is None:
                return _error("route_unavailable", "This Telegram chat is no longer allowed, so nothing was sent.")
            return _deliver_telegram(chat_id, request)
        text = request.get("text")
        if not text:
            return _error("not_supported_here", "Files and audio can only be sent to a Telegram chat. Send text instead.")
        for target in NOTIFY_CHANNELS:
            job_store.add_notification(target, "completed", "Message from the agent", text[:900])
        _audit("allowed", f"message to the app notification ({len(text)} characters)", {"channel": channel})
        return {"ok": True, "delivered_to": "app notification"}
    except Exception as exc:  # noqa: BLE001
        logger.warning("send_message gagal: %s", type(exc).__name__)
        _audit("failed", f"delivery failed ({type(exc).__name__})")
        return _error("send_failed", "The message could not be sent.")


def _deliver_telegram(chat_id: int, request: dict[str, Any]) -> dict[str, Any]:
    import telegram_gateway

    service = telegram_gateway.ACTIVE_SERVICE
    gateway = service.gateway if service is not None else None
    loop = service.loop if service is not None else None
    if gateway is None or loop is None or not loop.is_running():
        return _error("telegram_not_running", "The Telegram channel is not running, so nothing was sent.")
    file = None
    if request.get("file_path"):
        path = request["file_path"]
        with open(path, "rb") as handle:
            data = handle.read(upload_limits.MAX_UPLOAD_FILE_BYTES + 1)
        if len(data) > upload_limits.MAX_UPLOAD_FILE_BYTES:
            return _error("file_size", "The file is too large.")
        file = (os.path.basename(path), mimetypes.guess_type(path)[0] or "application/octet-stream", data)
    future = asyncio.run_coroutine_threadsafe(gateway.send_to_chat(chat_id, text=request.get("text"), file=file, speech=request.get("speech")), loop)
    sent = future.result(DELIVER_TIMEOUT)
    _audit("allowed", f"message to the Telegram chat ({', '.join(sent)})", {"parts": sent, "file": os.path.basename(request["file_path"]) if request.get("file_path") else None})
    return {"ok": True, "delivered_to": "telegram", "sent": sent}


def reset_counters() -> None:
    _sent.clear()
