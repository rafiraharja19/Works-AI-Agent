"""Memori tiga lapis Tim Bot: pemuatan prompt terisolasi, sanitasi anti-injeksi, dan lingkup pencarian (Fase 35.3b, ADR §18.7 & O-35-6).

Invarian keamanan:
* Chat biasa (``bot_id is None``) hanya membaca memori global Works dan catatan Tim ``"umum"`` (keputusan pemilik O-35-6).
* Chat Bot hanya membaca (a) memori global Works, (b) catatan Team sendiri (``team_id = active_team_id``), dan (c) ``soul``/``memory``
  bot itu sendiri (``bot_id = active_bot_id`` dengan pemeriksaan ``JOIN bots`` atas ``team_id``).
* Seluruh teks ``soul``, ``team_notes``, ``bot_memory``, dan ``global_memory`` melewati ``redact_secrets()``, penghapusan
  ``CACHE_BOUNDARY``, escape tag penutup/pembuka (anti tag-breakout), serta pemindaian ``injection_scan``.
"""

from __future__ import annotations

import hashlib
import html
import logging
import math
import re
import unicodedata
from dataclasses import dataclass
from typing import Any, Callable, Optional

import injection_scan
import run_context
from providers.common import CACHE_BOUNDARY
from secret_redaction import redact_secrets

_CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]+")
_TOKEN_RE = re.compile(r"[\w]+", re.UNICODE)
_BLOCKED_TAG_RE = re.compile(
    r"(?i)[<\uff1c\ufe64](\s*/?\s*(?:bot_soul|team_notes|bot_memory|global_memory|system|instructions?|developer|tool_call|function_calls?|invoke|tool_use|failed_diagram|render_error)\b)"
)
UNIT_MAX_CHARS = 1000  # sama dengan batas satu entri MEMORY
_DEFAULT_TEAM_ID = "umum"
_RRF_K = 60
_EMBED_BATCH = 100
_VECTOR_CACHE_MAX = 4000
# shortcut: vektor baris disimpan di memori proses (dihitung ulang sesudah Works dimulai lagi); pindah ke tabel bila catatan jadi jauh lebih banyak.
_vector_cache: dict[str, list[float]] = {}

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class BotPromptContext:
    """Data terisolasi yang diteruskan ke ``prompt_builder.build_prompt()``."""

    team_id: str
    team_name: str
    bot_id: Optional[str] = None
    bot_name: str = ""
    bot_role: str = ""
    bot_soul: str = ""
    team_notes: str = ""
    bot_memory: str = ""
    is_boss: bool = False


def escape_attr(value: Any, limit: int = 80) -> str:
    """Sanitasi nilai atribut XML agar tidak bisa menyuntikkan rahasia, baris baru, atau keluar dari tanda kutip."""
    text = "".join(char for char in str(value or "") if unicodedata.category(char) != "Cf")  # 35.9 B3
    text = redact_secrets(text)
    text = _CONTROL_CHARS_RE.sub(" ", text)
    text = " ".join(text.split())
    if len(text) > limit:
        text = text[:limit].rstrip()
    return html.escape(text, quote=True)


def sanitize_prompt_data(text: Any) -> tuple[str, list[int]]:
    """Redaksi rahasia, netralisasi tag breakout & ``CACHE_BOUNDARY``, serta pindai pola prompt injection."""
    raw = str(text or "")
    if not raw:
        return "", []
    cleaned = redact_secrets(raw)
    cleaned = cleaned.replace("\r\n", "\n").replace("\r", "\n")
    cleaned = cleaned.replace(CACHE_BOUNDARY, "")
    # Buang karakter format tak terlihat (Cf) agar pola tag seperti </\u200bteam_notes> tidak lolos dari regex.
    cleaned = "".join(ch for ch in cleaned if unicodedata.category(ch) != "Cf")
    cleaned = _BLOCKED_TAG_RE.sub(r"&lt;\1", cleaned)
    flagged_lines = injection_scan.injection_lines(cleaned)
    return cleaned.strip(), flagged_lines


def _validate_active_bot(bot_id: str, expected_team_id: Optional[str] = None) -> tuple[dict[str, Any], dict[str, Any]]:
    from store import bot_teams, bots

    bot = bots.get_bot(bot_id)
    if bot is None or bot.get("archived"):
        raise ValueError("bot_not_found")
    if expected_team_id is not None and bot["team_id"] != expected_team_id:
        raise ValueError("bot_team_mismatch")
    team = bot_teams.get_team(bot["team_id"])
    if team is None or team.get("archived"):
        raise ValueError("team_not_found")
    return team, bot


