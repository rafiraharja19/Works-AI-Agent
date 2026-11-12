"""Manifes sidecar item katalog (tabel ``catalog_items``, 15.9-b).

Satu baris per (jenis, nama, hash isi). Menindai ulang isi yang sama memperbarui baris itu; isi yang berubah (hash baru) menjadi baris baru
berstatus ``new``, jadi persetujuan lama tidak pernah berlaku untuk isi yang berbeda. Kolom daftar disimpan sebagai teks JSON dan didekode di sini.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Iterable, Optional

import executor
import static_scan
from store import db

KINDS = ("skill", "mcp", "plugin")
SOURCES = ("git", "zip", "folder", "manual")
STATUSES = ("new", "queued", "approved", "rejected")
_LIST_COLUMNS = ("categories", "findings", "runtimes", "env_names", "api_hosts")


def _decode(row: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    if row is None:
        return None
    row = dict(row)
    for column in _LIST_COLUMNS:
        value = row.get(column)
        row[column] = json.loads(value) if isinstance(value, str) else (value or [])
    row["has_scripts"] = bool(row.get("has_scripts"))
    return row


def record(
    kind: str,
    name: str,
    folder: Optional[Path],
    *,
    source: str,
    url: Optional[str] = None,
    subdir: Optional[str] = None,
    commit_sha: Optional[str] = None,
    license: Optional[str] = None,
    tree_hash: str,
    requested_tools: Iterable[str] = (),
    scan: Optional[dict[str, Any]] = None,
    summary: Optional[str] = None,
) -> dict[str, Any]:
    """Pindai ``folder`` dan simpan/perbarui manifesnya. Status awal ``new``; isi yang sama tidak mengubah status yang sudah ada.

    Item tanpa folder (server MCP katalog terkurasi, 19.2) memberi ``scan`` sendiri (bentuk ``static_scan.scan_tree``) dan ``summary``; ``folder`` boleh ``None``.
    """
    if kind not in KINDS:
        raise ValueError(f"unknown catalog kind: {kind}")
    if source not in SOURCES:
        raise ValueError(f"unknown catalog source: {source}")
    if not name or not tree_hash:
        raise ValueError("a catalog item needs a name and a tree hash")
    if scan is None:
        if folder is None:
            raise ValueError("a catalog item needs a folder to scan or a prepared scan")
        scan = static_scan.scan_tree(folder, requested_tools)
    values = {
        "source": source,
        "url": url,
        "subdir": subdir,
        "commit_sha": commit_sha,
        "license": license,
        "risk": scan["risk"],
        "categories": json.dumps(scan["categories"]),
        "findings": json.dumps(scan["findings"]),
        "runtimes": json.dumps(scan["runtimes"]),
        "env_names": json.dumps(scan["env_names"]),
        "api_hosts": json.dumps(scan["api_hosts"]),
        "has_scripts": 1 if scan["has_scripts"] else 0,
        "summary": summary if summary is not None else static_scan.describe(scan),
    }
    existing = db.row("SELECT id FROM catalog_items WHERE kind = ? AND name = ? AND tree_hash = ?", (kind, name, tree_hash))
    now = db.now_iso()
    if existing is not None:
        assignments = ", ".join(f"{column} = ?" for column in values)
        db.execute(f"UPDATE catalog_items SET {assignments}, updated_at = ? WHERE id = ?", (*values.values(), now, existing["id"]))
        return get(existing["id"])  # type: ignore[return-value]
    row = db.insert("catalog_items", {"kind": kind, "name": name, "tree_hash": tree_hash, "updated_at": now, **values})
    return _decode(row)  # type: ignore[return-value]


def get(item_id: str) -> Optional[dict[str, Any]]:
    return _decode(db.row("SELECT * FROM catalog_items WHERE id = ?", (item_id,)))


def by_hash(kind: str, tree_hash: str) -> Optional[dict[str, Any]]:
    """Baris terbaru untuk (jenis, hash isi), atau None. Dipakai katalog terkurasi untuk menandai item yang sudah diantre/disetujui."""
    return _decode(db.row("SELECT * FROM catalog_items WHERE kind = ? AND tree_hash = ? ORDER BY updated_at DESC LIMIT 1", (kind, tree_hash)))


def set_status_by_hash(kind: str, tree_hash: str, status: str) -> int:
    """Samakan status baris katalog (jenis, hash isi) dengan keputusan di tempat lain, mis. persetujuan plugin di Plugins & skills (19.2). Mengembalikan jumlah baris."""
    if status not in STATUSES:
        raise ValueError(f"unknown catalog status: {status}")
    return db.execute("UPDATE catalog_items SET review_status = ?, updated_at = ? WHERE kind = ? AND tree_hash = ?", (status, db.now_iso(), kind, tree_hash)).rowcount


def latest(kind: str, name: str) -> Optional[dict[str, Any]]:
    """Manifes terbaru untuk (jenis, nama), atau None."""
    return _decode(db.row("SELECT * FROM catalog_items WHERE kind = ? AND name = ? ORDER BY updated_at DESC LIMIT 1", (kind, name)))


def list_items(status: Optional[str] = None, kind: Optional[str] = None, limit: int = 200) -> list[dict[str, Any]]:
    clauses, params = [], []
    if status:
        clauses.append("review_status = ?")
        params.append(status)
    if kind:
        clauses.append("kind = ?")
        params.append(kind)
    where = (" WHERE " + " AND ".join(clauses)) if clauses else ""
    return [_decode(r) for r in db.rows(f"SELECT * FROM catalog_items{where} ORDER BY updated_at DESC LIMIT ?", (*params, limit))]  # type: ignore[misc]


def set_image(item_id: str, image: Optional[str]) -> bool:
    """Pilih citra sandbox item (hanya dari ``executor.ALLOWED_IMAGES``); None = bawaan menurut runtime."""
    if image is not None and image not in executor.ALLOWED_IMAGES:
        raise ValueError("the image is not on the allowed list: " + ", ".join(executor.ALLOWED_IMAGES))
    return db.execute("UPDATE catalog_items SET image = ?, updated_at = ? WHERE id = ?", (image, db.now_iso(), item_id)).rowcount > 0


def set_install(item_id: str, install_as: Optional[str], installed_hash: Optional[str]) -> bool:
    """Catat nama terpasang (alias) dan hash salinan terpasang; ``None`` = dipasang dengan nama asli."""
    return db.execute("UPDATE catalog_items SET install_as = ?, installed_hash = ?, updated_at = ? WHERE id = ?", (install_as, installed_hash, db.now_iso(), item_id)).rowcount > 0


def mark_auto_approved(item_id: str, verification: str) -> bool:
    """Tandai baris disetujui oleh kebijakan otomatis (1.9.0) beserta ringkasan gerbang verifikasinya."""
    return db.execute("UPDATE catalog_items SET auto_approved = 1, verification = ?, updated_at = ? WHERE id = ?", (verification, db.now_iso(), item_id)).rowcount > 0


def clear_auto_approved(item_id: str) -> bool:
    """Lepas tanda persetujuan otomatis tanpa mengubah status review (item dibiarkan ``approved`` sebagai milik pemilik)."""
    return db.execute("UPDATE catalog_items SET auto_approved = 0, updated_at = ? WHERE id = ?", (db.now_iso(), item_id)).rowcount > 0


def set_verification(item_id: str, verification: str) -> bool:
    return db.execute("UPDATE catalog_items SET verification = ?, updated_at = ? WHERE id = ?", (verification, db.now_iso(), item_id)).rowcount > 0


def list_auto_approved() -> list[dict[str, Any]]:
    return [_decode(r) for r in db.rows("SELECT * FROM catalog_items WHERE auto_approved = 1 AND review_status = 'approved' ORDER BY updated_at")]  # type: ignore[misc]


def set_review_status(item_id: str, status: str) -> bool:
    if status not in STATUSES:
        raise ValueError("the review status is not valid")
    return db.execute("UPDATE catalog_items SET review_status = ?, updated_at = ? WHERE id = ?", (status, db.now_iso(), item_id)).rowcount > 0


def delete(item_id: str) -> bool:
    return db.execute("DELETE FROM catalog_items WHERE id = ?", (item_id,)).rowcount > 0
