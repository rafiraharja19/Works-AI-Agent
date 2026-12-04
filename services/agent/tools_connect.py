"""Tool ``request_connection`` dan kartu Connect (Fase 26c.1, ADR ``docs/ARCHITECTURE.md`` §13).

Model hanya memberi id server dan alasan pendek. Keadaan (``sign_in``, ``missing_env``, ``approve``, ``install``, ``connected``) ditentukan dari
registri server, katalog, dan ``mcp_manager``. Tool ini tidak menyetujui, memasang, atau menyambung apa pun: aksi dilakukan pemilik di kartu.
Hasil saat resume dibaca dari keadaan server saat itu; isi jawaban kartu diabaikan. Nilai env tidak pernah masuk argumen, kartu, hasil, atau audit.
"""

from __future__ import annotations

import ntpath
from typing import Any, Optional
from urllib.parse import urlsplit

import approval_card
import mcp_manager
import mcp_pin
import run_context
from providers.tools import FunctionDeclaration, Tool
from secret_redaction import redact_secrets
from store import audit
from store import mcp as mcp_store

TOOL_NAME = "request_connection"
CONNECT_TOOL_NAMES = frozenset({TOOL_NAME})
DESKTOP_CHANNELS = ("desktop",)  # keputusan pemilik 2026-12-04: web-remote tidak bisa mengelola MCP
CARD_STATES = ("sign_in", "missing_env")
LATER_STATES = ("approve", "install")  # kartu keadaan ini dikerjakan di 26c.2
CONNECT_ID, CANCEL_ID = "connect", "cancel"

REQUEST_CONNECTION = FunctionDeclaration(
    name=TOOL_NAME,
    description=(
        "Ask the user to connect an MCP connector that a task needs. Works shows a card where the user signs in or enters the connector's keys; "
        "you never see any key. If the connector is already connected, the result lists its tools right away. Otherwise the result is the tools, "
        "cancelled, or failed:<code>. Call this tool ALONE (never together with another tool call in the same turn)."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {
            "server": {"type": "STRING", "description": "Id of an installed connector (see capabilities_overview) or of a catalog connector. Example: notion."},
            "reason": {"type": "STRING", "description": "Why it is needed, shown to the user."},
        },
        "required": ["server", "reason"],
    },
)
CONNECT_TOOL = Tool(function_declarations=[REQUEST_CONNECTION])


def _error(code: str, message: str) -> dict[str, Any]:
    return {"error": code, "message": message}


def _clean(value: Any, limit: int) -> str:
    return redact_secrets(" ".join(str(value or "").split()))[:limit]


def display_name(server_id: str) -> str:
    return " ".join(part.capitalize() for part in server_id.split("-") if part)


def _in_catalog(server_id: str) -> bool:
    import curated_catalog  # impor malas: modul katalog memuat banyak modul lain

    return any(entry["id"] == server_id and entry["kind"] == "mcp" for entry in curated_catalog.all_items())


def state_of(server_id: str) -> tuple[str, Optional[dict[str, Any]]]:
    """``(keadaan, baris server)``. Selain keadaan ADR: ``disabled`` (ditolak/dimatikan pemilik), ``unavailable`` (disetujui tetapi tidak
    tersambung, bukan soal kunci atau sign-in), ``unknown``."""
    server = mcp_store.get(server_id)
    if server is None:
        return ("install" if _in_catalog(server_id) else "unknown"), None
    if server["status"] == "pending":
        return "approve", server
    if server["status"] != "approved":
        return "disabled", server
    if mcp_manager.missing_env(server):  # sebelum "connected": proses bisa hidup tanpa kunci yang dibutuhkannya
        return "missing_env", server
    live = next((item for item in mcp_manager.manager.status() if item["id"] == server_id), {})
    if live.get("connected"):
        return "connected", server
    if live.get("error") in ("command_changed", "tools_changed"):
        return "approve", server
    if server.get("auth") == "oauth":
        import mcp_oauth

        if live.get("error") == "needs_sign_in" or not mcp_oauth.has_tokens(server_id):
            return "sign_in", server
    return "unavailable", server


def _host(server: dict[str, Any]) -> str:
    """Host (http) atau penerbit/paket (stdio) untuk subjudul kartu. Dari data server dan katalog, tidak pernah dari argumen model."""
    if server["transport"] == "http":
        return _clean(urlsplit(server.get("url") or "").hostname, 100)
    import curated_catalog

    if curated_catalog.reviewed_read_tools(server) is not None:  # perintah persis sama dengan item katalog: tampilkan penerbitnya
        repo = urlsplit(curated_catalog.find(server["id"])["repo"])
        return _clean(repo.path.strip("/").split("/")[0] or repo.hostname, 100)
    return _clean(mcp_pin.package_spec(server.get("command"), server.get("args") or []) or ntpath.basename(server.get("command") or ""), 100)


