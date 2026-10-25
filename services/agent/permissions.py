"""Kebijakan izin tool (Fase 4): tingkat izin, folder yang diizinkan, dan keputusan per kanal.

Aturan (lihat docs/ARCHITECTURE.md bagian 5):

| Tingkat | Desktop / web-remote | Telegram |
|---|---|---|
| ``read``  | otomatis | otomatis |
| ``write`` | konfirmasi | konfirmasi lewat tombol |
| ``exec`` (shell, hapus, kirim) | konfirmasi | konfirmasi lewat tombol, atau dinonaktifkan (``WORKS_TELEGRAM_EXEC``) |

Skill, plugin, subagent, dan server MCP tidak pernah menambah izin. Jalur file harus berada di dalam folder yang diizinkan
(``allowed_folders``); ``..``, symlink keluar folder, dan akar drive ditolak.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from store import audit

TIER_READ = "read"
TIER_WRITE = "write"
TIER_EXEC = "exec"
TIER_NETWORK = "network"

ACTION_ALLOW = "allow"
ACTION_ASK = "ask"
ACTION_DENY = "deny"


class PermissionDenied(Exception):
    """Tindakan ditolak oleh kebijakan (bukan oleh pengguna)."""


@dataclass(frozen=True)
class Decision:
    action: str
    reason: str = ""


def telegram_exec_enabled() -> bool:
    return (os.getenv("WORKS_TELEGRAM_EXEC") or "").strip().lower() in ("1", "true", "yes", "on")


def decide(tier: str, channel: str = "desktop") -> Decision:
    """Keputusan dasar menurut tingkat izin dan kanal. Pemeriksaan jalur (``resolve_path``) terpisah dan selalu berlaku."""
    if tier == TIER_READ:
        return Decision(ACTION_ALLOW)
    if tier in (TIER_WRITE, TIER_EXEC, TIER_NETWORK):
        if channel == "telegram" and tier == TIER_EXEC and not telegram_exec_enabled():
            return Decision(ACTION_DENY, "Shell commands are turned off for the Telegram channel.")
        return Decision(ACTION_ASK, "Butuh persetujuan pengguna.")
    return Decision(ACTION_DENY, f"Tingkat izin tidak dikenal: {tier}")


def _is_within(child: str, parent: str) -> bool:
    try:
        return os.path.commonpath([child, parent]) == parent
    except ValueError:  # beda drive
        return False


# Jalur terlindungi (Fase 9.2, docs/design/self-improvement.md bagian 8): tidak dapat DITULIS lewat tool agent walau foldernya diizinkan
# ``readwrite``; membaca tetap boleh. Isinya: kode supervisor dan registry, kebijakan izin, kode eksekusi/sandbox, dan audit.
PROTECTED_RELATIVE = ("supervisor", "permissions.py", "executor.py", "local_access.py", "store/audit.py", "store/migrations")


def protected_paths() -> list[Path]:
    root = Path(__file__).resolve().parent
    return [(root / relative).resolve() for relative in PROTECTED_RELATIVE]


def is_protected(path: Path | str) -> bool:
    candidate = Path(audit.normalize(str(path)))
    return any(_is_within(str(candidate), audit.normalize(str(protected))) for protected in protected_paths())


def resolve_path(path: str, access: str = "read") -> Path:
    """Path absolut kanonik bila berada di folder yang diizinkan dengan akses cukup; selain itu ``PermissionDenied``.

    Path yang belum ada boleh (untuk menulis), asalkan induk terdekat yang ada berada di dalam folder yang diizinkan.
    """
    if not isinstance(path, str) or not path.strip() or "\x00" in path:
        raise PermissionDenied("Path tidak valid.")
    canonical = audit.normalize(path)
    for folder in audit.list_folders():
        if not _is_within(canonical, folder["path"]):
            continue
        if access == "readwrite" and folder["access"] != "readwrite":
            continue
        if access == "readwrite" and is_protected(canonical):
            raise PermissionDenied("Jalur terlindungi: tidak dapat diubah oleh agent.")
        return Path(canonical)
    raise PermissionDenied("Path di luar folder yang diizinkan.")


SECRET_FILE_PREFIXES = ("id_rsa", "id_ed25519", "credentials", "secrets", "secret")


def is_secret_filename(name: str) -> bool:
    """Nama berkas yang tampak berisi rahasia (``.env*``, kunci/sertifikat, ``credentials*``, ``secret*``): tidak dibaca ke model atau dikirim keluar."""
    lowered = name.lower()
    return lowered.startswith(".env") or lowered.endswith((".pem", ".key", ".pfx", ".p12")) or any(lowered.startswith(prefix) for prefix in SECRET_FILE_PREFIXES)


def is_link_like(path: Path | str) -> bool:
    """Symlink atau junction Windows (``is_symlink`` saja tidak mengenali junction)."""
    return os.path.islink(path) or os.path.isjunction(path)


def stays_inside(path: Path | str, root: Path | str) -> bool:
    """Jalur sebenarnya (setelah symlink/junction diselesaikan) tetap di dalam ``root``. Dipakai saat menelusuri isi folder yang diizinkan."""
    try:
        base = os.path.realpath(root)
        return os.path.commonpath([os.path.realpath(path), base]) == base
    except ValueError:  # beda drive
        return False


def resolve_cwd(path: str) -> Path:
    """Folder kerja untuk shell: harus folder yang ada di dalam folder ``readwrite``."""
    resolved = resolve_path(path, "readwrite")
    if not resolved.is_dir():
        raise PermissionDenied("Folder kerja tidak ada.")
    return resolved
