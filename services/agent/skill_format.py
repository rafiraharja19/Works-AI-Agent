"""Format skill agentskills.io (Fase 7): parser ``SKILL.md``, validator, hash pohon, dan alias nama tool.

Spesifikasi: https://agentskills.io/specification (diperiksa 2026-10-21). Ringkasnya:

* satu folder berisi ``SKILL.md`` (frontmatter YAML + isi Markdown) dan folder opsional ``scripts/``, ``references/``, ``assets/``;
* ``name``: 1-64 karakter huruf kecil/angka/tanda hubung, tidak diawali/diakhiri/berurutan ``-``, sama dengan nama folder;
* ``description``: 1-1024 karakter; ``compatibility``: 1-500; ``metadata``: peta string -> string; ``allowed-tools``: string dipisah spasi.

Tambahan keamanan Works: tanpa symlink, batas jumlah/ukuran file, jalur tidak boleh keluar folder, dan file teks yang memuat kredensial
ditolak. Field frontmatter tak dikenal TIDAK menolak skill (dibawa sebagai peringatan). ``allowed-tools`` hanyalah permintaan; ia
tidak pernah memberi izin apa pun (izin tetap dari ``permissions.py``).

Skill dari ekosistem lain (15.9-a) sering tidak persis mengikuti spesifikasi, jadi hal yang aman diperbaiki diubah menjadi PERINGATAN, bukan
penolakan: ``name`` hilang (diambil dari nama folder), ``description`` hilang (diambil dari isi) atau lebih dari 1024 karakter (dipotong),
``metadata`` bersarang atau bukan teks (diratakan menjadi teks JSON), YAML yang rusak (dibaca per baris ``kunci: nilai``). Hal yang
menyentuh keamanan tetap galat. Semua pesan berbahasa Inggris berawalan kode stabil (``kode: pesan``) agar UI tidak menampilkan teks mentah
berbahasa lain.

Modul ini murni (tanpa DB/jaringan).
"""

from __future__ import annotations

import hashlib
import json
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
MAX_DERIVED_DESCRIPTION_CHARS = 300
MAX_COMPATIBILITY_CHARS = 500
MAX_FILES = 200
MAX_FILE_BYTES = 512 * 1024
MAX_TOTAL_BYTES = 2 * 1024 * 1024
RECOMMENDED_MAX_BODY_LINES = 500
KNOWN_FIELDS = frozenset({"name", "description", "license", "compatibility", "metadata", "allowed-tools", "disable-model-invocation", "requires"})
_NAME_RE = re.compile(r"[^\W_]+(?:-[^\W_]+)*", re.UNICODE)
_FRONTMATTER_RE = re.compile(r"\A---[ \t]*\r?\n(.*?)\r?\n---[ \t]*(?:\r?\n|\Z)(.*)\Z", re.DOTALL)
_BAD_FILENAME_CHARS = re.compile(r'[<>:"|?*\x00-\x1f]')
_LOOSE_LINE_RE = re.compile(r"^([A-Za-z][A-Za-z0-9_-]*)[ \t]*:[ \t]*(.*)$")
_TOOL_TOKEN_RE = re.compile(r"[^\s,()]+(?:\([^)]*\))?")
# Kode galat yang berarti file raksasa/terlalu banyak: jangan lanjut membaca isinya.
_SIZE_CODES = ("too_many_files", "total_too_large", "file_too_large")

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
    disable_model_invocation: bool = False
    body: str = ""
    file_count: int = 0
    total_bytes: int = 0
    tree_hash: str = ""

    def as_dict(self) -> dict[str, Any]:
        data = dict(self.__dict__)
        data.pop("body", None)
        return data


def _loose_frontmatter(block: str) -> Optional[tuple[dict[str, Any], list[str]]]:
    """Cadangan bila ``yaml.safe_load`` gagal (mis. ``description: Gunakan saat: ...``): hanya baris ``kunci: nilai`` di kolom pertama.

    Mengembalikan ``(peta, kunci yang dilewati)`` atau None bila tidak ada satu pun pasangan. Nilai selalu teks; kutip pembungkus dibuang."""
    loaded: dict[str, Any] = {}
    skipped: list[str] = []
    last: Optional[str] = None
    for line in block.splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        match = _LOOSE_LINE_RE.match(line) if not line[0].isspace() else None
        if match:
            last = match.group(1)
            value = match.group(2).strip()
            if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
                value = value[1:-1]
            if value in {">", "|", ">-", "|-", ""}:
                skipped.append(last)  # blok bertingkat/kosong tidak dibaca di mode cadangan
                continue
            loaded[last] = value
        elif last is not None and last not in skipped and last in loaded and line[0].isspace():
            loaded[last] = f"{loaded[last]} {line.strip()}"  # lanjutan baris untuk nilai teks biasa
    return (loaded, skipped) if loaded else None


