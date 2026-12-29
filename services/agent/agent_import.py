"""Impor dari agent lain (15.8-e): OpenClaw, Hermes, dan Claude Code -> antrean persetujuan pemilik.

Yang dibaca hanyalah berkas dokumentasi yang dikenal, di dalam folder yang dipilih pemilik (bawaan: folder rumah agent itu):

| Agent | Tentang pengguna | Persona | Memori | Skill |
|---|---|---|---|---|
| OpenClaw (``~/.openclaw/workspace``) | ``USER.md`` | ``SOUL.md`` | ``MEMORY.md`` | ``skills/**/SKILL.md`` |
| Hermes (``$HERMES_HOME`` atau ``~/.hermes``) | ``memories/USER.md`` | ``SOUL.md`` | ``memories/MEMORY.md`` (entri dipisah baris ``§``) | ``skills/**/SKILL.md`` |
| Claude Code (``~/.claude``) | | ``CLAUDE.md`` | | ``skills/**/SKILL.md`` |

Aturan: berkas lain (``auth.json``, ``config.yaml``, ``settings.json``, ``.env``, riwayat, basis data) TIDAK PERNAH dibuka. Berkas harus biasa (bukan tautan), maks 200 KB, dan
berada di bawah folder yang dipilih. Teks yang memuat pola rahasia atau pola injeksi prompt dilewati dengan peringatan (tidak diantrekan). Tidak ada yang berlaku sampai pemilik
menyetujui: teks (About me, Persona, memori) masuk tabel ``import_items``; skill masuk antrean katalog yang sama dengan impor repo (gerbang validasi dan analisis statis yang sama).
"""

from __future__ import annotations

import hashlib
import os
import re
import tempfile
import uuid
from pathlib import Path
from typing import Any, Optional

import agent_memory
import catalog_import
import injection_scan
import personal
import secret_patterns
from secret_redaction import redact_secrets
from store import audit, db

AGENTS = ("openclaw", "hermes", "claude_code")
MAX_FILE_BYTES = 200 * 1024
MAX_MEMORY_ENTRIES = 200
MAX_QUEUED = 500
SEPARATOR = re.compile(r"^\s*§\s*$", re.MULTILINE)
LAYOUT: dict[str, dict[str, Any]] = {
    "openclaw": {"about_me": "USER.md", "persona": "SOUL.md", "memory": "MEMORY.md", "skills": "skills"},
    "hermes": {"about_me": "memories/USER.md", "persona": "SOUL.md", "memory": "memories/MEMORY.md", "skills": "skills"},
    "claude_code": {"about_me": None, "persona": "CLAUDE.md", "memory": None, "skills": "skills"},
}
LABELS = {"openclaw": "OpenClaw", "hermes": "Hermes", "claude_code": "Claude Code"}