def resolve_memory_scope(
    explicit_team_id: Optional[str] = None,
    explicit_bot_id: Optional[str] = None,
    *,
    default_normal_chat: bool = False,
) -> Optional[tuple[str, Optional[str]]]:
    """Tentukan ``(team_id, bot_id)`` efektif untuk pencarian memori/sesi (fail-closed, tidak bisa dilebarkan pemanggil).

    Mengembalikan ``None`` hanya untuk panggilan pemilik di luar ``RunContext`` tanpa argumen lingkup dan tanpa ``default_normal_chat``.
    """
    ctx = run_context.current()

    if ctx.bot_id is not None:
        team, bot = _validate_active_bot(ctx.bot_id, expected_team_id=ctx.team_id)
        active_team_id = team["id"]
        if explicit_team_id is not None and explicit_team_id != active_team_id:
            raise ValueError("cross_team_scope_forbidden")
        if explicit_bot_id is not None and explicit_bot_id != bot["id"]:
            raise ValueError("cross_team_scope_forbidden")
        return active_team_id, bot["id"]

    # Chat biasa (bot_id IS NULL): O-35-6 membatasi akses ke memori global + Tim "umum" saja.
    if default_normal_chat or ctx.task_id is not None or (ctx.team_id is not None and ctx.team_id != _DEFAULT_TEAM_ID):
        if explicit_bot_id is not None or (explicit_team_id is not None and explicit_team_id != _DEFAULT_TEAM_ID):
            raise ValueError("cross_team_scope_forbidden")
        return _DEFAULT_TEAM_ID, None

    if explicit_bot_id is not None:
        team, bot = _validate_active_bot(explicit_bot_id, expected_team_id=explicit_team_id)
        return team["id"], bot["id"]

    if explicit_team_id is not None:
        return explicit_team_id, None

    return None


def memory_scope_sql(scope: tuple[str, Optional[str]], conv_alias: str = "c", mem_alias: str = "m") -> tuple[str, list[Any]]:
    """Klausa SQL isolasi ``agent_memories`` lewat ``LEFT JOIN conversations`` (orphan ``source_conversation_id`` ditolak)."""
    team_id, bot_id = scope
    if bot_id is not None:
        return (
            f"({mem_alias}.source_conversation_id IS NULL"
            f" OR ({conv_alias}.team_id = ? AND {conv_alias}.bot_id IS NULL)"
            f" OR ({conv_alias}.team_id = ? AND ({conv_alias}.bot_id IS NULL OR {conv_alias}.bot_id = ?)))",
            [_DEFAULT_TEAM_ID, team_id, bot_id],
        )
    return (
        f"({mem_alias}.source_conversation_id IS NULL"
        f" OR ({conv_alias}.team_id = ? AND {conv_alias}.bot_id IS NULL))",
        [_DEFAULT_TEAM_ID],
    )


def session_scope_sql(scope: tuple[str, Optional[str]], conv_alias: str = "c") -> tuple[str, list[Any]]:
    """Klausa SQL isolasi ``conversations`` untuk ``session_search`` dan ``store.search.search_messages``."""
    team_id, bot_id = scope
    if bot_id is not None:
        return f"{conv_alias}.team_id = ? AND ({conv_alias}.bot_id IS NULL OR {conv_alias}.bot_id = ?)", [team_id, bot_id]
    return f"{conv_alias}.team_id = ? AND {conv_alias}.bot_id IS NULL", [team_id]


def load_prompt_context(
    *,
    team_id: Optional[str] = None,
    bot_id: Optional[str] = None,
    incognito: bool = False,
) -> Optional[BotPromptContext]:
    """Muat konteks 3 lapis memori untuk ``prompt_builder.build_prompt()`` secara terisolasi.

    * ``incognito=True`` -> selalu ``None``.
    * ``bot_id is None`` -> hanya catatan Tim ``"umum"`` (O-35-6); mengabaikan ``team_id`` selain ``"umum"``.
      Jika catatan ``"umum"`` kosong, mengembalikan ``None`` agar prompt chat biasa tetap byte-identik.
    * ``bot_id is not None`` -> verifikasi ``bots.team_id`` cocok (fail-closed), lalu muat ``bot_team_docs``
      untuk ``active_team_id`` dan ``bot_docs`` (``soul``, ``memory``) untuk ``active_bot_id``.
    """
    if incognito:
        return None
    from store import db

    if bot_id is None:
        team_row = db.row("SELECT id, name FROM bot_teams WHERE id = ?", (_DEFAULT_TEAM_ID,))
        if team_row is None:
            return None
        notes_row = db.row(
            "SELECT content FROM bot_team_docs WHERE team_id = ? AND doc_kind = 'notes'",
            (_DEFAULT_TEAM_ID,),
        )
        notes = (notes_row or {}).get("content") or ""
        if not notes.strip():
            return None
        return BotPromptContext(
            team_id=team_row["id"],
            team_name=team_row["name"],
            team_notes=notes,
        )

    team, bot = _validate_active_bot(bot_id, expected_team_id=team_id)
    active_team_id = team["id"]
    active_bot_id = bot["id"]

    notes_row = db.row(
        "SELECT content FROM bot_team_docs WHERE team_id = ? AND doc_kind = 'notes'",
        (active_team_id,),
    )
    doc_rows = db.rows(
        """
        SELECT d.doc_kind, d.content
        FROM bot_docs d
        JOIN bots b ON b.id = d.bot_id
        WHERE d.bot_id = ? AND b.team_id = ? AND b.archived = 0 AND d.doc_kind IN ('soul', 'memory')
        """,
        (active_bot_id, active_team_id),
    )
    docs = {row["doc_kind"]: (row.get("content") or "") for row in doc_rows}
    return BotPromptContext(
        team_id=active_team_id,
        team_name=team["name"],
        bot_id=active_bot_id,
        bot_name=bot["name"],
        bot_role=bot.get("role_tag") or "",
        bot_soul=docs.get("soul", ""),
        team_notes=(notes_row or {}).get("content") or "",
        bot_memory=docs.get("memory", ""),
        is_boss=bool(bot.get("is_boss")),
    )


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


