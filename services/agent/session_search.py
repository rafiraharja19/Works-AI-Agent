"""Pencarian lintas percakapan untuk agent (Fase 15.4-a): FTS pesan (``store.search``) ditambah ringkasan percakapan.

Dipakai tool ``session_search`` ("kita pernah membahas ini?"). Percakapan saat ini dikecualikan secara bawaan karena isinya sudah ada di
konteks. Semua snippet dan judul disamarkan dari rahasia dan dipotong; pemanggil menandai hasilnya sebagai data tidak tepercaya.
Percakapan incognito tidak pernah tersimpan, jadi tidak pernah muncul.
"""

from __future__ import annotations

import re
from collections import OrderedDict
from typing import Any, Optional

from secret_redaction import redact_secrets
from store import db
from store.search import search_messages

MAX_RESULTS = 10
DEFAULT_RESULTS = 5
MATCHES_PER_CONVERSATION = 2
SNIPPET_CHARS = 300
MAX_QUERY_CHARS = 200
MAX_TOKENS = 12
_TOKEN = re.compile(r"\w+", re.UNICODE)


def _clip(text: str) -> str:
    text = redact_secrets(" ".join((text or "").split()))
    return text if len(text) <= SNIPPET_CHARS else text[: SNIPPET_CHARS - 1].rstrip() + "…"


def _like_escape(token: str) -> str:
    return token.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _summary_snippet(summary: str, tokens: list[str]) -> str:
    lowered = summary.lower()
    index = min((lowered.find(token) for token in tokens if token in lowered), default=0)
    start = max(0, index - 120)
    piece = summary[start : start + 260]
    return _clip(("…" if start else "") + piece)


def search(
    query: Optional[str],
    limit: int = DEFAULT_RESULTS,
    *,
    exclude_conversation_id: Optional[str] = None,
    team_id: Optional[str] = None,
    bot_id: Optional[str] = None,
    enforce_scope: bool = False,
) -> list[dict[str, Any]]:
    """Percakapan yang cocok (pesan dulu menurut peringkat, lalu yang hanya cocok di ringkasan). Tiap entri:
    ``conversation_id, title, archived, matches[{message_id, role, created_at, snippet}], summary_snippet``."""
    import bot_memory

    scope = bot_memory.resolve_memory_scope(team_id, bot_id, default_normal_chat=enforce_scope)
    tokens = [token.lower() for token in _TOKEN.findall(query or "")][:MAX_TOKENS]
    if not tokens:
        return []
    limit = min(max(int(limit), 1), MAX_RESULTS)
    entries: "OrderedDict[str, dict[str, Any]]" = OrderedDict()

    msg_rows = search_messages(
        query or "",
        limit=min(limit * 6, 100),
        team_id=scope[0] if scope is not None else None,
        bot_id=scope[1] if scope is not None else None,
        enforce_scope=scope is not None,
    )
    for row in msg_rows:
        cid = row["conversation_id"]
        if cid == exclude_conversation_id:
            continue
        entry = entries.setdefault(cid, {"conversation_id": cid, "title": _clip(row.get("title") or ""), "archived": bool(row.get("archived")), "matches": [], "summary_snippet": None})
        if len(entry["matches"]) < MATCHES_PER_CONVERSATION:
            entry["matches"].append({"message_id": row["message_id"], "role": row.get("role"), "created_at": row.get("created_at"), "snippet": _clip(row.get("snippet") or row.get("content") or "")})

    clauses = " AND ".join("LOWER(c.running_summary) LIKE ? ESCAPE '\\'" for _ in tokens)
    sql = f"SELECT c.id, c.title, c.archived, c.running_summary FROM conversations c WHERE c.running_summary IS NOT NULL AND {clauses}"
    params: list[Any] = [f"%{_like_escape(token)}%" for token in tokens]
    if scope is not None:
        scope_clause, scope_params = bot_memory.session_scope_sql(scope, conv_alias="c")
        sql += f" AND {scope_clause}"
        params.extend(scope_params)
    if exclude_conversation_id:
        sql += " AND c.id != ?"
        params.append(exclude_conversation_id)
    for row in db.rows(sql + " ORDER BY c.updated_at DESC LIMIT ?", (*params, MAX_RESULTS)):
        entry = entries.setdefault(row["id"], {"conversation_id": row["id"], "title": _clip(row.get("title") or ""), "archived": bool(row.get("archived")), "matches": [], "summary_snippet": None})
        entry["summary_snippet"] = _summary_snippet(row["running_summary"], tokens)

    return list(entries.values())[:limit]
