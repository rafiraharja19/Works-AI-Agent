"""Pencarian teks penuh pesan (FTS5, Fase 6): pengganti RPC ``search_messages`` untuk UI dan pencarian sesi lama oleh agent."""

from __future__ import annotations

import re
from typing import Any, Optional

from store import db

MAX_QUERY_TOKENS = 12
MAX_LIMIT = 100
SNIPPET_TOKENS = 24
_TOKEN = re.compile(r"[\w]+", re.UNICODE)


def fts_query(text: str) -> Optional[str]:
    """Teks bebas -> ekspresi FTS5 aman: tiap kata di-quote (operator FTS tidak bisa disuntikkan), digabung AND, kata terakhir berawalan."""
    tokens = _TOKEN.findall((text or "").lower())[:MAX_QUERY_TOKENS]
    if not tokens:
        return None
    parts = [f'"{token}"' for token in tokens]
    parts[-1] += "*"
    return " AND ".join(parts)


def search_messages(
    query: str,
    limit: int = 20,
    conversation_id: Optional[str] = None,
    *,
    team_id: Optional[str] = None,
    bot_id: Optional[str] = None,
    enforce_scope: bool = False,
) -> list[dict[str, Any]]:
    """Pesan yang cocok, terbaik dulu. Bentuk baris sama dengan RPC lama: conversation_id, message_id, title, content, rank, created_at
    (+ ``snippet`` dengan sorotan ``[`` ``]``, ``role``)."""
    match = fts_query(query)
    if match is None:
        return []
    limit = min(max(int(limit), 1), MAX_LIMIT)
    sql = (
        "SELECT m.conversation_id, m.id AS message_id, c.title, m.content, -bm25(messages_fts) AS rank, m.created_at, m.role, c.archived AS archived, "
        f"snippet(messages_fts, 0, '[', ']', '…', {SNIPPET_TOKENS}) AS snippet "
        "FROM messages_fts JOIN messages m ON m.rowid = messages_fts.rowid JOIN conversations c ON c.id = m.conversation_id "
        "WHERE messages_fts MATCH ?"
    )
    params: list[Any] = [match]
    if conversation_id:
        sql += " AND m.conversation_id = ?"
        params.append(conversation_id)
    if enforce_scope or team_id is not None:
        import bot_memory

        effective_team = team_id if team_id is not None else "umum"
        clause, scope_params = bot_memory.session_scope_sql((effective_team, bot_id), conv_alias="c")
        sql += f" AND {clause}"
        params.extend(scope_params)
    sql += " ORDER BY rank DESC, m.created_at DESC LIMIT ?"
    params.append(limit)
    return db.rows(sql, params)
