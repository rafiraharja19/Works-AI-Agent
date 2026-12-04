"""Registri server MCP (tabel ``mcp_servers``, Fase 4). Hanya status ``approved`` yang boleh dijalankan."""

from __future__ import annotations

import json
import re
from typing import Any, Optional

import mcp_pin
import secret_patterns
from store import db

_ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,31}$")


def valid_id(server_id: Any) -> bool:
    return isinstance(server_id, str) and _ID.fullmatch(server_id) is not None


def add_server(
    server_id: str,
    transport: str,
    *,
    command: Optional[str] = None,
    args: Optional[list[str]] = None,
    cwd: Optional[str] = None,
    url: Optional[str] = None,
    env_refs: Optional[dict[str, str]] = None,
    trust: str = "ask",
    auth: str = "none",
) -> dict[str, Any]:
    """Daftarkan server dengan status ``pending`` (belum dijalankan sampai pengguna menyetujui)."""
    if not _ID.match(server_id or ""):
        raise ValueError("the server id must use lowercase letters, digits, or hyphens, at most 32 characters")
    if transport not in ("stdio", "http"):
        raise ValueError("transport must be 'stdio' or 'http'")
    if trust not in ("read", "ask"):
        raise ValueError("trust must be 'read' or 'ask'")
    if auth not in ("none", "oauth"):
        raise ValueError("auth must be 'none' or 'oauth'")
    if auth == "oauth":
        if transport != "http":
            raise ValueError("OAuth is only for http servers")
        if not (url or "").startswith("https://") and not re.match(r"^http://(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(/|$)", url or ""):
            raise ValueError("an OAuth server needs an https url (http only for localhost)")
    if transport == "stdio" and not (command or "").strip():
        raise ValueError("a stdio server needs a command")
    if transport == "http" and not (url or "").startswith(("http://", "https://")):
        raise ValueError("an http server needs an http(s) url")
    for name, ref in (env_refs or {}).items():
        if not re.match(r"^[A-Za-z_][A-Za-z0-9_]*$", name) or not str(ref).startswith(("env:", "secret:")):
            raise ValueError("env_refs must be {NAME: 'env:SOURCE'} or {NAME: 'secret:name'}; secret values are not stored")
    denied = secret_patterns.denied_env_refs(env_refs)
    if denied:
        raise ValueError("env_refs cannot map application secrets: " + "; ".join(f"{name} ({reason})" for name, reason in sorted(denied.items())))
    if transport == "stdio":
        problem = mcp_pin.pin_problem(command, args or [])
        if problem:
            raise ValueError(problem)
    db.insert(
        "mcp_servers",
        {
            "id": server_id,
            "transport": transport,
            "command": command if transport == "stdio" else None,
            "args": json.dumps(list(args or [])),
            "cwd": cwd,
            "url": url if transport == "http" else None,
            "env_refs": json.dumps(env_refs or {}),
            "trust": trust,
            "auth": auth,
        },
    )
    return get(server_id)  # type: ignore[return-value]


def _decode(row: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    if row is None:
        return None
    row = dict(row)
    for key, default in (("args", []), ("env_refs", {})):
        value = row.get(key)
        row[key] = json.loads(value) if isinstance(value, str) else (value if value is not None else default)
    return row


def get(server_id: str) -> Optional[dict[str, Any]]:
    return _decode(db.row("SELECT * FROM mcp_servers WHERE id = ?", (server_id,)))


def list_servers(status: Optional[str] = None) -> list[dict[str, Any]]:
    if status:
        rows = db.rows("SELECT * FROM mcp_servers WHERE status = ? ORDER BY id", (status,))
    else:
        rows = db.rows("SELECT * FROM mcp_servers ORDER BY id")
    return [_decode(r) for r in rows]  # type: ignore[misc]


def set_status(server_id: str, status: str) -> bool:
    if status not in ("pending", "approved", "denied", "disabled"):
        raise ValueError("the status is not valid")
    approved_at = db.now_iso() if status == "approved" else None
    if status == "approved":
        # Menyetujui = menerima perintah dan versi yang tersimpan SEKARANG; hash daftar tool dipasang pada sambungan berikutnya.
        server = get(server_id)
        if server is None:
            return False
        return (
            db.execute(
                "UPDATE mcp_servers SET status = ?, approved_at = ?, pinned_command = ?, pinned_version = ?, tools_hash = NULL, reapproval = 0 WHERE id = ?",
                (status, approved_at, mcp_pin.canonical_command(server["transport"], server.get("command"), server.get("url"), server["args"]), mcp_pin.pinned_version(server.get("command"), server["args"]), server_id),
            ).rowcount
            > 0
        )
    return db.execute("UPDATE mcp_servers SET status = ?, approved_at = ? WHERE id = ?", (status, approved_at, server_id)).rowcount > 0


def pin_tools(server_id: str, digest: str) -> None:
    """Pasang hash daftar tool pertama setelah persetujuan (hanya bila belum ada)."""
    db.execute("UPDATE mcp_servers SET tools_hash = ? WHERE id = ? AND tools_hash IS NULL", (digest, server_id))


def _write_env_refs(server_id: str, env_refs: dict[str, str]) -> None:
    db.execute("UPDATE mcp_servers SET env_refs = ? WHERE id = ?", (json.dumps(env_refs), server_id))


def set_env_ref(server_id: str, name: str, ref: str) -> None:
    """Petakan satu variabel env ke ``ref`` (aturan yang sama dengan ``add_server``: bentuk ref dan larangan rahasia aplikasi)."""
    server = get(server_id)
    if server is None:
        raise LookupError(server_id)
    if not re.match(r"^[A-Za-z_][A-Za-z0-9_]*$", name) or not str(ref).startswith(("env:", "secret:")):
        raise ValueError("env_refs must be {NAME: 'env:SOURCE'} or {NAME: 'secret:name'}; secret values are not stored")
    reason = secret_patterns.denied_ref_reason(ref)
    if reason:
        raise ValueError(f"env_refs cannot map application secrets: {name} ({reason})")
    _write_env_refs(server_id, {**server["env_refs"], name: ref})


def remove_env_ref(server_id: str, name: str) -> None:
    server = get(server_id)
    if server is not None and name in server["env_refs"]:
        _write_env_refs(server_id, {k: v for k, v in server["env_refs"].items() if k != name})


def pin_command(server_id: str, canonical: str, version: Optional[str]) -> None:
    """Pin perintah untuk server yang disetujui sebelum ada pin (hanya bila belum ada)."""
    db.execute("UPDATE mcp_servers SET pinned_command = ?, pinned_version = ? WHERE id = ? AND pinned_command IS NULL", (canonical, version, server_id))


def set_reapproval(server_id: str, needed: bool) -> None:
    db.execute("UPDATE mcp_servers SET reapproval = ? WHERE id = ?", (1 if needed else 0, server_id))


def delete(server_id: str) -> bool:
    return db.execute("DELETE FROM mcp_servers WHERE id = ?", (server_id,)).rowcount > 0
