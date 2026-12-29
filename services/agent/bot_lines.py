"""31e.9b: operasi per baris pada MEMORY Bot, dipakai panggilan belajar (``learning``) dan perapian (``bot_upkeep``).

31e.11b1: ``owner_*`` = baris MEMORY Bot (``kind="bot"``) dan catatan Team (``"team"``) untuk rute pemilik di desktop.
Riwayat dan Undo = revisi ``bot_doc_revisions`` (catatan Team tanpa riwayat). Tidak menyentuh ``agent_memories``.
"""

from __future__ import annotations

import re
from typing import Any, Optional

import agent_memory
import bot_memory
from agent_context import documents
from secret_redaction import redact_secrets
from store import bot_teams, bots, db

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


def _raw(kind: str, scope_id: str) -> tuple[list[str], int]:
    """``(baris apa adanya, versi dokumen)``; galat bila Bot atau Team tidak ada."""
    if kind == "bot":
        if bots.get_bot(scope_id) is None:
            raise ValueError("bot_not_found")
        doc = bots.get_bot_doc(scope_id, "memory")
    else:
        doc = bot_teams.get_team_notes(scope_id)
        if doc is None:
            raise ValueError("team_not_found")
    content = doc["content"] if doc else ""
    return (content.split("\n") if content else []), (doc["version"] if doc else 0)


def _find(raw: list[str], key: str) -> Optional[int]:
    return next((i for i, line in enumerate(raw) if line.strip() and line_key(line) == key), None)


def owner_lines(kind: str, scope_id: str) -> dict[str, Any]:
    """Versi dokumen dan barisnya. ``origin`` hanya bila tercatat di riwayat (catatan Team tidak punya: None)."""
    with db.transaction():  # isi dan versi dari saat yang sama
        raw, version = _raw(kind, scope_id)
        origins = {e["text"].strip(): e["source"] for e in bots.bot_doc_history(scope_id)["entries"] if e["created_at"]} if kind == "bot" else {}
        pinned = agent_memory.pinned_keys(kind, scope_id)
    return {
        "version": version,
        "lines": [
            {"key": line_key(line), "text": body(line.strip()), "pinned": line_key(line) in pinned, "origin": origins.get(line.strip())}
            for line in raw if line.strip()
        ],
    }


def owner_change(kind: str, scope_id: str, key: Optional[str], text: Optional[str], expected_version: int) -> dict[str, Any]:
    """Tambah (``key`` None), ubah, atau lupakan (``text`` None) satu baris. Semat ikut ke teks baru dalam transaksi yang sama."""
    if text is not None:
        text = text.strip()
        if len(text.splitlines()) != 1:
            raise ValueError("invalid_line")
    with db.transaction():
        raw, version = _raw(kind, scope_id)
        if expected_version != version:
            raise ValueError("doc_version_conflict")
        if key is None:
            while raw and not raw[-1].strip():
                raw.pop()
            marker = _BULLET.match(raw[-1]).group(0) if raw else ""  # type: ignore[union-attr]
            raw.append(marker + body(text) if marker.strip() else text)  # type: ignore[operator, arg-type]
        else:
            index = _find(raw, key)
            if index is None:
                raise ValueError("line_not_found")
            if text is None:
                forgotten = raw.pop(index)
                if kind == "bot" and _find(raw, key) is None:
                    agent_memory.forget_learned(set(), [forgotten])
            else:
                marker = _BULLET.match(raw[index]).group(0)  # type: ignore[union-attr]
                raw[index] = marker + body(text) if marker.strip() else text
        content = "\n".join(raw)
        if kind == "bot":
            summary = "Added a line" if key is None else "Forgot a line" if text is None else "Edited a line"
            bots.set_bot_doc(scope_id, "memory", content, source="owner", summary=summary, expected_version=version)
        else:
            bot_teams.set_team_notes(scope_id, content)
        if key is not None and key in agent_memory.pinned_keys(kind, scope_id):
            if text is not None:
                agent_memory.pin(kind, scope_id, line_key(raw[index]))
            if _find(raw, key) is None:  # baris kembar yang tersisa tetap tersemat
                agent_memory.unpin(kind, scope_id, key)
        return owner_lines(kind, scope_id)


def owner_pin(kind: str, scope_id: str, key: str, pinned: bool) -> dict[str, Any]:
    with db.transaction():
        if _find(_raw(kind, scope_id)[0], key) is None:
            raise ValueError("line_not_found")
        (agent_memory.pin if pinned else agent_memory.unpin)(kind, scope_id, key)
        return owner_lines(kind, scope_id)


def revert(bot_id: str, version: Any, summary: str) -> Optional[dict[str, Any]]:
    """Kembalikan memori ke isi sebelum revisi ``version``, hanya bila itu masih yang terbaru; selain itu None."""
    with db.transaction():
        newest = bots.list_bot_doc_revisions(bot_id, "memory", limit=2)
        if len(newest) < 2 or str(newest[0]["version"]) != str(version):
            return None
        agent_memory.mark_undone(f"bot_line:{bot_id}:{version}")
        return bots.set_bot_doc(bot_id, "memory", newest[1]["content"], source="undo", summary=summary, expected_version=newest[0]["version"])