def split_frontmatter(text: str) -> tuple[Optional[dict[str, Any]], str, Optional[str]]:
    """(frontmatter, isi, galat). Frontmatter harus mapping YAML di antara dua baris ``---`` pada awal file.

    Bila YAML rusak, dicoba pembacaan per baris; frontmatter hasilnya membawa kunci khusus ``__lenient__`` (daftar kunci yang dilewati)."""
    match = _FRONTMATTER_RE.match(text.lstrip("﻿"))
    if not match:
        return None, text, "frontmatter_missing: SKILL.md must start with YAML frontmatter between '---' lines."
    try:
        loaded = yaml.safe_load(match.group(1))
    except yaml.YAMLError:
        fallback = _loose_frontmatter(match.group(1))
        if fallback is None:
            return None, match.group(2), "frontmatter_invalid: the frontmatter is not valid YAML."
        data, skipped = fallback
        return {**data, "__lenient__": skipped}, match.group(2), None
    if not isinstance(loaded, dict):
        return None, match.group(2), "frontmatter_not_mapping: the frontmatter must be a mapping (key: value)."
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
                report.errors.append(f"link_not_allowed: symlinks and junctions are not allowed: {relative}")
            elif not os.path.realpath(path).startswith(resolved_root):
                report.errors.append(f"path_escape: the path leaves the skill folder: {relative}")
            elif _BAD_FILENAME_CHARS.search(entry) or entry in {".", ".."} or entry.endswith((" ", ".")):
                report.errors.append(f"unsafe_filename: unsafe file name: {relative}")
        dirs[:] = [d for d in dirs if not (current_path / d).is_symlink()]
        for name in names:
            path = current_path / name
            if not path.is_symlink():
                files.append(path)
    return sorted(files)


def tree_hash(root: Path, skip_dir: Optional[str] = None) -> str:
    """SHA-256 deterministik atas jalur relatif + isi semua file (urutan jalur)."""
    digest = hashlib.sha256()
    files = (p for p in root.rglob("*") if p.is_file() and not p.is_symlink() and skip_dir not in p.relative_to(root).parts[:-1])
    for path in sorted(files, key=lambda p: p.relative_to(root).as_posix()):
        digest.update(path.relative_to(root).as_posix().encode("utf-8"))
        digest.update(b"\0")
        digest.update(hashlib.sha256(path.read_bytes()).digest())
    return digest.hexdigest()


def _flatten_metadata(metadata: Any, report: SkillReport) -> None:
    if not isinstance(metadata, dict):
        report.warnings.append("metadata_ignored: metadata is not a mapping and was ignored.")
        return
    flattened: list[str] = []
    for key, value in metadata.items():
        text_key = str(key)
        if isinstance(value, str):
            report.metadata[text_key] = value
        elif isinstance(value, bool):
            report.metadata[text_key] = "true" if value else "false"
            flattened.append(text_key)
        elif isinstance(value, (int, float)):
            report.metadata[text_key] = str(value)
        elif value is None:
            report.metadata[text_key] = ""
            flattened.append(text_key)
        else:  # daftar/peta bersarang
            report.metadata[text_key] = json.dumps(value, ensure_ascii=False, default=str)
            flattened.append(text_key)
    if flattened:
        report.warnings.append("metadata_flattened: metadata values that are not plain text were stored as text: " + ", ".join(sorted(flattened)))


def _derive_description(body: str) -> str:
    for line in body.splitlines():
        text = line.strip().lstrip("#").strip()
        if text and not text.startswith(("```", "---", "<!--")):
            return text[:MAX_DERIVED_DESCRIPTION_CHARS]
    return ""


def _parse_bool(value: Any) -> Optional[bool]:
    if isinstance(value, bool):
        return value
    if isinstance(value, str) and value.strip().lower() in {"true", "false"}:
        return value.strip().lower() == "true"
    return None


