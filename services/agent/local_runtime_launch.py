"""Peluncur perantara (25.2, M1): menjalankan Ollama/LM Studio lalu langsung keluar.

Dijalankan backend sebagai ``python -I local_runtime_launch.py <exe> <argumen tetap>`` tanpa shell. Karena peluncur sudah berhenti saat Works Quit,
server tidak punya induk hidup di pohon backend, jadi ``taskkill /PID <backend> /T /F`` tidak mencapainya. Hanya pustaka standar (``-I`` tidak
memuat modul Works). Tabel di bawah harus sama dengan ``local_runtime.RUNTIMES`` (dijaga test); path dan argumen divalidasi ulang di sini.
"""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

LAUNCHABLE = {"ollama.exe": ("serve",), "lms.exe": ("server", "start")}
NOT_ALLOWED = 2


def launch(argv: list[str]) -> int:
    """0 bila server dijalankan; ``NOT_ALLOWED`` bila exe/argumen bukan yang dipin."""
    if not argv:
        return NOT_ALLOWED
    exe = Path(argv[0])
    if not exe.is_absolute() or exe.name not in LAUNCHABLE or tuple(argv[1:]) != LAUNCHABLE[exe.name] or not exe.is_file():
        return NOT_ALLOWED
    flags = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0
    # Keluar dari Job Object pembungkus (kill-on-close) bila diizinkan; job yang melarang breakaway menolak flag itu, maka coba lagi tanpa flag.
    attempts = [flags | subprocess.CREATE_BREAKAWAY_FROM_JOB, flags] if sys.platform == "win32" else [flags]
    for index, creationflags in enumerate(attempts):
        try:
            subprocess.Popen(  # noqa: S603  # exe terverifikasi + argumen tabel tetap, tanpa shell; env diwarisi dari backend yang sudah disaring
                [str(exe), *argv[1:]],
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                close_fds=True,
                shell=False,
                creationflags=creationflags,
                cwd=str(exe.parent),
                env=os.environ.copy(),
            )
            return 0
        except OSError:
            if index == len(attempts) - 1:
                raise
    return 0


if __name__ == "__main__":
    sys.exit(launch(sys.argv[1:]))
