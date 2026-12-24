"""Pemeriksa settings proyek sebelum tool bawaan mesin CLI boleh jalan (37.3, ADR CLI keputusan 16).

CLI memuat hook proyek hanya dari dua berkas di ``<cwd>/.claude``. Daftar izin, bukan daftar larangan: ``env``, ``apiKeyHelper``,
plugin, dan kunci baru juga bisa menjalankan perintah. Apa pun yang tidak bisa dibaca atau diurai adalah temuan.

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
    return f"the project settings can run commands ({'; '.join(findings[:3])})"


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
