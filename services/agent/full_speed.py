"""Kecepatan penuh selama ada pekerjaan (31e.1b, T6).

Windows menjalankan proses tanpa jendela di inti hemat daya (EcoQoS). Selama hitungan pekerjaan aktif > 0 backend memintanya
dimatikan untuk PROSESNYA SENDIRI; saat nol, keputusan dikembalikan ke Windows (bukan dipaksa hemat). Tanpa hak administrator.
Hanya pustaka standar: modul ini diimpor ``main.py`` sebelum impor lain.
"""

from __future__ import annotations

import ctypes
import logging
import sys
import threading
from contextlib import contextmanager
from typing import Iterator

logger = logging.getLogger(__name__)

_PROCESS_POWER_THROTTLING = 4  # PROCESS_INFORMATION_CLASS
_EXECUTION_SPEED = 0x1

_lock = threading.Lock()
_count = 0
_startup = False
_warned = False


def _set_state(full: bool) -> None:
    """ControlMask=1, StateMask=0 = kecepatan penuh; ControlMask=0 = Windows yang memutuskan."""
    if sys.platform != "win32":
        raise OSError("not Windows")
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.GetCurrentProcess.restype = ctypes.c_void_p
    kernel32.SetProcessInformation.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_void_p, ctypes.c_ulong]
    state = (ctypes.c_ulong * 3)(1, _EXECUTION_SPEED if full else 0, 0)  # Version, ControlMask, StateMask
    if not kernel32.SetProcessInformation(kernel32.GetCurrentProcess(), _PROCESS_POWER_THROTTLING, state, ctypes.sizeof(state)):
        raise ctypes.WinError(ctypes.get_last_error())


def _apply(full: bool) -> None:
    global _warned
    try:
        _set_state(full)
    except Exception as exc:  # noqa: BLE001 - Windows lama/bukan Windows: Works tetap jalan normal
        if not _warned:
            _warned = True
            logger.warning("full-speed request unavailable: %s", type(exc).__name__)


def acquire() -> None:
    global _count
    with _lock:
        _count += 1
        if _count == 1:
            _apply(True)


def release() -> None:
    global _count
    with _lock:
        if _count == 0:
            return
        _count -= 1
        if _count == 0:
            _apply(False)


@contextmanager
def active() -> Iterator[None]:
    acquire()
    try:
        yield
    finally:
        release()


def hold_startup() -> None:
    """Dipanggil sedini mungkin oleh ``python main.py``; dilepas lifespan setelah start selesai."""
    global _startup
    if not _startup:
        _startup = True
        acquire()


def release_startup() -> None:
    global _startup
    if _startup:
        _startup = False
        release()