def _connected(server_id: str) -> dict[str, Any]:
    return {"connected": True, "tools": mcp_manager.manager.tools_of(server_id)}


def _question(server: dict[str, Any], state: str, reason: str) -> dict[str, Any]:
    name = display_name(server["id"])
    title = f"Sign in to {name}" if state == "sign_in" else f"{name} needs a key"
    primary = "Sign in" if state == "sign_in" else "Save and connect"
    return {
        "questions": [
            {
                "question": title,
                "header": "Connect",
                "multiSelect": False,
                "options": [{"id": CONNECT_ID, "label": primary, "tone": "primary"}, {"id": CANCEL_ID, "label": "Cancel", "tone": "neutral"}],
                "kind": approval_card.KIND_CONNECT,
                "tool": TOOL_NAME,
                "target": f"mcp:{server['id']}",
                "summary": name,
                "reason": reason,
                "connect": {
                    "server": server["id"],
                    "name": name,
                    "host": _host(server),
                    "state": state,
                    "missing_env": mcp_manager.missing_env(server) if state == "missing_env" else [],
                },
            }
        ]
    }


def dispatch(name: str, args: dict[str, Any]) -> tuple[dict[str, Any], None]:
    context = run_context.current()
    if context.subagent:
        return _error("not_available", "Subagents cannot connect connectors."), None
    args = args if isinstance(args, dict) else {}
    server_id, reason = args.get("server"), _clean(args.get("reason"), 300)
    if not isinstance(server_id, str) or not mcp_store.valid_id(server_id) or not reason:
        return _error("invalid_arguments", "server (a connector id) and reason are required."), None
    state, server = state_of(server_id)
    if state == "connected":
        return _connected(server_id), None
    label = display_name(server_id)
    if state == "unknown":
        return _error("unknown_server", "There is no installed or catalog connector with that id."), None
    if state == "disabled":
        return _error("connector_disabled", f"The user turned {label} off. Ask them to enable it in Settings if the task needs it."), None
    if context.channel not in DESKTOP_CHANNELS:  # 26c.5 meneruskan tautan sign_in
        return _error("connect_needs_desktop", f"Open Works on your PC to connect {label}."), None
    if state in LATER_STATES:
        return _error("not_supported_yet", f"{label} needs to be {'installed' if state == 'install' else 'approved'} first. Ask the user to do that in Settings."), None
    if state not in CARD_STATES:
        return _error("connect_failed", f"{label} is set up but not responding. Ask the user to check it in Settings."), None
    if not context.conversation_id:
        return _error("not_available", "A connector can only be requested inside a conversation."), None
    if state == "sign_in":
        mcp_manager.manager.forget_attempt(server_id)  # percobaan lama tidak boleh terbaca sebagai hasil kartu ini
    summary = f"Connect {server_id}: {state}"
    _audit(context, "asked", summary, server_id, state)
    approval = {"tool": TOOL_NAME, "args": {"server": server_id, "reason": reason, "state": state}, "tier": "read", "summary": summary, "preview": reason, "question": _question(server, state, reason)}
    return {"__approval__": approval}, None


def _audit(context: Any, decision: str, summary: str, server_id: str, state: str, actor: Optional[str] = None) -> None:
    extra = {"actor": actor} if actor else {}
    audit.record(TOOL_NAME, "read", decision, summary=summary, detail={"server": server_id, "state": state}, channel=context.channel, task_id=context.task_id, conversation_id=context.conversation_id, **extra)


def is_connected(approval: dict[str, Any]) -> bool:
    return state_of((approval.get("args") or {}).get("server") or "")[0] == "connected"


def resolve(approval: dict[str, Any]) -> dict[str, Any]:
    """Hasil tool untuk model, hanya dari keadaan server saat ini. Tanpa percobaan sambungan yang gagal, kartu dianggap dibatalkan."""
    args = approval.get("args") or {}
    server_id, asked = args.get("server") or "", args.get("state") or ""
    state, _ = state_of(server_id)
    if state == "connected":
        result, outcome = _connected(server_id), "connected"
    else:
        code = mcp_manager.manager.failure(server_id, sign_in=asked == "sign_in") if state in ("sign_in", "unavailable", "approve") else None
        outcome = f"failed:{code}" if code else "cancelled"
        result = {"result": outcome}
    _audit(run_context.current(), "approved" if state == "connected" else "denied", f"Connect {server_id}: {outcome}", server_id, outcome, actor="user")
    return result
