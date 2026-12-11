"""Tool ``request_secret`` dan kartu rahasia (Fase 26.3).

Model meminta sebuah rahasia (mis. API key); pengguna mengetiknya di kartu dan UI mengirim nilainya LANGSUNG ke
``POST /api/secrets/requests/{pending_id}`` (``fill``). Model hanya menerima ``secret:<name>`` atau ``cancelled``.
Nilai tidak pernah masuk argumen tool, jawaban kartu, state jeda, pesan, audit, log, atau event; satu-satunya tempatnya ``secret_store``.

Hasil untuk model dibaca dari penanda server di ``pending_action_results`` saja: isi jawaban kartu (termasuk teks bebas) diabaikan.
Kartu tidak kedaluwarsa (tanpa ``asked_at``).
"""

from __future__ import annotations

import os
import re
from typing import Any, Optional
from urllib.parse import urlsplit

import pending_tool_calls
import run_context
import secret_store
from providers.tools import FunctionDeclaration, Tool
from secret_redaction import redact_secrets
from store import audit, db

TOOL_NAME = "request_secret"
SECRET_TOOL_NAMES = frozenset({TOOL_NAME})
DESKTOP_CHANNELS = ("desktop", "web-remote")
SAVE_ID, REPLACE_ID, CANCEL_ID = "save_secret", "replace_secret", "cancel"
URL_LIMIT = 300

REQUEST_SECRET = FunctionDeclaration(
    name=TOOL_NAME,
    description=(
        "Ask the user for a secret (API key, token, password) that a task needs. The user types it into a private card; you never see the value. "
        "The result is only a reference like secret:<name>, or cancelled. Never ask the user to paste a secret in chat. "
        "Call this tool ALONE (never together with another tool call in the same turn)."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {
            "name": {"type": "STRING", "description": "Storage name: lowercase letters, digits, underscores; starts with a letter. Example: tavily_api_key."},
            "service": {"type": "STRING", "description": "Service the secret belongs to, shown to the user. Example: Tavily."},
            "reason": {"type": "STRING", "description": "Why it is needed, shown to the user."},
            "url": {"type": "STRING", "description": "Optional https page where the user can create or copy the secret. Example: https://app.tavily.com."},
        },
        "required": ["name", "service", "reason"],
    },
)
SECRET_TOOL = Tool(function_declarations=[REQUEST_SECRET])


class RequestError(Exception):
    """Permintaan pengisian kartu ditolak. Pesan tidak pernah memuat nilai."""

    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status, self.code = status, code


def _error(code: str, message: str) -> dict[str, Any]:
    return {"error": code, "message": message}


def _clean(value: Any, limit: int) -> str:
    return redact_secrets(" ".join(str(value or "").split()))[:limit]  # satu baris: teks model tidak bisa menyusun ulang isi kartu


def _https_url(value: Any) -> Optional[str]:
    """Tautan "Get a key" dari model (tidak tepercaya): hanya https dengan host ASCII biasa, tanpa kredensial; selain itu dibuang."""
    if not isinstance(value, str) or len(value) > URL_LIMIT or not value.isascii() or any(c <= " " or c in "\\\x7f" for c in value):
        return None
    try:
        parts = urlsplit(value)
        parts.port  # noqa: B018 -- port tidak sah melempar ValueError
    except ValueError:
        return None
    if parts.scheme != "https" or "@" in parts.netloc or not re.fullmatch(r"[a-z0-9.-]+", parts.hostname or ""):
        return None
    return value if redact_secrets(value) == value else None


def exists(name: str) -> bool:
    """Ada nilai yang akan tertimpa atau dikalahkan: tersimpan di aplikasi (walau tak terdekripsi) atau di lingkungan."""
    return db.scalar("SELECT 1 FROM secrets WHERE name = ?", (name,)) is not None or bool(os.getenv(name.upper()))


def _question(name: str, service: str, reason: str, replacing: bool, url: Optional[str] = None) -> dict[str, Any]:
    text = f"{service} needs a secret. It will be saved as secret:{name}. The model never sees the value.\n\nReason: {reason}"
    if replacing:
        text += f"\n\nA value for secret:{name} already exists. Saving replaces it."
        save = {"id": REPLACE_ID, "label": "Replace", "description": "Overwrite the existing value.", "tone": "danger"}
    else:
        save = {"id": SAVE_ID, "label": "Save", "description": "Store the value you typed.", "tone": "primary"}
    return {
        "questions": [
            {
                "question": text,
                "header": "Secret",
                "multiSelect": False,
                "options": [save, {"id": CANCEL_ID, "label": "Cancel", "description": "Do not provide it.", "tone": "neutral"}],
                "tool": TOOL_NAME,
                "target": f"secret:{name}",
                "summary": service,
                "reason": reason,
                **({"url": url} if url else {}),
            }
        ]
    }


