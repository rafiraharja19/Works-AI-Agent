"""31e.9c: apa dari SOUL, MEMORY, catatan Team, dan memori tersimpan yang dikirim ke model (§4.4, §4.10).

Fungsi murni tanpa DB; pembacaan dan semat ada di ``agent_memory``. Dokumen tersimpan tidak pernah diubah, SOUL selalu utuh.
"""

from __future__ import annotations

import hashlib
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Callable

from agent_context import loader

SOUL_WARN_TOKENS = 1000
MEMORY_MAX_TOKENS = 800
TEAM_NOTES_MAX_TOKENS = 500
PROFILE_FIXED_MAX_TOKENS = 200
PROFILE_ONGOING_MAX_TOKENS = 150
ONGOING_DAYS = 14
UNIT_MAX_CHARS = 1000  # sama dengan batas satu entri MEMORY
_TOKEN_RE = re.compile(r"[\w]+", re.UNICODE)


def estimate_tokens(text: str) -> int:
    return max(1, (len(text or "") * 2 + 6) // 7)


def line_key(line: str) -> str:
    """Kunci semat satu baris MEMORY Bot atau catatan Team. Baris yang disunting mendapat kunci lain."""
    return hashlib.sha256(" ".join(line.split()).encode("utf-8")).hexdigest()


def units(content: str) -> list[tuple[str, str]]:
    """``(baris asli, potongan)`` per baris berisi; baris sangat panjang dipecah di spasi supaya tidak ada bagian yang hilang."""
    pieces: list[tuple[str, str]] = []
    for raw in (content or "").splitlines():
        line = raw.strip()
        rest = raw.rstrip()
        while len(rest) > UNIT_MAX_CHARS:
            cut = rest.rfind(" ", 0, UNIT_MAX_CHARS)
            cut = cut if cut > 0 else UNIT_MAX_CHARS
            pieces.append((line, rest[:cut]))
            rest = rest[cut:].lstrip()
        if rest.strip():
            pieces.append((line, rest))
    return pieces


def shared_scores(texts: list[str], query: str) -> list[float]:
    """Nilai per teks menurut kata (3 huruf ke atas) yang juga ada di ``query``; kata yang jarang lebih berbobot."""
    wanted = {token.lower() for token in _TOKEN_RE.findall(query or "") if len(token) >= 3}
    found = [{token.lower() for token in _TOKEN_RE.findall(text)} & wanted for text in texts]
    seen: dict[str, int] = {}
    for tokens in found:
        for token in tokens:
            seen[token] = seen.get(token, 0) + 1
    return [sum(1.0 / seen[token] for token in tokens) for tokens in found]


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
    pieces = units(content)
    scores = shared_scores([text for _, text in pieces], message)
    keep = {index for index, (line, _) in enumerate(pieces) if line_key(line) in pinned}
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


def profile_block(
    rows: list[dict[str, Any]], pinned: set[str], allowed: Callable[[dict[str, Any]], bool]
) -> tuple[str, frozenset[str]]:
    """Profil yang selalu dikirim: ``(blok, id memori di dalamnya)``; ``("", kosong)`` bila tidak ada.

    Fakta tetap = preferensi, fakta penting (4-5), atau yang disemat; sedang berjalan = episode 14 hari terakhir.
    Baris ``stale``/``archived`` hanya ikut bila disemat. ``allowed`` menolak baris yang asalnya belum dipercaya.
    """
    since = (datetime.now(timezone.utc) - timedelta(days=ONGOING_DAYS)).strftime("%Y-%m-%dT%H:%M:%S")
    fixed = [r for r in rows if r["id"] in pinned] + [
        r
        for r in rows
        if r["id"] not in pinned and r["state"] == "active" and (r["kind"] == "preference" or (r["kind"] == "fact" and r["importance"] >= 4)) and allowed(r)
    ]
    ongoing = sorted(
        (r for r in rows if r["id"] not in pinned and r["state"] == "active" and r["kind"] == "episode" and r["updated_at"] >= since and allowed(r)),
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
    return loader.render("classic/profile", content="\n".join(lines)), ids