class ImportError_(ValueError):
    """Impor ditolak (agent tidak dikenal, folder tidak ada, antrean penuh, status salah)."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


def default_root(agent: str) -> Path:
    if agent == "openclaw":
        return Path.home() / ".openclaw" / "workspace"
    if agent == "hermes":
        return Path(os.getenv("HERMES_HOME") or Path.home() / ".hermes")
    return Path.home() / ".claude"


def _safe_file(root: Path, relative: str) -> Optional[Path]:
    path = root / relative
    try:
        if path.is_symlink() or not path.is_file():
            return None
        resolved = path.resolve()
        if root.resolve() not in resolved.parents:
            return None
        if resolved.stat().st_size > MAX_FILE_BYTES:
            return None
    except OSError:
        return None
    return resolved


def _read(root: Path, relative: str, warnings: list[str]) -> Optional[str]:
    path = _safe_file(root, relative)
    if path is None:
        return None
    try:
        raw = path.read_bytes()
    except OSError:
        return None
    if b"\x00" in raw[:4096]:
        warnings.append(f"{relative}: binary file skipped")
        return None
    return raw.decode("utf-8", errors="replace").replace("\r\n", "\n").strip() or None


def _unsafe(text: str) -> Optional[str]:
    if secret_patterns.find_secrets(text) or redact_secrets(text) != text:  # pola kunci mana pun (penyamar aplikasi atau gerbang) berarti ada rahasia
        return "looks like it contains a key or password"
    if injection_scan.injection_lines(text):
        return "contains text that tries to instruct the assistant"
    return None


def split_memories(text: str) -> list[str]:
    """Entri memori: dipisah baris ``§`` (Hermes); selain itu satu entri per butir daftar, atau per paragraf bila tanpa butir."""
    if SEPARATOR.search(text):
        parts = SEPARATOR.split(text)
    else:
        bullets = [re.sub(r"^\s*[-*]\s+", "", line).strip() for line in text.splitlines() if re.match(r"^\s*[-*]\s+\S", line)]
        parts = bullets if bullets else re.split(r"\n\s*\n", text)
    entries = []
    for part in parts:
        cleaned = " ".join(line for line in part.splitlines() if not line.lstrip().startswith("#")).strip()
        if cleaned:
            entries.append(cleaned)
    return entries


def _digest(agent: str, kind: str, content: str) -> str:
    return hashlib.sha256(f"{agent}|{kind}|{content}".encode("utf-8")).hexdigest()


def _queue_text(agent: str, kind: str, source_file: str, title: str, content: str) -> Optional[dict[str, Any]]:
    digest = _digest(agent, kind, content)
    existing = db.rows("SELECT id FROM import_items WHERE digest = ?", (digest,))
    if existing:
        return None
    item_id = str(uuid.uuid4())
    db.execute(
        "INSERT INTO import_items (id, agent, kind, source_file, title, content, digest, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', ?)",
        (item_id, agent, kind, source_file, title[:120], content, digest, db.now_iso()),
    )
    return public(item_id)


def public(item_id: str) -> Optional[dict[str, Any]]:
    rows = db.rows("SELECT id, agent, kind, source_file, title, content, status, created_at, decided_at FROM import_items WHERE id = ?", (str(item_id),))
    return dict(rows[0]) if rows else None


def list_items(status: Optional[str] = None, limit: int = 200) -> list[dict[str, Any]]:
    where, params = ("WHERE status = ?", (status,)) if status else ("", ())
    rows = db.rows(f"SELECT id, agent, kind, source_file, title, content, status, created_at, decided_at FROM import_items {where} ORDER BY created_at DESC LIMIT ?", (*params, max(1, min(limit, 500))))
    return [dict(row) for row in rows]


def scan(agent: str, path: Optional[str] = None) -> dict[str, Any]:
    """Baca folder agent dan antrekan yang aman. Mengembalikan ``{agent, root, queued, skipped, skills}``; tidak menerapkan apa pun."""
    if agent not in AGENTS:
        raise ImportError_("unknown_agent", "Choose OpenClaw, Hermes, or Claude Code.")
    root = Path(path).expanduser() if path else default_root(agent)
    if not root.is_dir():
        raise ImportError_("folder_not_found", f"The folder {root} was not found. Pick the folder where {LABELS[agent]} keeps its files.")
    if db.scalar("SELECT count(*) FROM import_items WHERE status = 'queued'") >= MAX_QUEUED:
        raise ImportError_("queue_full", "Too many imported items are waiting. Approve or reject some first.")
    layout = LAYOUT[agent]
    queued: list[dict[str, Any]] = []
    skipped: list[dict[str, str]] = []
    warnings: list[str] = []

    def add_text(kind: str, relative: Optional[str], title: str) -> None:
        if not relative:
            return
        text = _read(root, relative, warnings)
        if text is None:
            return
        problem = _unsafe(text)
        if problem:
            skipped.append({"file": relative, "reason": problem})
            return
        clean = redact_secrets(text)
        limit = personal.LIMITS.get(kind, 0)
        if kind in personal.LIMITS and len(clean) > limit:
            skipped.append({"file": relative, "reason": f"longer than the {limit} characters this document allows; shorten it first"})
            return
        item = _queue_text(agent, kind, relative, title, clean)
        if item:
            queued.append(item)

    add_text("about_me", layout["about_me"], f"About me from {LABELS[agent]}")
    add_text("persona", layout["persona"], f"Persona from {LABELS[agent]}")
    memory_text = _read(root, layout["memory"], warnings) if layout["memory"] else None
    if memory_text:
        entries = split_memories(memory_text)
        for entry in entries[:MAX_MEMORY_ENTRIES]:
            problem = _unsafe(entry)
            if problem:
                skipped.append({"file": layout["memory"], "reason": f"a memory {problem}"})
            elif len(entry) > agent_memory.MAX_CONTENT_CHARS:
                skipped.append({"file": layout["memory"], "reason": "a memory is too long"})
            else:
                item = _queue_text(agent, "memory", layout["memory"], entry[:80], redact_secrets(entry))
                if item:
                    queued.append(item)
        if len(entries) > MAX_MEMORY_ENTRIES:
            warnings.append(f"{layout['memory']}: only the first {MAX_MEMORY_ENTRIES} entries were read")
    skills: dict[str, Any] = {"queued": [], "skipped": [], "truncated": False}
    skills_dir = root / layout["skills"]
    if skills_dir.is_dir() and not skills_dir.is_symlink() and root.resolve() in skills_dir.resolve().parents:  # tautan/junction ke folder lain tidak diikuti
        catalog_import.check_quota()
        with tempfile.TemporaryDirectory(prefix="works-agent-import-") as scratch:
            found, bad, truncated = catalog_import.queue_skill_folders(skills_dir, Path(scratch), source="folder", url=f"import:{agent}", subdir=None, commit="")
        skills = {"queued": [catalog_import.summary(item) for item in found], "skipped": bad, "truncated": truncated}
    audit.record("agent_import", "admin", "executed", summary=f"impor dari {LABELS[agent]}: {len(queued)} teks, {len(skills['queued'])} skill", detail={"agent": agent, "queued": len(queued), "skipped": len(skipped)}, actor="user")
    return {"agent": agent, "root": str(root), "queued": queued, "skipped": skipped, "skills": skills, "warnings": warnings}


def _decide(item_id: str, status: str) -> dict[str, Any]:
    item = public(item_id)
    if item is None:
        raise ImportError_("not_found", "There is no such imported item.")
    if item["status"] != "queued":
        raise ImportError_("already_decided", f"This item is already {item['status']}.")
    db.execute("UPDATE import_items SET status = ?, decided_at = ? WHERE id = ?", (status, db.now_iso(), item_id))
    return public(item_id) or item


def approve(item_id: str) -> dict[str, Any]:
    """Terapkan satu item yang disetujui pemilik. Teks pribadi DITAMBAHKAN di akhir dokumen yang ada (riwayat versi memungkinkan dikembalikan)."""
    item = public(item_id)
    if item is None:
        raise ImportError_("not_found", "There is no such imported item.")
    if item["status"] != "queued":
        raise ImportError_("already_decided", f"This item is already {item['status']}.")
    if item["kind"] in personal.KEYS:
        current = personal.get(item["kind"])["content"] or ""
        merged = (current.rstrip() + "\n\n" + item["content"]).strip() if current.strip() else item["content"]
        if len(merged) > personal.LIMITS[item["kind"]]:
            raise ImportError_("too_long", f"Adding this would pass the {personal.LIMITS[item['kind']]} character limit. Shorten the existing text first.")
        personal.set_content(item["kind"], merged, by="user")
    elif item["kind"] == "memory":
        try:
            agent_memory.add(item["content"], kind="fact", source="user", importance=3, origin="import")
        except agent_memory.MemoryError_ as exc:
            raise ImportError_("memory_rejected", str(exc)) from None
    else:
        raise ImportError_("bad_kind", "Unknown item kind.")
    decided = _decide(item_id, "approved")
    audit.record("agent_import", "admin", "approved", summary=f"setujui {item['kind']} dari {LABELS.get(item['agent'], item['agent'])}", detail={"id": item_id, "kind": item["kind"]}, actor="user")
    return decided


def reject(item_id: str) -> dict[str, Any]:
    return _decide(item_id, "rejected")


def remove(item_id: str) -> bool:
    return db.execute("DELETE FROM import_items WHERE id = ?", (str(item_id),)).rowcount > 0
