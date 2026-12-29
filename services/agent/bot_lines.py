"""31e.9b: operasi per baris pada MEMORY Bot, dipakai panggilan belajar (``learning``) dan perapian (``bot_upkeep``).

Riwayat dan Undo = revisi ``bot_doc_revisions``. Tidak menyentuh ``agent_memories``.
"""

from __future__ import annotations

import re
from typing import Any, Optional

import agent_memory
import bot_memory
from agent_context import documents
from secret_redaction import redact_secrets
from store import bots, db

# Baris lebih panjang dari ini tidak ditawarkan: model hanya melihat potongan, jadi penggantinya bisa membuang sisanya.
LINE_MAX_CHARS = 300
_BULLET = re.compile(r"^\s*(?:[-*•]\s+)?")


def bot_of(conversation_id: Optional[str]) -> Optional[str]:
    """Bot aktif pemilik percakapan ini; None untuk chat biasa."""
    scope = agent_memory.scope_of(conversation_id)
    bot = bots.get_bot(scope[1]) if scope and scope[1] else None
    return bot["id"] if bot and not bot["archived"] and bot["team_id"] == scope[0] else None


def lines(bot_id: str) -> list[str]:
    doc = bots.get_bot_doc(bot_id, "memory")
    return [line.strip() for line in (doc["content"] if doc else "").split("\n") if line.strip()]


def line_key(line: str) -> str:
    return documents.line_key(line.strip())


def body(line: str) -> str:
    return _BULLET.sub("", line)


def locked_numbers(bot_id: str, entries: list[str]) -> set[int]:
    """Baris yang pernah ditulis pemilik, tanpa asal tercatat, berisi rahasia, atau disemat: tidak boleh diubah otomatis."""
    known, owned = bots.memory_line_origins(bot_id)
    pinned = agent_memory.pinned_keys("bot", bot_id)
    return {
        n for n, text in enumerate(entries, start=1)
        if text in owned or text not in known or redact_secrets(text) != text or line_key(text) in pinned
    }


def locked(bot_id: str, line: str) -> bool:
    return bool(locked_numbers(bot_id, [line]))


def candidates(bot_id: str, message: str, limit: int) -> list[tuple[str, str]]:
    """``(baris asli, teks aman untuk perintah)``: yang berbagi kata dengan pesan dulu, lalu yang terbaru. Baris berpola injeksi tidak ikut."""
    entries = lines(bot_id)
    scores = documents.shared_scores(entries, message)
    found: list[tuple[str, str]] = []
    for index in sorted(range(len(entries)), key=lambda i: (-scores[i], -i)):
        text, flagged = bot_memory.sanitize_prompt_data(entries[index])
        if not flagged and len(text) <= LINE_MAX_CHARS and len(found) < limit:
            found.append((entries[index], text))
    return found


def replace(bot_id: str, key: str, text: str, source: str, summary: str) -> Optional[int]:
    """Ganti isi baris berkunci ``key`` (tanda butirnya dipertahankan); versi baru, atau None bila baris itu sudah tidak ada."""
    with db.transaction():
        doc = bots.get_bot_doc(bot_id, "memory")
        raw = doc["content"].split("\n") if doc else []
        index = next((i for i, line in enumerate(raw) if line.strip() and line_key(line) == key), None)
        if index is None:
            return None
        raw[index] = _BULLET.match(raw[index]).group(0) + text  # type: ignore[union-attr]
        return bots.set_bot_doc(bot_id, "memory", "\n".join(raw), source=source, summary=summary, expected_version=doc["version"])["version"]


def revert(bot_id: str, version: Any, summary: str) -> Optional[dict[str, Any]]:
    """Kembalikan memori ke isi sebelum revisi ``version``, hanya bila itu masih yang terbaru; selain itu None."""
    with db.transaction():
        newest = bots.list_bot_doc_revisions(bot_id, "memory", limit=2)
        if len(newest) < 2 or str(newest[0]["version"]) != str(version):
            return None
        return bots.set_bot_doc(bot_id, "memory", newest[1]["content"], source="undo", summary=summary, expected_version=newest[0]["version"])
