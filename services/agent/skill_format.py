"""Format skill agentskills.io (Fase 7): parser ``SKILL.md``, validator, hash pohon, dan alias nama tool.

Spesifikasi: https://agentskills.io/specification (diperiksa 2026-10-21). Ringkasnya:

* satu folder berisi ``SKILL.md`` (frontmatter YAML + isi Markdown) dan folder opsional ``scripts/``, ``references/``, ``assets/``;
* ``name``: 1-64 karakter huruf kecil/angka/tanda hubung, tidak diawali/diakhiri/berurutan ``-``, sama dengan nama folder;
* ``description``: 1-1024 karakter; ``compatibility``: 1-500; ``metadata``: peta string -> string; ``allowed-tools``: string dipisah spasi.

Tambahan keamanan Works: tanpa symlink, batas jumlah/ukuran file, jalur tidak boleh keluar folder, dan file teks yang memuat kredensial
ditolak. Field frontmatter tak dikenal TIDAK menolak skill (dibawa sebagai peringatan). ``allowed-tools`` hanyalah permintaan; ia
tidak pernah memberi izin apa pun (izin tetap dari ``permissions.py``).

Modul ini murni (tanpa DB/jaringan).
"""

from __future__ import annotations

import hashlib
import os
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Optional

import yaml

import secret_patterns

SKILL_FILE = "SKILL.md"
MAX_NAME_CHARS = 64
MAX_DESCRIPTION_CHARS = 1024
MAX_COMPATIBILITY_CHARS = 500
MAX_FILES = 200
MAX_FILE_BYTES = 512 * 1024
MAX_TOTAL_BYTES = 2 * 1024 * 1024
RECOMMENDED_MAX_BODY_LINES = 500
KNOWN_FIELDS = frozenset({"name", "description", "license", "compatibility", "metadata", "allowed-tools"})
_NAME_RE = re.compile(r"[^\W_]+(?:-[^\W_]+)*", re.UNICODE)
_FRONTMATTER_RE = re.compile(r"\A---[ \t]*\r?\n(.*?)\r?\n---[ \t]*(?:\r?\n|\Z)(.*)\Z", re.DOTALL)
_BAD_FILENAME_CHARS = re.compile(r'[<>:"|?*\x00-\x1f]')

# Nama tool dari ekosistem lain (Claude Code, Hermes) -> tool Works. Hanya untuk ditampilkan sebagai "permintaan"; bukan izin.
TOOL_ALIASES: dict[str, str] = {
    "bash": "run_shell",
    "shell": "run_shell",
    "read": "read_file",
    "write": "write_file",
    "edit": "edit",
    "multiedit": "apply_patch",
    "glob": "list_dir",
    "ls": "list_dir",
    "grep": "search_files",
    "websearch": "web_search",
    "web_search": "web_search",
}
WORKS_TOOLS = frozenset({"run_shell", "read_file", "write_file", "edit", "apply_patch", "list_dir", "search_files", "web_search", "memory_search", "session_search", "memory_save", "use_skill"})


@dataclass
class SkillReport:
    ok: bool = False
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    name: str = ""
    description: str = ""
    license: Optional[str] = None
    compatibility: Optional[str] = None
    metadata: dict[str, str] = field(default_factory=dict)
    requested_tools: list[str] = field(default_factory=list)
    mapped_tools: list[str] = field(default_factory=list)
    unknown_fields: dict[str, Any] = field(default_factory=dict)
    body: str = ""
    file_count: int = 0
    total_bytes: int = 0
    tree_hash: str = ""

    def as_dict(self) -> dict[str, Any]:
        data = dict(self.__dict__)
        data.pop("body", None)
        return data


def split_frontmatter(text: str) -> tuple[Optional[dict[str, Any]], str, Optional[str]]:
    """(frontmatter, isi, galat). Frontmatter harus mapping YAML di antara dua baris ``---`` pada awal file."""
    match = _FRONTMATTER_RE.match(text.lstrip("﻿"))
    if not match:
        return None, text, "SKILL.md harus diawali frontmatter YAML di antara baris '---'."
    try:
        loaded = yaml.safe_load(match.group(1))
    except yaml.YAMLError:
        return None, match.group(2), "Frontmatter bukan YAML yang valid."
    if not isinstance(loaded, dict):
        return None, match.group(2), "Frontmatter harus berupa pemetaan (key: value)."
    return loaded, match.group(2), None


