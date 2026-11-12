"""Folder manifes milik pemilik untuk katalog terkurasi (1.9.0): menambah item tanpa merilis versi baru.

Berkas ``*.json`` di folder ini berbentuk sama dengan ``catalog/curated.json`` (``{"version": 1, "items": [...]}``) dan diperiksa dengan ``curated_catalog.validate_entry``.
Bedanya dengan manifes bawaan: satu berkas atau item yang salah DILEWATI dan dilaporkan (``errors``), tidak menolak seluruh katalog; id yang bentrok dengan item bawaan
atau berkas lain ditolak. Folder ini adalah batas kepercayaan: isinya hanya boleh ditulis pemilik, jadi jalurnya dilindungi dari tool agent (``permissions.protected_paths``)
dan sakelar persetujuan otomatis (``auto_enabled``) hanya diubah dari UI desktop oleh pemilik (mati bawaan).
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any, Optional

import curated_catalog
from store import db

FOLDER_KEY = "catalog_feed_folder"
AUTO_KEY = "catalog_auto_approve"
MAX_FILE_BYTES = 2 * 1024 * 1024
MAX_FILES = 50
MAX_ITEMS = 500

_cache: dict[str, Any] = {"stamp": None, "result": ([], [])}


def _setting(key: str) -> Optional[Any]:
    row = db.row("SELECT value FROM app_settings WHERE key = ?", (key,))
    if row is None:
        return None
    try:
        return json.loads(row["value"]) if isinstance(row["value"], str) else row["value"]
    except ValueError:
        return None


def _store(key: str, value: Any) -> None:
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (key, json.dumps(value), db.now_iso()),
    )


def default_folder() -> Path:
    """``%USERPROFILE%\\Works\\catalog``; ``WORKS_CATALOG_FEED_DIR`` menggantinya (pelari tes memakainya supaya tes tidak membaca folder nyata pemilik)."""
    override = os.getenv("WORKS_CATALOG_FEED_DIR", "").strip()
    return Path(override) if override else Path.home() / "Works" / "catalog"


def folder() -> Path:
    value = _setting(FOLDER_KEY)
    return Path(value) if isinstance(value, str) and value.strip() else default_folder()


def set_folder(path: Optional[str]) -> Path:
    """Ubah folder manifes (``None``/kosong = bawaan). Harus jalur absolut; tidak boleh di dalam data Works atau kode aplikasi."""
    if path is None or not str(path).strip():
        db.execute("DELETE FROM app_settings WHERE key = ?", (FOLDER_KEY,))
        return default_folder()
    candidate = Path(str(path).strip())
    if not candidate.is_absolute() or "\x00" in str(path):
        raise ValueError("The manifest folder must be an absolute path.")
    resolved = candidate.resolve()
    for forbidden in (db.data_dir().resolve(), Path(__file__).resolve().parent):
        if resolved == forbidden or forbidden in resolved.parents:
            raise ValueError("The manifest folder cannot be inside the Works data or program folder.")
    _store(FOLDER_KEY, str(resolved))
    return resolved


def auto_enabled() -> bool:
    return _setting(AUTO_KEY) is True


def set_auto_enabled(value: bool) -> None:
    _store(AUTO_KEY, bool(value))


def _files(root: Path) -> list[Path]:
    try:
        found = sorted(p for p in root.glob("*.json") if p.is_file() and not p.is_symlink())
    except OSError:
        return []
    return found[:MAX_FILES]


def _stamp(files: list[Path]) -> tuple:
    stamp = []
    for path in files:
        try:
            info = path.stat()
        except OSError:
            continue
        stamp.append((path.name, info.st_mtime_ns, info.st_size))
    return tuple(stamp)


def load_folder() -> tuple[list[dict[str, Any]], list[dict[str, str]]]:
    """Item yang sah dari folder dan daftar galat per berkas/item. Tidak pernah melempar."""
    root = folder()
    files = _files(root)
    stamp = (str(root), _stamp(files), tuple(sorted(item["id"] for item in curated_catalog.load())))
    if _cache["stamp"] == stamp:
        return _cache["result"]
    bundled_ids = {entry["id"] for entry in curated_catalog.load()}
    seen: set[str] = set()
    entries: list[dict[str, Any]] = []
    errors: list[dict[str, str]] = []
    for path in files:
        try:
            if path.stat().st_size > MAX_FILE_BYTES:
                raise ValueError("the file is larger than 2 MB")
            document = json.loads(path.read_text(encoding="utf-8"))
            if not isinstance(document, dict) or document.get("version") != curated_catalog.MANIFEST_VERSION or not isinstance(document.get("items"), list):
                raise ValueError(f"expected an object with version {curated_catalog.MANIFEST_VERSION} and an items list")
        except (OSError, ValueError) as exc:
            errors.append({"file": path.name, "id": "", "message": f"The file was skipped: {exc}"})
            continue
        for raw in document["items"]:
            try:
                entry = curated_catalog.validate_entry(raw)
                if entry["id"] in bundled_ids:
                    raise curated_catalog.CuratedError("curated_manifest_invalid", f"Curated catalog item '{entry['id']}': the id is already used by a bundled item.")
                if entry["id"] in seen:
                    raise curated_catalog.CuratedError("curated_manifest_invalid", f"Curated catalog item '{entry['id']}': the id appears more than once.")
                if len(entries) >= MAX_ITEMS:
                    raise ValueError("too many items in the manifest folder")
            except (curated_catalog.CuratedError, ValueError) as exc:
                errors.append({"file": path.name, "id": str(raw.get("id") if isinstance(raw, dict) else ""), "message": str(exc)})
                continue
            seen.add(entry["id"])
            entries.append(entry)
    _cache.update({"stamp": stamp, "result": (entries, errors)})
    return entries, errors


def entries() -> list[dict[str, Any]]:
    """Item bawaan ditambah item sah dari folder pemilik."""
    return [*curated_catalog.load(), *load_folder()[0]]


def folder_ids() -> frozenset:
    return frozenset(entry["id"] for entry in load_folder()[0])


def status() -> dict[str, Any]:
    items, errors = load_folder()
    root = folder()
    return {"enabled": auto_enabled(), "folder": str(root), "folder_exists": root.is_dir(), "items": len(items), "errors": errors}