def dispatch(name: str, args: dict[str, Any]) -> tuple[dict[str, Any], None]:
    context = run_context.current()
    if context.subagent:
        return _error("not_available", "Subagents cannot request secrets."), None
    if context.channel not in DESKTOP_CHANNELS:
        return _error("secret_needs_desktop", "A secret cannot be requested from this channel. Tell the user: for their safety, keys can only be entered on their computer or the Works remote page, not in chat. They should open Works to add it, then ask again. Do not ask them to send it here."), None
    args = args if isinstance(args, dict) else {}
    secret_name = args.get("name")
    if not isinstance(secret_name, str) or not secret_store.NAME_RE.match(secret_name):
        return _error("invalid_arguments", "name must use lowercase letters, digits, or underscores (at most 64) and start with a letter."), None
    service, reason = _clean(args.get("service"), 100), _clean(args.get("reason"), 300)
    if not service or not reason:
        return _error("invalid_arguments", "service and reason are required."), None
    if not context.conversation_id:
        return _error("not_available", "A secret can only be requested inside a conversation."), None
    summary = f"Secret for {service}: secret:{secret_name}"
    audit.record(TOOL_NAME, "read", "asked", summary=summary, detail={"name": secret_name}, channel=context.channel, task_id=context.task_id, conversation_id=context.conversation_id)
    approval = {"tool": TOOL_NAME, "args": {"name": secret_name, "service": service, "reason": reason}, "tier": "read", "summary": summary, "preview": reason, "question": _question(secret_name, service, reason, exists(secret_name), _https_url(args.get("url")))}
    return {"__approval__": approval}, None


def fill(pending_id: str, value: Any, overwrite: Any) -> str:
    """Simpan nilai dari kartu yang masih menunggu; kembalikan nama rahasia. Nama diambil dari state server, bukan dari permintaan."""
    with secret_store.atomic():  # cek dan tulis satu transaksi: jawaban kartu (klaim baris) tidak bisa menyela
        row = db.row("SELECT conversation_id, state, status FROM pending_tool_calls WHERE id = ?", (pending_id,))
        state = row.get("state") if row else None
        approval = state.get("approval") if isinstance(state, dict) else None
        if not isinstance(approval, dict) or approval.get("tool") != TOOL_NAME:
            raise RequestError(404, "secret_request_not_found", "That secret request was not found or is no longer valid.")
        if row["status"] != "pending" or pending_tool_calls.load_action_result(pending_id) is not None:
            raise RequestError(409, "secret_request_closed", "That secret request has already been answered.")
        name = approval["args"]["name"]
        if exists(name) and overwrite is not True:
            raise RequestError(409, "secret_exists", f"secret:{name} already has a value. Confirm that you want to replace it.")
        if not isinstance(value, str):
            raise RequestError(400, "invalid_secret_value", "The value must be text.")
        try:
            secret_store.put(name, value)
        except secret_store.SecretError as exc:
            raise RequestError(400, "invalid_secret_value", str(exc)) from None
        except UnicodeError:  # surogat tunggal dari JSON; pesan asli memuat potongan nilai
            raise RequestError(400, "invalid_secret_value", "The value contains characters that cannot be stored.") from None
        # shortcut: penanda ikut dibersihkan setelah 2 hari (save_action_result); kartu yang diisi tetapi baru dijawab sesudahnya melapor cancelled.
        marker = {"saved": name}
        pending_tool_calls.save_action_result(pending_id, row["conversation_id"], TOOL_NAME, marker)
        if pending_tool_calls.load_action_result(pending_id) != marker:
            raise RequestError(503, "secret_not_saved", "The secret could not be saved. Try again.")
    return name


def saved_name(approval: dict[str, Any], pending_id: Optional[str]) -> Optional[str]:
    name = (approval.get("args") or {}).get("name")
    marker = pending_tool_calls.load_action_result(pending_id) or {}
    return name if name and marker.get("saved") == name else None


def resolve(approval: dict[str, Any], pending_id: Optional[str]) -> dict[str, Any]:
    """Hasil tool untuk model. Hanya penanda server yang menentukan; jawaban kartu tidak dibaca."""
    context = run_context.current()
    name = saved_name(approval, pending_id)
    requested = (approval.get("args") or {}).get("name")
    audit.record(TOOL_NAME, "read", "approved" if name else "denied", summary=f"secret:{requested} {'saved' if name else 'cancelled'}", detail={"name": requested}, channel=context.channel, task_id=context.task_id, conversation_id=context.conversation_id, actor="user")
    return {"result": f"secret:{name}" if name else "cancelled"}