def valid_name(name: Any) -> bool:
    return (
        isinstance(name, str)
        and 1 <= len(name) <= MAX_NAME_CHARS
        and name == name.lower()
        and _NAME_RE.fullmatch(name) is not None
    )


def map_tool_aliases(requested: list[str]) -> tuple[list[str], list[str]]:
    """(tool Works yang dikenali, nama yang tidak dikenali). ``Bash(git:*)`` -> ``run_shell``; bentuk tool Works sendiri dibiarkan."""
    mapped: list[str] = []
    unknown: list[str] = []
    for item in requested:
        base = re.split(r"[(:]", item, maxsplit=1)[0].strip()
        target = TOOL_ALIASES.get(base.lower()) or (base if base in WORKS_TOOLS else None)
        if target is None:
            unknown.append(item)
        elif target not in mapped:
            mapped.append(target)
    return mapped, unknown


def _walk_files(root: Path, report: SkillReport) -> list[Path]:
    files: list[Path] = []
    resolved_root = os.path.realpath(root)
    for current, dirs, names in os.walk(root, followlinks=False):
        current_path = Path(current)
        for entry in list(dirs) + list(names):
            path = current_path / entry
            relative = path.relative_to(root).as_posix()
            if path.is_symlink() or (hasattr(os.path, "isjunction") and os.path.isjunction(path)):
                report.errors.append(f"Symlink/junction tidak diizinkan: {relative}")
            elif not os.path.realpath(path).startswith(resolved_root):
                report.errors.append(f"Jalur keluar dari folder skill: {relative}")
            elif _BAD_FILENAME_CHARS.search(entry) or entry in {".", ".."} or entry.endswith((" ", ".")):
                report.errors.append(f"Nama file tidak aman: {relative}")
        dirs[:] = [d for d in dirs if not (current_path / d).is_symlink()]
        for name in names:
            path = current_path / name
            if not path.is_symlink():
                files.append(path)
    return sorted(files)


def tree_hash(root: Path) -> str:
    """SHA-256 deterministik atas jalur relatif + isi semua file (urutan jalur)."""
    digest = hashlib.sha256()
    for path in sorted((p for p in root.rglob("*") if p.is_file() and not p.is_symlink()), key=lambda p: p.relative_to(root).as_posix()):
        digest.update(path.relative_to(root).as_posix().encode("utf-8"))
        digest.update(b"\0")
        digest.update(hashlib.sha256(path.read_bytes()).digest())
    return digest.hexdigest()


