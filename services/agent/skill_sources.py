"""Katalog sumber skill (15.8-d): daftar repo git ``https://`` yang DIPERCAYA pemilik untuk dipindai ke antrean katalog.

* Hanya pemilik (UI/API) yang menambah atau menghapus sumber; agent tidak punya tool untuk itu.
* ``refresh`` memakai jalur yang sama dengan impor repo (``catalog_import.scan_repo``): clone dangkal tanpa hook, validasi format dan kredensial, analisis statis skrip, kuota harian
  dan batas antrean. Tidak ada yang aktif: setiap skill baru atau berubah (hash isi) masuk antrean ``queued`` dan baru terpasang setelah pemilik menyetujuinya.
* "Tepercaya" artinya sumber dipilih pemilik, BUKAN bahwa isinya dilewatkan: gerbang dan persetujuan tetap berlaku untuk tiap skill.
"""

from __future__ import annotations

import re
import uuid
from typing import Any, Optional

import catalog_import
import skills_store
from store import audit, db

MAX_SOURCES = 20
LABEL_CHARS = 80
URL_RE = re.compile(r"^https://[A-Za-z0-9.-]+(?::\d+)?/[^\s?#]+$")


class SourceError(ValueError):
    """Sumber ditolak (URL tidak valid, duplikat, terlalu banyak)."""


class SourceNotFound(SourceError):
    pass


def _clean_subdir(subdir: Optional[str]) -> str:
    raw = (subdir or "").strip()
    text = raw.rstrip("/")
    if text and (".." in text.split("/") or raw.startswith(("/", "\\")) or ":" in text or chr(0) in text or "\\" in text):
        raise SourceError("The subdirectory is not valid.")
    return text


def _public(row: dict[str, Any]) -> dict[str, Any]:
    return dict(row)


def add(url: str, subdir: Optional[str] = None, label: Optional[str] = None) -> dict[str, Any]:
    url = str(url or "").strip().rstrip("/")
    if not URL_RE.match(url):
        raise SourceError("Enter an https:// repository address without a query string.")
    if "@" in url.split("/", 3)[2]:
        raise SourceError("Do not put credentials in the repository URL.")
    clean = _clean_subdir(subdir)
    if db.rows("SELECT 1 FROM skill_sources WHERE url = ? AND subdir = ?", (url, clean)):
        raise SourceError("That source is already in the list.")
    if db.scalar("SELECT count(*) FROM skill_sources") >= MAX_SOURCES:
        raise SourceError(f"The list holds at most {MAX_SOURCES} sources.")
    name = " ".join(str(label or "").split())[:LABEL_CHARS] or url.split("/", 3)[3]
    source_id = str(uuid.uuid4())
    db.execute("INSERT INTO skill_sources (id, url, subdir, label, created_at) VALUES (?, ?, ?, ?, ?)", (source_id, url, clean, name, db.now_iso()))
    audit.record("skill_source", "admin", "approved", summary=f"tambah sumber skill {name}", detail={"url": url, "subdir": clean}, actor="user")
    return get(source_id)  # type: ignore[return-value]


def get(source_id: str) -> Optional[dict[str, Any]]:
    rows = db.rows("SELECT * FROM skill_sources WHERE id = ?", (str(source_id),))
    return _public(rows[0]) if rows else None


def list_sources() -> list[dict[str, Any]]:
    return [_public(row) for row in db.rows("SELECT * FROM skill_sources ORDER BY created_at")]


def remove(source_id: str) -> bool:
    removed = db.execute("DELETE FROM skill_sources WHERE id = ?", (str(source_id),)).rowcount > 0
    if removed:
        audit.record("skill_source", "admin", "approved", summary="hapus sumber skill", detail={"id": str(source_id)}, actor="user")
    return removed


def refresh(source_id: str, runner: Any = None) -> dict[str, Any]:
    """Pindai satu sumber. Hasil: ``{source, scan}``; galat pemindaian dicatat di ``last_error`` lalu dilempar lagi sebagai ``SourceError``."""
    source = get(source_id)
    if source is None:
        raise SourceNotFound("That source is not in the list.")
    now = db.now_iso()
    try:
        scan = catalog_import.scan_repo(source["url"], source["subdir"] or None, runner)
    except (catalog_import.CatalogError, skills_store.SkillError) as exc:
        db.execute("UPDATE skill_sources SET last_scanned_at = ?, last_error = ? WHERE id = ?", (now, str(exc)[:300], source["id"]))
        raise SourceError(str(exc)) from None
    db.execute(
        "UPDATE skill_sources SET last_scanned_at = ?, last_commit = ?, last_queued = ?, last_skipped = ?, last_error = NULL WHERE id = ?",
        (now, str(scan.get("commit") or "")[:40], len(scan.get("queued") or []), len(scan.get("skipped") or []), source["id"]),
    )
    return {"source": get(source["id"]), "scan": scan}
