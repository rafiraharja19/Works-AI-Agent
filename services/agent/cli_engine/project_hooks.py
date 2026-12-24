"""Pemeriksa settings proyek sebelum tool bawaan mesin CLI boleh jalan (37.3, ADR CLI keputusan 16).

CLI memuat hook proyek hanya dari dua berkas di ``<cwd>/.claude``. Daftar izin, bukan daftar larangan: ``env``, ``apiKeyHelper``,
plugin, dan kunci baru juga bisa menjalankan perintah. Apa pun yang tidak bisa dibaca atau diurai adalah temuan.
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
_IN_COMMAND = re.compile(r"\.claude[. ]*(::\$index_allocation)?/+(\./+)*settings[^/\s;|&<>]*\.json", re.IGNORECASE)


def is_settings_file(path: str) -> bool:
    """``.claude/settings*.json`` dalam ejaan apa pun yang dibuka Windows sebagai berkas itu (titik/spasi di akhir, aliran ``:``)."""
    parts = [part.split(":")[0].rstrip(". ").lower() for part in os.path.normpath(path).replace("\\", "/").split("/")]
    return len(parts) > 1 and parts[-2] == ".claude" and parts[-1].startswith("settings") and parts[-1].endswith(".json")


def in_command(command: str) -> bool:
    return bool(_IN_COMMAND.search(re.sub(r"[\"'`^]", "", command).replace("\\", "/")))


def find(cwd: Optional[str]) -> tuple[list[str], str]:
    """``(temuan, sha256)``. Temuan kosong = bersih. Sidik mengikuti isi kedua berkas (untuk "percaya per folder")."""
    digest = hashlib.sha256()
    findings: list[str] = []
    if not cwd or not os.path.isdir(cwd):
        return ["no work folder to check"], digest.hexdigest()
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
        findings.extend(f"{label}: {reason}" for reason in _reasons(raw))
    return findings, digest.hexdigest()


def blocked(cwd: Optional[str]) -> Optional[str]:
    """Satu-satunya keputusan "tool bawaan tidak boleh jalan di folder ini": alasan, atau ``None``."""
    findings = find(cwd)[0]
    return f"the project settings can run commands ({'; '.join(findings[:3])})" if findings else None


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
