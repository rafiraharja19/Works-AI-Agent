"""Penyimpanan versi tool yang disetujui (Fase 9.6a): salinan tak berubah di ``<data>/tools/<nama>/v<versi>/`` berikut hash registry.

Kode tool yang aktif SELALU dibaca dari sini (bukan dari folder permintaan atau folder kerja agent), dan ``verify`` memeriksa hash tiap kali
sebelum dipakai (9.6b menjalankannya di kontainer). Agent tidak punya jalur tulis ke folder ini (jalur terlindungi menurut ``permissions``
berlaku untuk kode supervisor; folder data berada di luar folder yang diizinkan agent).
"""

from __future__ import annotations

import shutil
from pathlib import Path
from typing import Any

import skill_format
import tool_runtime
from supervisor import registry


class ToolStoreError(Exception):
    pass


def tools_dir() -> Path:
    return tool_runtime.tools_dir()


def version_dir(name: str, version: int) -> Path:
    return tool_runtime.version_dir(name, version)


def store_version(name: str, version: int, source_folder: Path) -> Path:
    """Salin kandidat ke penyimpanan tetap setelah memastikan isinya sama dengan hash registry. Tidak menimpa versi yang ada."""
    row = registry.get_version(name, version)
    if row is None:
        raise ToolStoreError("versi tidak terdaftar")
    if skill_format.tree_hash(Path(source_folder)) != row["content_hash"]:
        raise ToolStoreError("isi folder tidak sama dengan hash yang dinilai")
    target = version_dir(name, version)
    if target.exists():
        raise ToolStoreError("versi itu sudah tersimpan")
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(source_folder, target, symlinks=False, ignore=shutil.ignore_patterns(".git"))
    return target


def verify(name: str, version: int) -> Path:
    """Folder versi bila hash-nya masih cocok dengan registry; selain itu ``ToolStoreError`` (tool dianggap rusak, tidak dijalankan)."""
    row = registry.get_version(name, version)
    target = version_dir(name, version)
    if row is None or not target.is_dir():
        raise ToolStoreError("versi tidak tersimpan")
    if skill_format.tree_hash(target) != row["content_hash"]:
        raise ToolStoreError("isi tool berubah di luar persetujuan")
    return target


def describe(name: str, version: int) -> dict[str, Any]:
    target = version_dir(name, version)
    return {"path": str(target), "stored": target.is_dir()}
