"""Penanda aktivitas chat untuk pekerjaan latar yang hanya boleh jalan saat aplikasi idle (curator memori, Fase 15.4-c).

Aktivitas = sebuah tugas chat dimulai atau selesai (``run_manager``). Pembacaan sederhana dan murah; tidak memengaruhi respons.
"""

from __future__ import annotations

import time

_last = time.monotonic()


def touch() -> None:
    global _last
    _last = time.monotonic()


def idle_seconds() -> float:
    return time.monotonic() - _last
