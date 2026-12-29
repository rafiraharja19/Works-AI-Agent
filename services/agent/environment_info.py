"""Blok "lingkungan komputer" untuk prompt agent: sistem operasi dan jalur folder pengguna (T16-20).

Tanpa ini model menebak jalur bergaya Linux (``/home/user/Downloads``) dan gagal pada permintaan seperti "urutkan Downloads". Jalur diambil dari folder
bawaan Windows (menghormati pengalihan OneDrive), bukan dari tebakan. Hanya dipakai saat tool berkas ditawarkan."""

from __future__ import annotations

import os
import platform
import sys
from pathlib import Path
from typing import Optional

from agent_context import assembler
from agent_context.loader import render

# GUID folder bawaan Windows (Known Folders).
_KNOWN = {
    "Downloads": "{374DE290-123F-4565-9164-39C4925E467B}",
    "Documents": "{FDD39AD0-238F-46AF-ADB4-6C85480369C7}",
    "Desktop": "{B4BFCC3A-DB2C-424C-B029-7FE99A87C641}",
}


def _known_folder(name: str) -> Optional[str]:
    if sys.platform == "win32":
        try:
            import ctypes
            from ctypes import wintypes

            class _Guid(ctypes.Structure):
                _fields_ = [("a", wintypes.DWORD), ("b", wintypes.WORD), ("c", wintypes.WORD), ("d", ctypes.c_ubyte * 8)]

            guid = _Guid()
            ctypes.OleDLL("ole32").CLSIDFromString(ctypes.c_wchar_p(_KNOWN[name]), ctypes.byref(guid))
            buffer = ctypes.c_wchar_p()
            if ctypes.OleDLL("shell32").SHGetKnownFolderPath(ctypes.byref(guid), 0, None, ctypes.byref(buffer)) == 0 and buffer.value:
                value = buffer.value
                ctypes.OleDLL("ole32").CoTaskMemFree(buffer)
                return value
        except Exception:  # noqa: BLE001 - jatuh ke jalur bawaan di bawah
            pass
    candidate = Path.home() / name
    return str(candidate) if candidate.is_dir() else None


def folders() -> dict[str, str]:
    found = {"Home": str(Path.home())}
    for name in _KNOWN:
        value = _known_folder(name)
        if value:
            found[name] = value
    return found


def system_name() -> str:
    return "Windows" if sys.platform == "win32" else platform.system() or "unknown"


def block(allowed_folders: Optional[list[str]] = None) -> str:
    """Teks untuk system instruction ('' bila tidak ada yang berguna)."""
    if assembler.is_lean():
        paths = [f"- {label}: {path}" for label, path in folders().items()]
        if allowed_folders:
            paths.append("- Folders allowed for the agent (no extra approval card): " + "; ".join(allowed_folders))
        return render("lean/environment", system=system_name(), content="\n".join(paths))
    lines = [f"LINGKUNGAN KOMPUTER PENGGUNA: sistem {system_name()}. Pakai jalur ASLI di bawah (bukan tebakan bergaya Linux seperti /home/user atau ~)."]
    lines += [f"- {label}: {path}" for label, path in folders().items()]
    if allowed_folders:
        lines.append("- Folder izin agent (akses tanpa kartu tambahan): " + "; ".join(allowed_folders))
    lines.append(
        "Jalur di luar folder izin BOLEH dipakai: panggil tool-nya, pengguna menyetujui lewat kartu di chat. Jangan menyuruh pengguna memindahkan folder, "
        "menambah folder di pengaturan, atau menjalankan sendiri; jangan meminta pengguna menulis jalur bila folder di atas sudah jelas."
    )
    return "\n".join(lines)
