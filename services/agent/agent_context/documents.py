"""31e.9c: apa dari SOUL, MEMORY, catatan Team, dan memori tersimpan yang dikirim ke model (§4.4, §4.10).

Dokumen tersimpan tidak pernah diubah di sini. SOUL selalu utuh.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Optional

import bot_memory
from agent_context import loader
from conversation_summary import estimate_tokens
from store import db, memory_pins

SOUL_WARN_TOKENS = 1000
MEMORY_MAX_TOKENS = 800
TEAM_NOTES_MAX_TOKENS = 500
PROFILE_FIXED_MAX_TOKENS = 200
PROFILE_ONGOING_MAX_TOKENS = 150
ONGOING_DAYS = 14


def soul_over_limit(soul: str) -> bool:
    """Hanya tanda untuk peringatan di UI (31e.10, 31e.11); SOUL tetap dikirim utuh."""
    return estimate_tokens(soul) > SOUL_WARN_TOKENS


def select(content: str, message: str, max_tokens: int, pinned: frozenset[str] | set[str] = frozenset()) -> tuple[str, bool]:
    """``(teks yang dikirim, ada yang tidak dikirim)``. Muat dalam batas = teks asli persis.

    Di atas batas: baris tersemat selalu ikut, lalu yang berbagi kata dengan pesan (kata langka lebih berbobot), lalu yang
    terbaru (paling bawah), dalam urutan aslinya. Tanpa panggilan embedding: ini berjalan di tiap giliran.
    """
    if estimate_tokens(content) <= max_tokens:
        return content, False
    pieces = bot_memory.units(content)
    scores = bot_memory.shared_scores([text for _, text in pieces], message)
    keep = {index for index, (line, _) in enumerate(pieces) if memory_pins.line_key(line) in pinned}
    used = sum(len(pieces[index][1]) + 1 for index in keep)
    room = max_tokens * 7 // 2  # kebalikan estimate_tokens
    for index in sorted(range(len(pieces)), key=lambda i: (-scores[i], -i)):
        size = len(pieces[index][1]) + 1
        if index not in keep and used + size <= room:
            keep.add(index)
            used += size
    return "\n".join(pieces[index][1] for index in sorted(keep)), len(keep) < len(pieces)


def _within(lines: list[str], max_tokens: int, used: int = 0) -> list[int]:
    """Indeks baris yang masih muat, urut."""
    chosen = []
    for index, line in enumerate(lines):
        if estimate_tokens("x" * (used + len(line))) <= max_tokens:
            chosen.append(index)
            used += len(line) + 1
    return chosen


def profile(team_id: Optional[str] = None, bot_id: Optional[str] = None, *, touch: bool = False) -> tuple[str, frozenset[str]]:
    """Profil yang selalu dikirim: ``(blok, id memori di dalamnya)``; ``("", kosong)`` bila tidak ada.

    Sumbernya ``agent_memories`` yang sudah berlaku di lingkup ini (usulan menunggu persetujuan tidak ada di tabel itu).
    Fakta tetap = preferensi, fakta penting (4-5), atau yang disemat; sedang berjalan = episode 14 hari terakhir.
    Baris ``stale``/``archived`` hanya ikut bila disemat. ``touch`` menandainya terpakai supaya kurator tidak mendiamkannya.
    """
    scope = bot_memory.resolve_memory_scope(team_id, bot_id, default_normal_chat=True)
    scope_sql, params = bot_memory.memory_scope_sql(scope, conv_alias="c", mem_alias="m")
    since = (datetime.now(timezone.utc) - timedelta(days=ONGOING_DAYS)).strftime("%Y-%m-%dT%H:%M:%S")
    pinned = memory_pins.keys("global", "")
    rows = db.rows(
        "SELECT m.id, m.kind, m.content, m.importance, m.state, m.created_at, m.updated_at FROM agent_memories m "
        "LEFT JOIN conversations c ON c.id = m.source_conversation_id "
        f"WHERE {scope_sql} ORDER BY m.importance DESC, m.created_at DESC, m.id",
        tuple(params),
    )
    fixed = [r for r in rows if r["id"] in pinned] + [
        r
        for r in rows
        if r["id"] not in pinned and r["state"] == "active" and (r["kind"] == "preference" or (r["kind"] == "fact" and r["importance"] >= 4))
    ]
    ongoing = sorted(
        (r for r in rows if r["id"] not in pinned and r["state"] == "active" and r["kind"] == "episode" and r["updated_at"] >= since),
        key=lambda r: r["updated_at"],
        reverse=True,
    )
    fixed_lines = ["- " + " ".join(r["content"].split()) for r in fixed]
    ongoing_lines = ["- (ongoing) " + " ".join(r["content"].split()) for r in ongoing]
    must = sum(1 for r in fixed if r["id"] in pinned)
    used = sum(len(line) + 1 for line in fixed_lines[:must])
    keep_fixed = [*range(must), *(must + i for i in _within(fixed_lines[must:], PROFILE_FIXED_MAX_TOKENS, used))]
    keep_ongoing = _within(ongoing_lines, PROFILE_ONGOING_MAX_TOKENS)
    lines = [fixed_lines[i] for i in keep_fixed] + [ongoing_lines[i] for i in keep_ongoing]
    if not lines:
        return "", frozenset()
    ids = frozenset([fixed[i]["id"] for i in keep_fixed] + [ongoing[i]["id"] for i in keep_ongoing])
    if touch:
        now = db.now_iso()
        with db.transaction():
            for memory_id in ids:
                db.execute("UPDATE agent_memories SET use_count = use_count + 1, last_used_at = ? WHERE id = ?", (now, memory_id))
    return loader.render("classic/profile", content="\n".join(lines)), ids
