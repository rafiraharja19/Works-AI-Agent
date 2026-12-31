"""Cek apakah sebuah proses masih hidup. Modul daun: tanpa impor modul proyek, supaya aman dipakai lapisan bawah."""

from __future__ import annotations

import os
import sys


def parent_alive(pid: int) -> bool:
    """True bila proses ``pid`` masih berjalan. Di Windows memakai handle sinkronisasi (``os.kill(pid, 0)`` di sana MEMBUNUH proses)."""
    if pid <= 0:
        return False
    if sys.platform == "win32":
        import ctypes

        kernel32 = ctypes.windll.kernel32  # type: ignore[attr-defined]
        kernel32.OpenProcess.restype = ctypes.c_void_p
        kernel32.WaitForSingleObject.argtypes = [ctypes.c_void_p, ctypes.c_uint32]
        kernel32.CloseHandle.argtypes = [ctypes.c_void_p]
        synchronize, wait_timeout = 0x00100000, 0x00000102
        handle = kernel32.OpenProcess(synchronize, False, pid)
        if not handle:
            return False
        try:
            return kernel32.WaitForSingleObject(handle, 0) == wait_timeout
        finally:
            kernel32.CloseHandle(handle)
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True