def validate_skill_dir(root: Path, expected_name: Optional[str] = None) -> SkillReport:
    """Validasi folder skill. ``expected_name``: nama yang harus sama dengan ``name`` (default: nama folder)."""
    report = SkillReport()
    root = Path(root)
    if not root.is_dir():
        report.errors.append("Bukan folder.")
        return report
    skill_file = root / SKILL_FILE
    if not skill_file.is_file() or skill_file.is_symlink():
        report.errors.append("SKILL.md tidak ditemukan.")
        return report

    files = _walk_files(root, report)
    report.file_count = len(files)
    report.total_bytes = sum(p.stat().st_size for p in files)
    if len(files) > MAX_FILES:
        report.errors.append(f"Terlalu banyak file ({len(files)} > {MAX_FILES}).")
    if report.total_bytes > MAX_TOTAL_BYTES:
        report.errors.append(f"Ukuran total melebihi {MAX_TOTAL_BYTES} byte.")
    seen: set[str] = set()
    for path in files:
        relative = path.relative_to(root).as_posix()
        if relative.lower() in seen:
            report.errors.append(f"Nama file bentrok (beda huruf besar-kecil saja): {relative}")
        seen.add(relative.lower())
        size = path.stat().st_size
        if size > MAX_FILE_BYTES:
            report.errors.append(f"File terlalu besar (> {MAX_FILE_BYTES} byte): {relative}")
            continue
        try:
            text = path.read_bytes().decode("utf-8")
        except UnicodeDecodeError:
            continue  # biner (gambar, dst.): tidak dipindai
        # Detektor berbentuk pasti (15.13-c); penyensor prompt ``redact_secrets`` salah menolak ``token = os.environ.get(..)`` dan mati bila sakelarnya dimatikan.
        if secret_patterns.find_secrets(text, allow_placeholders=True):
            report.errors.append(f"File memuat kredensial: {relative}")
    if report.errors and any("terlalu" in e.lower() for e in report.errors):
        return report  # jangan parse file raksasa

    frontmatter, body, problem = split_frontmatter(skill_file.read_text(encoding="utf-8", errors="replace"))
    report.body = body
    if problem:
        report.errors.append(problem)
        return report
    assert frontmatter is not None

    name, description = frontmatter.get("name"), frontmatter.get("description")
    if not valid_name(name):
        report.errors.append("name tidak valid: 1-64 huruf kecil/angka/tanda hubung, tidak diawali/diakhiri/berurutan '-'.")
    else:
        report.name = name
        if name != (expected_name or root.name):
            report.errors.append(f"name '{name}' harus sama dengan nama folder '{expected_name or root.name}'.")
    if not isinstance(description, str) or not description.strip():
        report.errors.append("description wajib dan tidak boleh kosong.")
    elif len(description) > MAX_DESCRIPTION_CHARS:
        report.errors.append(f"description lebih dari {MAX_DESCRIPTION_CHARS} karakter.")
    else:
        report.description = description.strip()

    license_value = frontmatter.get("license")
    if license_value is not None:
        if isinstance(license_value, str):
            report.license = license_value
        else:
            report.errors.append("license harus berupa teks.")
    compatibility = frontmatter.get("compatibility")
    if compatibility is not None:
        if not isinstance(compatibility, str) or not 1 <= len(compatibility) <= MAX_COMPATIBILITY_CHARS:
            report.errors.append(f"compatibility harus teks 1-{MAX_COMPATIBILITY_CHARS} karakter.")
        else:
            report.compatibility = compatibility
    metadata = frontmatter.get("metadata")
    if metadata is not None:
        if isinstance(metadata, dict) and all(isinstance(k, str) and isinstance(v, (str, int, float)) and not isinstance(v, bool) for k, v in metadata.items()):
            report.metadata = {k: str(v) for k, v in metadata.items()}
        else:
            report.errors.append("metadata harus peta string -> string.")
    allowed = frontmatter.get("allowed-tools")
    if allowed is not None:
        if isinstance(allowed, str):
            report.requested_tools = allowed.split()
        elif isinstance(allowed, list) and all(isinstance(x, str) for x in allowed):
            report.requested_tools = list(allowed)
            report.warnings.append("allowed-tools sebaiknya string dipisah spasi.")
        else:
            report.errors.append("allowed-tools harus string dipisah spasi.")
    report.mapped_tools, unknown_tools = map_tool_aliases(report.requested_tools)
    if unknown_tools:
        report.warnings.append("allowed-tools berisi tool yang tidak dikenal Works: " + ", ".join(unknown_tools))
    if report.requested_tools:
        report.warnings.append("allowed-tools hanyalah permintaan; tidak menambah izin apa pun.")

    report.unknown_fields = {k: v for k, v in frontmatter.items() if k not in KNOWN_FIELDS}
    if report.unknown_fields:
        report.warnings.append("Field tidak dikenal dibiarkan: " + ", ".join(sorted(report.unknown_fields)))
    if body.count("\n") + 1 > RECOMMENDED_MAX_BODY_LINES:
        report.warnings.append(f"SKILL.md lebih dari {RECOMMENDED_MAX_BODY_LINES} baris; pindahkan rujukan ke references/.")
    report.tree_hash = tree_hash(root)
    report.ok = not report.errors
    return report
