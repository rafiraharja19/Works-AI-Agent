"""Tool ``request_connection`` dan kartu Connect (Fase 26c.1–26c.2, ADR ``docs/ARCHITECTURE.md`` §13).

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
ALLOWED_ARGS = frozenset({"server", "reason"})
DESKTOP_CHANNELS = ("desktop",)  # keputusan pemilik 2026-12-04: web-remote tidak bisa mengelola MCP
SIGN_IN_LINK_CHANNELS = ("telegram", "whatsapp", "email")  # 26c.5: kanal pesan hanya meneruskan tautan sign-in OAuth sekali pakai
CARD_STATES = ("sign_in", "missing_env", "approve", "install")
CONNECT_ID, CANCEL_ID = "connect", "cancel"

_TITLES = {
    "sign_in": "Sign in to {name}",
    "missing_env": "{name} needs a key",
    "approve": "Approve {name}",
    "install": "Install {name}",
}
_PRIMARY_LABELS = {
    "sign_in": "Sign in",
    "missing_env": "Save and connect",
    "approve": "Approve and connect",
    "install": "Install",
}

REQUEST_CONNECTION = FunctionDeclaration(
    name=TOOL_NAME,
    description=(
        "Ask the user to connect an MCP connector that a task needs. Works shows a card where the user signs in, enters the connector's keys, "
        "approves a pending connector, or installs a connector from the Works catalog; you never see any key and cannot approve or install on your own. "
        "If the connector is already connected, the result lists its tools right away. Otherwise the result is the tools, cancelled, or failed:<code>. "
        "Call this tool ALONE (never together with another tool call in the same turn)."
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


def _catalog_mcp(server_id: str) -> Optional[dict[str, Any]]:
    import curated_catalog  # impor malas: modul katalog memuat banyak modul lain

    try:
        items = curated_catalog.all_items()
    except curated_catalog.CuratedError:
        return None
    for entry in items:
        if entry.get("id") == server_id and entry.get("kind") == "mcp":
            return entry
    return None


def _needs_reapproval(server: dict[str, Any], live: dict[str, Any]) -> bool:
    return bool(server.get("reapproval")) or live.get("error") in ("command_changed", "tools_changed")


def state_of(server_id: str) -> tuple[str, Optional[dict[str, Any]]]:
    """``(keadaan, baris server atau entri katalog)``. Selain keadaan ADR: ``disabled`` (ditolak/dimatikan pemilik), ``unavailable``
    (disetujui tetapi tidak tersambung, bukan soal kunci atau sign-in), ``unknown``."""
    server = mcp_store.get(server_id)
    if server is None:
        entry = _catalog_mcp(server_id)
        return ("install", entry) if entry is not None else ("unknown", None)
    if server["status"] == "pending":
        return "approve", server
    if server["status"] != "approved":
        return "disabled", server
    live = next((item for item in mcp_manager.manager.status() if item["id"] == server_id), {})
    if _needs_reapproval(server, live):
        return "approve", server
    if mcp_manager.missing_env(server):  # sebelum "connected": proses bisa hidup tanpa kunci yang dibutuhkannya
        return "missing_env", server
    if live.get("connected"):
        return "connected", server
    if server.get("auth") == "oauth":
        import mcp_oauth

        if live.get("error") == "needs_sign_in" or not mcp_oauth.has_tokens(server_id):
            return "sign_in", server
    return "unavailable", server


def _repo_owner(repo_url: str) -> str:
    repo = urlsplit(repo_url)
    return _clean(repo.path.strip("/").split("/")[0] or repo.hostname, 100)


def _host(item: dict[str, Any], *, catalog_entry: bool = False) -> str:
    """Host (http) atau penerbit/paket (stdio) untuk subjudul kartu. Dari data server dan katalog, tidak pernah dari argumen model."""
    if item["transport"] == "http":
        return _clean(urlsplit(item.get("url") or "").hostname, 100)
    if catalog_entry:
        return _repo_owner(item.get("repo") or "")
    import curated_catalog

    if curated_catalog.reviewed_read_tools(item) is not None:  # perintah persis sama dengan item katalog: tampilkan penerbitnya
        return _repo_owner(curated_catalog.find(item["id"])["repo"])
    return _clean(mcp_pin.package_spec(item.get("command"), item.get("args") or []) or ntpath.basename(item.get("command") or ""), 100)


def _command_line(item: dict[str, Any]) -> str:
    if item["transport"] == "stdio":
        raw = " ".join(str(part) for part in [item.get("command"), *(item.get("args") or [])] if part)
    else:
        raw = str(item.get("url") or "")
    return _clean(raw, 2048)


def _env_names(item: dict[str, Any], *, catalog_entry: bool = False) -> list[str]:
    names = ((item.get("requires") or {}).get("env") or []) if catalog_entry else (item.get("env_refs") or {}).keys()
    return sorted(str(name) for name in names if name)


def _api_hosts(entry: dict[str, Any]) -> list[str]:
    hosts = {str(host) for host in (entry.get("api_hosts") or []) if host}
    if entry.get("transport") == "http":
        url_host = (urlsplit(entry.get("url") or "").hostname or "").lower()
        if url_host:
            hosts.add(url_host)
    return sorted(hosts)


def _is_osv_malware(target: Optional[dict[str, Any]]) -> bool:
    """True bila paket server/katalog ini tercatat malware di cache OSV (tanpa panggilan jaringan)."""
    if not target or target.get("transport") != "stdio":
        return False
    import osv_check

    hit = osv_check.cached(target.get("command"), target.get("args") or [])
    return bool(hit and hit.get("status") == "malware")


def _connected(server_id: str) -> dict[str, Any]:
    return {"connected": True, "tools": mcp_manager.manager.tools_of(server_id)}


def _connect_payload(target: dict[str, Any], state: str, name: str) -> dict[str, Any]:
    catalog_entry = state == "install"
    payload: dict[str, Any] = {
        "server": target["id"],
        "name": name,
        "host": _host(target, catalog_entry=catalog_entry),
        "state": state,
        "missing_env": mcp_manager.missing_env(target) if state == "missing_env" else [],
    }
    if state == "approve":
        payload.update(
            {
                "transport": target["transport"],
                "command": _command_line(target),
                "auth": target.get("auth") or "none",
                "env": _env_names(target),
                "source": "installed",
                "reapproval": target.get("status") == "approved",
            }
        )
    elif state == "install":
        payload.update(
            {
                "transport": target["transport"],
                "command": _command_line(target),
                "auth": target.get("auth") or "none",
                "env": _env_names(target, catalog_entry=True),
                "api_hosts": _api_hosts(target),
                "source": "catalog",
            }
        )
    return payload


def _question(target: dict[str, Any], state: str, reason: str) -> dict[str, Any]:
    name = display_name(target["id"])
    title = _TITLES[state].format(name=name)
    primary = _PRIMARY_LABELS[state]
    return {
        "questions": [
            {
                "question": title,
                "header": "Connect",
                "multiSelect": False,
                "options": [{"id": CONNECT_ID, "label": primary, "tone": "primary"}, {"id": CANCEL_ID, "label": "Cancel", "tone": "neutral"}],
                "kind": approval_card.KIND_CONNECT,
                "tool": TOOL_NAME,
                "target": f"mcp:{target['id']}",
                "summary": name,
                "reason": reason,
                "connect": _connect_payload(target, state, name),
            }
        ]
    }


def dispatch(name: str, args: dict[str, Any]) -> tuple[dict[str, Any], None]:
    context = run_context.current()
    if context.subagent:
        return _error("not_available", "Subagents cannot connect connectors."), None
    if not isinstance(args, dict):
        return _error("invalid_arguments", "server (a connector id) and reason are required."), None
    unknown = set(args) - ALLOWED_ARGS
    if unknown:
        _audit(context, "blocked", "Connect: unexpected arguments refused", _clean(args.get("server"), 32), "invalid_arguments", extra_detail={"args": sorted(str(key)[:40] for key in unknown)[:5]})
        return _error("invalid_arguments", "Only server (a connector id) and reason are allowed."), None
    raw_server, raw_reason = args.get("server"), args.get("reason")
    reason = _clean(raw_reason, 300) if isinstance(raw_reason, str) else ""
    if not isinstance(raw_server, str) or not mcp_store.valid_id(raw_server) or not reason:
        return _error("invalid_arguments", "server (a connector id) and reason are required."), None
    server_id = raw_server
    state, target = state_of(server_id)
    if state == "connected":
        return _connected(server_id), None
    label = display_name(server_id)
    if state == "unknown":
        return _error("unknown_server", "There is no installed or catalog connector with that id."), None
    if state == "disabled":
        return _error("connector_disabled", f"The user turned {label} off. Ask them to enable it in Settings if the task needs it."), None
    if context.channel not in DESKTOP_CHANNELS:
        if not (context.channel in SIGN_IN_LINK_CHANNELS and state == "sign_in"):
            return _error("connect_needs_desktop", f"Open Works on your PC to connect {label}."), None
    if state not in CARD_STATES or target is None:
        return _error("connect_failed", f"{label} is set up but not responding. Ask the user to check it in Settings."), None
    if not context.conversation_id:
        return _error("not_available", "A connector can only be requested inside a conversation."), None
    if state == "sign_in":
        mcp_manager.manager.forget_attempt(server_id)  # percobaan lama tidak boleh terbaca sebagai hasil kartu ini
    summary = f"Connect {server_id}: {state}"
    _audit(context, "asked", summary, server_id, state)
    approval = {"tool": TOOL_NAME, "args": {"server": server_id, "reason": reason, "state": state}, "tier": "read", "summary": summary, "preview": reason, "question": _question(target, state, reason)}
    return {"__approval__": approval}, None


def _audit(context: Any, decision: str, summary: str, server_id: str, state: str, actor: Optional[str] = None, extra_detail: Optional[dict[str, Any]] = None) -> None:
    extra = {"actor": actor} if actor else {}
    detail: dict[str, Any] = {"server": server_id, "state": state}
    if extra_detail:
        detail.update(extra_detail)
    audit.record(TOOL_NAME, "read", decision, summary=summary, detail=detail, channel=context.channel, task_id=context.task_id, conversation_id=context.conversation_id, **extra)


def is_connected(approval: dict[str, Any]) -> bool:
    return state_of((approval.get("args") or {}).get("server") or "")[0] == "connected"


def resolve(approval: dict[str, Any]) -> dict[str, Any]:
    """Hasil tool untuk model, hanya dari keadaan server saat ini. Tanpa percobaan sambungan yang gagal atau blokir OSV, kartu dianggap dibatalkan."""
    args = approval.get("args") or {}
    server_id, asked = args.get("server") or "", args.get("state") or ""
    state, target = state_of(server_id)
    if state == "connected":
        result, outcome = _connected(server_id), "connected"
    elif _is_osv_malware(target):
        outcome = "failed:package_malware"
        result = {"result": outcome}
    elif state in ("sign_in", "unavailable"):
        code = mcp_manager.manager.failure(server_id, sign_in=(asked == "sign_in" or state == "sign_in"))
        outcome = f"failed:{code}" if code else "cancelled"
        result = {"result": outcome}
    else:
        outcome = "cancelled"
        result = {"result": outcome}
    _audit(run_context.current(), "approved" if state == "connected" else "denied", f"Connect {server_id}: {outcome}", server_id, outcome, actor="user")
    return result
