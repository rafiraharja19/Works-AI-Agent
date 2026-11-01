"""Penyimpanan versi tool yang disetujui (Fase 9.6a): salinan tak berubah di ``<data>/tools/<nama>/v<versi>/`` berikut hash registry.

Kode tool yang aktif SELALU dibaca dari sini (bukan dari folder permintaan atau folder kerja agent), dan ``verify`` memeriksa hash tiap kali
sebelum dipakai (9.6b menjalankannya di kontainer). Agent tidak punya jalur tulis ke folder ini (jalur terlindungi menurut ``permissions``
berlaku untuk kode supervisor; folder data berada di luar folder yang diizinkan agent).
"""

from __future__ import annotations

import os
import shutil
import uuid
from pathlib import Path
from typing import Any, Optional

import skill_format
import tool_runtime
from supervisor import registry


class ToolStoreError(Exception):
    pass


def tools_dir() -> Path:
    return tool_runtime.tools_dir()


def version_dir(name: str, version: int) -> Path:
    return tool_runtime.version_dir(name, version)


def _copy_atomic(source: Path, target: Path, *, ignore: Any = None) -> None:
    """Salin ke folder sementara di samping ``target`` lalu ganti nama: tidak pernah ada ``target`` yang setengah jadi (21.6-5, D1-13)."""
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.parent / f".tmp-{target.name}-{uuid.uuid4().hex[:8]}"
    try:
        shutil.copytree(source, temporary, symlinks=False, ignore=ignore)
        os.replace(temporary, target)
    except BaseException:
        shutil.rmtree(temporary, ignore_errors=True)
        raise


def store_deps(name: str, version: int, deps_dir: Path) -> Optional[Path]:
    """Salin ``deps_dir`` (``site`` + ``deps.json`` hasil bangunan supervisor) bila registry mencatat dependensi; hash harus sama dengan catatan."""
    row = registry.get_version(name, version)
    expected = tool_runtime.recorded_deps_hash(row) if row else None
    deps_dir = Path(deps_dir)
    if expected is None:
        return None
    site = deps_dir / "site"
    if not site.is_dir() or skill_format.tree_hash(site) != expected:
        raise ToolStoreError("the dependencies do not match the hash recorded by the supervisor")
    target = tool_runtime.deps_version_dir(name, version)
    if target.exists():
        raise ToolStoreError("the dependencies of that version are already stored")
    _copy_atomic(deps_dir, target)
    return target


def store_version(name: str, version: int, source_folder: Path) -> Path:
    """Salin kandidat ke penyimpanan tetap setelah memastikan isinya sama dengan hash registry. Tidak menimpa versi yang ada."""
    row = registry.get_version(name, version)
    if row is None:
        raise ToolStoreError("the version is not registered")
    if skill_format.tree_hash(Path(source_folder)) != row["content_hash"]:
        raise ToolStoreError("the folder contents do not match the reviewed hash")
    target = version_dir(name, version)
    if target.exists():
        raise ToolStoreError("that version is already stored")
    _copy_atomic(Path(source_folder), target, ignore=shutil.ignore_patterns(".git"))
    return target


def discard(name: str, version: int) -> None:
    """Buang salinan versi (dan dependensinya) yang baru dibuat oleh persetujuan yang gagal, supaya persetujuan bisa diulang (21.6-5, H-40)."""
    for folder in (version_dir(name, version), tool_runtime.deps_version_dir(name, version)):
        shutil.rmtree(folder, ignore_errors=True)


def verify(name: str, version: int) -> Path:
    """Folder versi bila hash-nya masih cocok dengan registry; selain itu ``ToolStoreError`` (tool dianggap rusak, tidak dijalankan)."""
    row = registry.get_version(name, version)
    target = version_dir(name, version)
    if row is None or not target.is_dir():
        raise ToolStoreError("the version is not stored")
    if skill_format.tree_hash(target) != row["content_hash"]:
        raise ToolStoreError("the tool contents changed outside of an approval")
    return target


def describe(name: str, version: int) -> dict[str, Any]:
    target = version_dir(name, version)
    return {"path": str(target), "stored": target.is_dir()}


def gc_versions(keep_inactive: int) -> dict[str, int]:
    """Buang folder versi tool (dan dependensinya) yang TIDAK aktif, menyisakan ``keep_inactive`` versi tidak aktif terbaru per tool.

    Versi aktif tidak pernah dibuang, dan versi sebelumnya (kandidat tarik/rollback) tetap ada selama ``keep_inactive`` >= 1.
    Folder tanpa baris registry dibiarkan (bukan milik kita untuk dihapus).
    """
    removed = {"tools": 0, "deps": 0}
    root = tools_dir()
    if not root.is_dir():
        return removed
    for tool_dir in sorted(p for p in root.iterdir() if p.is_dir()):
        known = {int(v["version"]): v["status"] for v in registry.versions(tool_dir.name)}
        stored = sorted((int(p.name[1:]) for p in tool_dir.iterdir() if p.is_dir() and p.name[1:].isdigit()), reverse=True)
        inactive = [number for number in stored if number in known and known[number] != "aktif"]
        for number in inactive[max(keep_inactive, 0):]:
            for folder, key in ((version_dir(tool_dir.name, number), "tools"), (tool_runtime.deps_version_dir(tool_dir.name, number), "deps")):
                if folder.is_dir():
                    shutil.rmtree(folder, ignore_errors=True)
                    removed[key] += 1
    return removed
