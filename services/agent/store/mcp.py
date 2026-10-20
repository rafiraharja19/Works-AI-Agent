"""Registri server MCP (tabel ``mcp_servers``, Fase 4). Hanya status ``approved`` yang boleh dijalankan."""

from __future__ import annotations

import json
import re
from typing import Any, Optional

from store import db

_ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,31}$")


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
) -> dict[str, Any]:
    """Daftarkan server dengan status ``pending`` (belum dijalankan sampai pengguna menyetujui)."""
    if not _ID.match(server_id or ""):
        raise ValueError("id server harus huruf kecil/angka/tanda hubung, maks 32 karakter")
    if transport not in ("stdio", "http"):
        raise ValueError("transport harus 'stdio' atau 'http'")
    if trust not in ("read", "ask"):
        raise ValueError("trust harus 'read' atau 'ask'")
    if transport == "stdio" and not (command or "").strip():
        raise ValueError("server stdio butuh command")
    if transport == "http" and not (url or "").startswith(("http://", "https://")):
        raise ValueError("server http butuh url http(s)")
    for name, ref in (env_refs or {}).items():
        if not re.match(r"^[A-Za-z_][A-Za-z0-9_]*$", name) or not str(ref).startswith(("env:", "secret:")):
            raise ValueError("env_refs harus {NAMA: 'env:SUMBER'} atau {NAMA: 'secret:nama'}; nilai rahasia tidak disimpan")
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
        raise ValueError("status tidak valid")
    approved_at = db.now_iso() if status == "approved" else None
    return db.execute("UPDATE mcp_servers SET status = ?, approved_at = ? WHERE id = ?", (status, approved_at, server_id)).rowcount > 0


def delete(server_id: str) -> bool:
    return db.execute("DELETE FROM mcp_servers WHERE id = ?", (server_id,)).rowcount > 0