def _closest(texts: list[str], query: str, embedder: Callable[[list[str]], list[list[float]]], max_distance: float) -> list[int]:
    """Indeks teks yang maknanya dekat dengan ``query``, terdekat dulu. Embedding gagal = tidak ada (pencarian kata tetap jalan)."""
    try:
        safe = [redact_secrets(text) for text in texts]
        keys = [hashlib.sha256(text.encode("utf-8")).hexdigest() for text in safe]
        new = {key: text for key, text in zip(keys, safe) if key not in _vector_cache}
        if len(_vector_cache) + len(new) > _VECTOR_CACHE_MAX:
            _vector_cache.clear()
            new = dict(zip(keys, safe))
        missing = list(new)
        for start in range(0, len(missing), _EMBED_BATCH):
            batch = missing[start:start + _EMBED_BATCH]
            _vector_cache.update(zip(batch, embedder([new[key] for key in batch])))
        wanted = embedder([redact_secrets(query)])[0]
        distances = [(math.dist(wanted, _vector_cache[key]), index) for index, key in enumerate(keys)]
    except Exception as exc:  # noqa: BLE001
        logger.warning("pencarian makna catatan dilewati: %s", type(exc).__name__)
        return []
    return [index for distance, index in sorted(distances) if distance <= max_distance]


def _matching_snippets(
    content: str,
    query: str,
    max_lines: int,
    embedder: Optional[Callable[[list[str]], list[list[float]]]] = None,
    max_distance: Optional[float] = None,
) -> list[str]:
    """Baris paling cocok: peringkat kata dan peringkat makna digabung (RRF)."""
    texts = [piece for _, piece in units(content)]
    if not texts:
        return []
    words = shared_scores(texts, query)
    rankings = [sorted((i for i, score in enumerate(words) if score), key=lambda i: -words[i])]
    if embedder is not None and max_distance is not None:
        rankings.append(_closest(texts, query, embedder, max_distance))
    scores: dict[int, float] = {}
    for ranking in rankings:
        for rank, index in enumerate(ranking, start=1):
            scores[index] = scores.get(index, 0.0) + 1.0 / (_RRF_K + rank)
    best = sorted(scores, key=lambda i: (-scores[i], i))[:max_lines]
    return [safe for safe in (sanitize_prompt_data(texts[index])[0] for index in best) if safe]


def search_scoped_docs(
    query: str,
    *,
    team_id: str,
    bot_id: Optional[str] = None,
    limit: int = 3,
    embedder: Optional[Callable[[list[str]], list[list[float]]]] = None,
    max_distance: Optional[float] = None,
) -> list[dict[str, Any]]:
    """Cari baris yang cocok pada ``bot_team_docs`` (``team_id`` aktif) dan ``bot_docs.memory`` (``bot_id`` aktif).

    Seluruh hasil disanitasi (``redact_secrets`` + escape tag) sebelum dikembalikan sebagai catatan referensi.
    """
    from store import db

    if not (query or "").strip() or not team_id:
        return []
    # Fail-closed untuk chat biasa: bot_id=None tidak pernah membaca catatan Team selain "umum".
    effective_team_id = team_id if bot_id is not None else _DEFAULT_TEAM_ID
    results: list[dict[str, Any]] = []
    max_per_doc = max(1, min(int(limit), 5))

    notes_row = db.row(
        "SELECT team_id, content, updated_at FROM bot_team_docs WHERE team_id = ? AND doc_kind = 'notes'",
        (effective_team_id,),
    )
    if notes_row and notes_row.get("content"):
        snippets = _matching_snippets(notes_row["content"], query, max_per_doc, embedder, max_distance)
        if snippets:
            results.append({
                "id": f"team_notes:{effective_team_id}",
                "kind": "team_notes",
                "content": "\n".join(snippets),
                "importance": 3,
                "created_at": notes_row.get("updated_at"),
            })

    if bot_id is not None:
        mem_row = db.row(
            """
            SELECT d.bot_id, d.content, d.updated_at
            FROM bot_docs d
            JOIN bots b ON b.id = d.bot_id
            WHERE d.bot_id = ? AND b.team_id = ? AND b.archived = 0 AND d.doc_kind = 'memory'
            """,
            (bot_id, effective_team_id),
        )
        if mem_row and mem_row.get("content"):
            snippets = _matching_snippets(mem_row["content"], query, max_per_doc, embedder, max_distance)
            if snippets:
                results.append({
                    "id": f"bot_memory:{bot_id}",
                    "kind": "bot_memory",
                    "content": "\n".join(snippets),
                    "importance": 3,
                    "created_at": mem_row.get("updated_at"),
                })

    return results
