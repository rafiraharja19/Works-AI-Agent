"""14b 3.7: status PR GitHub untuk cabang folder kerja, lewat server MCP GitHub yang dipasang manual.

Hanya memanggil tool BACA (daftar PR, status, check runs). Galat apa pun menjadi ``{"github": "error"}``; tidak pernah melempar.
Saat belum terhubung, ``catalog_id`` menunjuk entri katalog terkurasi (``CATALOG_ID``, 3.7b) yang dipasang pemilik lewat Catalog."""

from __future__ import annotations

import json
import re
import time
from typing import Any, Optional

from store import mcp as mcp_store

CACHE_SECONDS = 60
CATALOG_ID = "github"  # id entri di catalog/curated.json; id server MCP hasil pemasangannya sama
_PACKAGE = re.compile(r"(?:server-github|github-mcp-server)(?:[@:][\w.\-:]+)?(?:\.exe)?", re.IGNORECASE)
_cache: dict[tuple[str, str], tuple[float, dict[str, Any]]] = {}


def find_server(servers: list[dict[str, Any]]) -> Optional[str]:
    """Id server MCP GitHub yang disetujui (perintah/paket resmi), atau ``None``."""
    for server in servers:
        if server.get("status") != "approved" or server.get("transport") != "stdio":
            continue
        if server.get("id") == CATALOG_ID:  # terpasang lewat katalog (image docker dipin ke digest)
            return server["id"]
        parts = [str(server.get("command") or ""), *[str(a) for a in server.get("args") or []]]
        if any(_PACKAGE.fullmatch(p.replace("\\", "/").rsplit("/", 1)[-1]) for p in parts):
            return server["id"]
    return None


def _data(result: dict[str, Any]) -> Any:
    if result.get("error") or result.get("is_error"):
        raise ValueError("mcp error")
    if result.get("structured") is not None:
        return result["structured"]
    return json.loads(result.get("content") or "null")


def _ci(states: list[str]) -> Optional[str]:
    if "failure" in states:
        return "failure"
    if "pending" in states:
        return "pending"
    return "success" if states and all(s == "success" for s in states) else None


def _norm(value: Any) -> Optional[str]:
    text = str(value or "").lower()
    if text in ("success", "neutral", "skipped"):
        return "success"
    if text in ("failure", "error", "cancelled", "timed_out", "action_required", "startup_failure"):
        return "failure"
    return "pending" if text in ("pending", "queued", "in_progress", "waiting", "requested") else None


def _ci_status(call, tools: set[str], owner: str, name: str, number: int) -> Optional[str]:
    """Status CI gabungan (combined status + check runs) dari tool yang tersedia; ``None`` bila tidak ada tool-nya."""
    states: list[str] = []
    if "pull_request_read" in tools:  # github-mcp-server resmi: satu tool, parameter ``method``
        base = {"owner": owner, "repo": name, "pullNumber": number}
        status = _data(call("pull_request_read", {**base, "method": "get_status"}))
        states.append(_norm((status or {}).get("state")) or "")
        runs = (_data(call("pull_request_read", {**base, "method": "get_check_runs"})) or {}).get("check_runs") or []
        states += [_norm(r.get("conclusion") if r.get("status") == "completed" else r.get("status")) or "" for r in runs]
    elif "get_pull_request_status" in tools:  # @modelcontextprotocol/server-github
        states.append(_norm((_data(call("get_pull_request_status", {"owner": owner, "repo": name, "pull_number": number})) or {}).get("state")) or "")
    else:
        return None
    return _ci([s for s in states if s])


def _fetch(server_id: str, repo: str, branch: str, manager: Any) -> dict[str, Any]:
    owner, _, name = repo.partition("/")
    with manager._lock:  # noqa: SLF001
        connection = manager._connections.get(server_id)  # noqa: SLF001
        tools = {t.name for t in connection.tools} if connection and connection.client is not None else None
    if not tools or "list_pull_requests" not in tools:
        return {"github": "error"}

    def call(tool: str, args: dict[str, Any]) -> dict[str, Any]:
        return manager.call(server_id, tool, args)

    listing = _data(call("list_pull_requests", {"owner": owner, "repo": name, "head": f"{owner}:{branch}", "state": "open", "perPage": 5}))
    items = listing.get("items", []) if isinstance(listing, dict) else listing or []
    if not items:
        return {"github": "connected", "pr": None}
    first = items[0]
    number = int(first["number"])
    try:
        ci = _ci_status(call, tools, owner, name, number)
    except Exception:  # noqa: BLE001  # status CI opsional: PR tetap ditampilkan
        ci = None
    return {"github": "connected", "pr": {"number": number, "title": str(first.get("title") or "")[:300], "url": first.get("html_url") or first.get("url"), "ci": ci}}


def pr_status(repo: Optional[str], branch: Optional[str], manager: Any = None) -> dict[str, Any]:
    if manager is None:
        from mcp_manager import manager as default_manager

        manager = default_manager
    server_id = find_server(mcp_store.list_servers())
    if server_id is None:
        return {"github": "not_connected", "catalog_id": CATALOG_ID}
    if not repo or not branch or branch.startswith("detached"):
        return {"github": "connected", "pr": None}
    key = (repo, branch)
    hit = _cache.get(key)
    now = time.monotonic()
    if hit and now - hit[0] < CACHE_SECONDS:
        return hit[1]
    try:
        out = _fetch(server_id, repo, branch, manager)
    except Exception:  # noqa: BLE001
        out = {"github": "error"}
    if len(_cache) > 64:
        _cache.clear()
    _cache[key] = (now, out)
    return out
