"""Impor daftar server MCP dari format ``claude_desktop_config.json`` atau ``.mcp.json`` (Fase 19.2).

Hasilnya SELALU server berstatus ``pending`` (``mcp_store.add_server``): belum ada yang dijalankan sampai pemilik menyetujuinya di Settings > Access, dan semua aturan pendaftaran biasa
berlaku (``npx``/``uvx`` wajib versi persis, larangan memetakan kunci aplikasi, ``trust=ask``). Nilai ``env`` literal TIDAK disimpan dan tidak dikembalikan (hanya namanya dilaporkan); hanya
rujukan ``${NAME}`` yang diterima dan dipetakan ke ``env:NAME``. Transport SSE tidak didukung dan dilaporkan sebagai dilewati.
"""

from __future__ import annotations

import re
from typing import Any

import secret_patterns
from store import audit
from store import mcp as mcp_store

MAX_SERVERS = 20
_ENV_REF = re.compile(r"^\$\{([A-Za-z_][A-Za-z0-9_]*)\}$")
_ENV_NAME = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
_HTTP_TYPES = {"http", "streamable-http", "streamablehttp"}


class McpImportError(ValueError):
    """Dokumen konfigurasi tidak bisa dibaca sebagai daftar server MCP."""


def server_id_for(name: str) -> str:
    """Id server dari nama bebas: huruf kecil, angka, strip; maks 32 karakter. Kosong bila tidak ada karakter yang bisa dipakai."""
    cleaned = re.sub(r"[^a-z0-9]+", "-", str(name).lower()).strip("-")[:32].strip("-")
    return cleaned


def _skip(name: str, code: str, message: str) -> dict[str, str]:
    return {"name": str(name)[:64], "code": code, "message": message}


def import_config(document: Any) -> dict[str, Any]:
    """Daftarkan tiap server di ``document`` (``{"mcpServers": {...}}`` atau langsung petanya) sebagai ``pending``. Mengembalikan ``{imported, skipped}``."""
    servers = document.get("mcpServers", document) if isinstance(document, dict) else None
    if not isinstance(servers, dict) or not servers:
        raise McpImportError('The configuration needs an "mcpServers" object with at least one server.')
    if len(servers) > MAX_SERVERS:
        raise McpImportError(f"At most {MAX_SERVERS} servers can be imported at once.")
    imported: list[dict[str, Any]] = []
    skipped: list[dict[str, str]] = []
    for name, spec in servers.items():
        server_id = server_id_for(name)
        if not server_id:
            skipped.append(_skip(name, "name_invalid", "The server name has no letters or digits to build an id from."))
            continue
        if not isinstance(spec, dict):
            skipped.append(_skip(name, "invalid", "The server entry must be an object."))
            continue
        if mcp_store.get(server_id) is not None:
            skipped.append(_skip(name, "exists", f"A server with the id '{server_id}' already exists."))
            continue
        env_refs: dict[str, str] = {}
        dropped: list[str] = []
        for variable, value in (spec.get("env") or {}).items() if isinstance(spec.get("env"), dict) else []:
            match = _ENV_REF.match(str(value))
            if match and _ENV_NAME.match(str(variable)) and not secret_patterns.denied_ref_reason(f"env:{match.group(1)}"):
                env_refs[str(variable)] = f"env:{match.group(1)}"
            else:
                dropped.append(str(variable))
        try:
            if spec.get("command"):
                server = mcp_store.add_server(
                    server_id, "stdio", command=str(spec["command"]), args=[str(arg) for arg in spec.get("args") or []], cwd=str(spec["cwd"]) if spec.get("cwd") else None, env_refs=env_refs, trust="ask"
                )
            elif spec.get("url"):
                kind = str(spec.get("type") or spec.get("transport") or "http").lower()
                if kind == "sse":
                    skipped.append(_skip(name, "sse_not_supported", "SSE servers are not supported (stdio and Streamable HTTP only)."))
                    continue
                if kind not in _HTTP_TYPES:
                    skipped.append(_skip(name, "type_not_supported", f"The server type '{kind}' is not supported."))
                    continue
                server = mcp_store.add_server(server_id, "http", url=str(spec["url"]), trust="ask")
            else:
                skipped.append(_skip(name, "type_not_supported", "The server needs a command (stdio) or a url (HTTP)."))
                continue
        except ValueError as exc:
            skipped.append(_skip(name, "invalid", str(exc)))
            continue
        imported.append({"id": server["id"], "name": str(name)[:64], "transport": server["transport"], "status": server["status"], "dropped_env": dropped})
    audit.record("mcp_import", "admin", "executed", summary=f"{len(imported)} server MCP diimpor (pending), {len(skipped)} dilewati", detail={"imported": [item["id"] for item in imported], "skipped": len(skipped)}, actor="user")
    return {"imported": imported, "skipped": skipped}