def validate_skill_dir(root: Path, expected_name: Optional[str] = None) -> SkillReport:
    """Validasi folder skill. ``expected_name``: nama yang harus sama dengan ``name`` (default: nama folder)."""
    report = SkillReport()
    root = Path(root)
    if not root.is_dir():
        report.errors.append("not_a_folder: not a folder.")
        return report
    skill_file = root / SKILL_FILE
    if not skill_file.is_file() or skill_file.is_symlink():
        report.errors.append("skill_file_missing: SKILL.md was not found.")
        return report

    files = _walk_files(root, report)
    report.file_count = len(files)
    report.total_bytes = sum(p.stat().st_size for p in files)
    if len(files) > MAX_FILES:
        report.errors.append(f"too_many_files: too many files ({len(files)} > {MAX_FILES}).")
    if report.total_bytes > MAX_TOTAL_BYTES:
        report.errors.append(f"total_too_large: the total size exceeds {MAX_TOTAL_BYTES} bytes.")
    seen: set[str] = set()
    for path in files:
        relative = path.relative_to(root).as_posix()
        if relative.lower() in seen:
            report.errors.append(f"filename_collision: file names differ only by letter case: {relative}")
        seen.add(relative.lower())
        size = path.stat().st_size
        if size > MAX_FILE_BYTES:
            report.errors.append(f"file_too_large: file is larger than {MAX_FILE_BYTES} bytes: {relative}")
            continue
        try:
            text = path.read_bytes().decode("utf-8")
        except UnicodeDecodeError:
            continue  # biner (gambar, dst.): tidak dipindai
        # Detektor berbentuk pasti (15.13-c); penyensor prompt ``redact_secrets`` salah menolak ``token = os.environ.get(..)`` dan mati bila sakelarnya dimatikan.
        if secret_patterns.find_secrets(text, allow_placeholders=True):
            report.errors.append(f"credential_found: the file contains a credential: {relative}")
    if any(error.startswith(_SIZE_CODES) for error in report.errors):
        return report  # jangan parse file raksasa

    frontmatter, body, problem = split_frontmatter(skill_file.read_text(encoding="utf-8", errors="replace"))
    report.body = body
    if problem:
        report.errors.append(problem)
        return report
    assert frontmatter is not None
    skipped = frontmatter.pop("__lenient__", None)
    if skipped is not None:
        report.warnings.append("frontmatter_lenient: the YAML was not valid, so only simple 'key: value' lines were read" + (f" (skipped: {', '.join(sorted(set(skipped)))})." if skipped else "."))

    folder_name = expected_name or root.name
    name, description = frontmatter.get("name"), frontmatter.get("description")
    if name is None:
        if valid_name(folder_name):
            report.name = folder_name
            report.warnings.append(f"name_derived: name is missing; using the folder name '{folder_name}'.")
        else:
            report.errors.append("name_missing: name is missing and the folder name is not a valid skill name.")
    elif not valid_name(name):
        report.errors.append("name_invalid: name must be 1-64 lowercase letters, digits or hyphens, and not start, end or repeat '-'.")
    else:
        report.name = name
        if name != folder_name:
            report.errors.append(f"name_folder_mismatch: name '{name}' must equal the folder name '{folder_name}'.")
    if description is None or (isinstance(description, str) and not description.strip()):
        derived = _derive_description(body)
        if derived:
            report.description = derived
            report.warnings.append("description_derived: description is missing; using the first line of the instructions.")
        else:
            report.errors.append("description_missing: description is required and cannot be empty.")
    elif not isinstance(description, str):
        report.errors.append("description_invalid: description must be text.")
    else:
        report.description = description.strip()
        if len(report.description) > MAX_DESCRIPTION_CHARS:
            report.description = report.description[:MAX_DESCRIPTION_CHARS].rstrip()
            report.warnings.append(f"description_truncated: description was longer than {MAX_DESCRIPTION_CHARS} characters and was shortened.")

    license_value = frontmatter.get("license")
    if license_value is not None:
        if isinstance(license_value, str):
            report.license = license_value
        else:
            report.errors.append("license_invalid: license must be text.")
    compatibility = frontmatter.get("compatibility")
    if compatibility is not None:
        if not isinstance(compatibility, str) or not 1 <= len(compatibility) <= MAX_COMPATIBILITY_CHARS:
            report.errors.append(f"compatibility_invalid: compatibility must be 1-{MAX_COMPATIBILITY_CHARS} characters of text.")
        else:
            report.compatibility = compatibility
    if frontmatter.get("metadata") is not None:
        _flatten_metadata(frontmatter["metadata"], report)
    allowed = frontmatter.get("allowed-tools")
    if allowed is not None:
        if isinstance(allowed, str):
            report.requested_tools = _TOOL_TOKEN_RE.findall(allowed)
        elif isinstance(allowed, list) and all(isinstance(x, str) for x in allowed):
            report.requested_tools = list(allowed)
            report.warnings.append("allowed_tools_list: allowed-tools should be a space-separated string.")
        else:
            report.errors.append("allowed_tools_invalid: allowed-tools must be a space-separated string.")
    report.mapped_tools, unknown_tools = map_tool_aliases(report.requested_tools)
    if unknown_tools:
        report.warnings.append("allowed_tools_unknown: allowed-tools names tools Works does not know: " + ", ".join(unknown_tools))
    if report.requested_tools:
        report.warnings.append("allowed_tools_request: allowed-tools is only a request; it never grants permission.")
    if "disable-model-invocation" in frontmatter:
        flag = _parse_bool(frontmatter["disable-model-invocation"])
        if flag is None:
            report.warnings.append("disable_model_invocation_invalid: disable-model-invocation must be true or false; it was ignored.")
        else:
            report.disable_model_invocation = flag

    report.unknown_fields = {k: v for k, v in frontmatter.items() if k not in KNOWN_FIELDS}
    if report.unknown_fields:
        report.warnings.append("unknown_fields: unknown frontmatter fields were kept as-is: " + ", ".join(sorted(report.unknown_fields)))
    if body.count("\n") + 1 > RECOMMENDED_MAX_BODY_LINES:
        report.warnings.append(f"body_too_long: SKILL.md is longer than {RECOMMENDED_MAX_BODY_LINES} lines; move reference material into references/.")
    report.tree_hash = tree_hash(root)
    report.ok = not report.errors
    return report
