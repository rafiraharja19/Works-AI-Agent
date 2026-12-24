"""Pemeriksa settings proyek sebelum tool bawaan mesin CLI boleh jalan (37.3, ADR CLI keputusan 16).

CLI memuat hook proyek hanya dari dua berkas di ``<cwd>/.claude``. Daftar izin, bukan daftar larangan: ``env``, ``apiKeyHelper``,
plugin, dan kunci baru juga bisa menjalankan perintah. Apa pun yang tidak bisa dibaca atau diurai adalah temuan.

Berkas memori (``CLAUDE.md``, ``CLAUDE.local.md``, rules) ikut diperiksa: CLI mengirim isi ``@impor``-nya ke model tanpa hook dan tanpa
kartu. Impor ke berkas rahasia atau terlarang tidak pernah bisa dipercaya.

Pemilik boleh mempercayai satu folder untuk satu sidik isi (``store.app_settings.trust_folder``); hanya temuan yang isinya terbaca utuh.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
from typing import Optional

FILES = ("settings.json", "settings.local.json")
MAX_BYTES = 1_000_000
MEMORY_MAX_DEPTH = 8  # CLI berhenti di 4 lompatan (diuji); lebih dalam di sini dengan sengaja
MEMORY_MAX_FILES = 200
MEMORY_MAX_IMPORTS = 2_000
# Lebih luas daripada CLI (blok kode dan komentar ikut): ragu = tolak. Huruf/angka sebelum ``@`` = alamat surel, bukan impor.
_IMPORT = re.compile(r"(?<![A-Za-z0-9])@((?:\\ |[^\s\x00]){1,1000})")
_CUT = re.compile(r"""[#\[\](){}<>*~|`"',;]""")  # markdown yang menempel di belakang jalur
WRITE_REFUSAL = "the agent may not change .claude settings files, because they can run commands."
# shortcut: pencocokan teks, ``cd .claude`` atau jalur rakitan lolos; penjaga sebenarnya pemeriksaan sebelum tiap alat dan hook ``ConfigChange``.
_TRUSTABLE = re.compile(r"\.claude/settings(\.local)?\.json: (hook|setting) ")
_IN_COMMAND = re.compile(r"\.claude[. ]*(::\$index_allocation)?/+(\./+)*settings[^/\s;|&<>]*\.json", re.IGNORECASE)


def is_settings_file(path: str) -> bool:
    """``.claude/settings*.json`` dalam ejaan apa pun yang dibuka Windows sebagai berkas itu (titik/spasi di akhir, aliran ``:``)."""
    parts = [part.split(":")[0].rstrip(". ").lower() for part in os.path.normpath(path).replace("\\", "/").split("/")]
    return len(parts) > 1 and parts[-2] == ".claude" and parts[-1].startswith("settings") and parts[-1].endswith(".json")


def in_command(command: str) -> bool:
    return bool(_IN_COMMAND.search(re.sub(r"[\"'`^]", "", command).replace("\\", "/")))


def find(cwd: Optional[str]) -> tuple[list[str], str]:
    """``(temuan, sha256)``. Temuan kosong = bersih. Sidik mengikuti isi kedua berkas (untuk "percaya per folder")."""
    return inspect(cwd)[:2]


def inspect(cwd: Optional[str]) -> tuple[list[str], str, list[tuple[str, bytes]]]:
    """``find`` plus byte yang dinilai: layar percaya harus menampilkan isi yang sama dengan yang disidik (satu kali baca)."""
    digest = hashlib.sha256()
    findings: list[str] = []
    files: list[tuple[str, bytes]] = []
    if not cwd or not os.path.isdir(cwd):
        return ["no work folder to check"], digest.hexdigest(), files
    for name in FILES:
        label = f".claude/{name}"
        try:
            with open(os.path.join(cwd, ".claude", name), "rb") as handle:
                raw = handle.read(MAX_BYTES + 1)
        except FileNotFoundError:
            digest.update(f"{name}:absent;".encode())
            continue
        except OSError:
            digest.update(f"{name}:unreadable;".encode())
            findings.append(f"{label}: cannot be read")
            continue
        digest.update(f"{name}:{len(raw)};".encode() + raw)
        files.append((label, raw))
        findings.extend(f"{label}: {reason}" for reason in _reasons(raw))
    findings[:0] = _memory_findings(cwd)  # di depan: alasan ``blocked`` hanya memuat tiga pertama
    return findings, digest.hexdigest(), files


def trustable(findings: list[str]) -> bool:
    """Ada yang bisa dipercaya dan semuanya terbaca utuh: berkas tak terbaca, terlalu besar, atau bukan objek JSON tidak pernah bisa."""
    return bool(findings) and all(_TRUSTABLE.match(item) for item in findings)


def is_trusted(cwd: str, findings: list[str], sha256: str) -> bool:
    try:
        from store import app_settings, audit

        return trustable(findings) and app_settings.trusted_folders().get(audit.normalize(cwd)) == sha256
    except Exception:  # noqa: BLE001 - DB gagal = belum dipercaya
        return False


def blocked(cwd: Optional[str]) -> Optional[str]:
    """Satu-satunya keputusan "tool bawaan tidak boleh jalan di folder ini": alasan, atau ``None``."""
    findings, sha256 = find(cwd)
    if not findings or is_trusted(cwd, findings, sha256):
        return None
    what = "the project settings can run commands" if trustable(findings) else "the project folder is not safe to load"
    return f"{what} ({'; '.join(findings[:3])})"


def _memory_files(cwd: str):
    """Berkas memori yang dimuat CLI dari ``cwd`` dan semua induknya; ``None`` = pohon rules terlalu besar untuk diperiksa."""
    home = os.path.normcase(os.path.realpath(os.path.expanduser("~")))
    folders: dict[str, None] = {}
    for folder in (os.path.abspath(cwd), os.path.realpath(cwd)):
        while folder not in folders:
            folders[folder] = None
            folder = os.path.dirname(folder)
    visited: set[str] = set()
    for folder in folders:
        yield os.path.join(folder, "CLAUDE.md")
        yield os.path.join(folder, "CLAUDE.local.md")
        if os.path.normcase(os.path.realpath(folder)) == home:  # ``~/.claude`` memori pemilik: dimuat sumber "user" apa pun putusan di sini
            continue
        yield os.path.join(folder, ".claude", "CLAUDE.md")
        for root, dirs, names in os.walk(os.path.join(folder, ".claude", "rules"), followlinks=True):
            real = os.path.realpath(root)
            if real in visited:  # tautan yang berputar
                dirs.clear()
                continue
            visited.add(real)
            if len(visited) > MEMORY_MAX_FILES:
                yield None
                return
            yield from (os.path.join(root, name) for name in names if name.lower().endswith(".md"))


def _off_limits(path: str) -> bool:
    """Berkas rahasia (menurut nama, sebelum atau sesudah tautan diselesaikan) atau jalur terlarang."""
    import permissions
    from store import audit

    canonical = audit.normalize(path)
    names = (os.path.basename(item).split(":")[0].rstrip(". ") for item in (path, os.path.realpath(path), canonical))
    return bool(permissions.forbidden_reason(canonical)) or any(map(permissions.is_secret_filename, names))


def _spellings(token: str) -> set[str]:
    """Kemungkinan jalur dari satu token ``@``: utuh, atau dipotong di tanda markdown mana pun."""
    full = token.replace("\\ ", " ")
    found = {full, full.rstrip(".,:;!?")} | {full[: match.start()] for match in _CUT.finditer(full)}
    return found - {""}


def _memory_findings(cwd: str) -> list[str]:
    queue: list[tuple[Optional[str], int]] = [(path, 0) for path in _memory_files(cwd)]
    seen: set[str] = set()
    findings: list[str] = []
    imports = 0
    for path, depth in queue:  # ``queue`` bertambah selama ditelusuri (lebar dulu: kedalaman terkecil dikunjungi pertama)
        if path is None or len(seen) > MEMORY_MAX_FILES or imports > MEMORY_MAX_IMPORTS:
            findings.append("project memory: too many files or imports to check")
            break
        real = os.path.realpath(path)
        if real in seen:
            continue
        try:
            label = os.path.relpath(path, cwd).replace("\\", "/")
        except ValueError:  # beda drive
            label = path
        try:
            with open(path, "rb") as handle:
                raw = handle.read(MAX_BYTES + 1)
        except (FileNotFoundError, NotADirectoryError):
            continue
        except OSError:
            findings.append(f"{label}: cannot be read")
            continue
        seen.add(real)
        if _off_limits(path):
            findings.append(f"{label}: imports a secret or forbidden file (the file itself)")
            continue
        if len(raw) > MAX_BYTES:
            findings.append(f"{label}: file is too large to check")
            continue
        text = raw.decode("utf-16" if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8", errors="replace")
        for token in dict.fromkeys(_IMPORT.findall(text)):
            imports += 1
            if imports > MEMORY_MAX_IMPORTS:
                findings.append("project memory: too many files or imports to check")
                return findings
            for name in _spellings(token):
                target = os.path.join(os.path.dirname(real), os.path.expanduser(name))
                if _off_limits(target):
                    findings.append(f"{label}: imports a secret or forbidden file (@{name[:120]})")
                    break
                if depth < MEMORY_MAX_DEPTH and os.path.isfile(target):
                    queue.append((target, depth + 1))
    return findings


def _reasons(raw: bytes) -> list[str]:
    if len(raw) > MAX_BYTES:
        return ["file is too large to check"]
    try:
        data = json.loads(raw.decode("utf-8-sig"))
    except (ValueError, RecursionError):
        return ["not valid JSON"]
    if not isinstance(data, dict):
        return ["not a JSON object"]
    reasons = []
    for key, value in data.items():
        if key in ("$schema", "permissions") or (key == "hooks" and value == {}):
            continue
        if key == "hooks" and isinstance(value, dict):
            reasons.extend(f"hook {event}"[:120] for event in value)
        else:
            reasons.append(f"setting {key}"[:120])
    return reasons
