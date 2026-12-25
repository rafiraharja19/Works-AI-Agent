"""36.10a: daftar proses Windows langsung dari ``NtQuerySystemInformation`` (tanpa PowerShell, tanpa paket baru, tanpa hak administrator).

Hanya nama gambar, induk, waktu, dan memori yang dibaca; argumen proses tidak pernah dibaca. Letak kolom ``SYSTEM_PROCESS_INFORMATION``
tidak didokumentasikan Microsoft, jadi tiap pembacaan diperiksa terhadap proses ini sendiri: bila tidak cocok, :class:`LayoutError`,
bukan angka yang salah."""

from __future__ import annotations

import ctypes
import os
import struct
import sys
from typing import NamedTuple

import process_manager

HEADER_BYTES = 0x100  # x64; rincian thread menyusul di belakang kepala
_SYSTEM_PROCESS_INFORMATION = 5
_LENGTH_MISMATCH = 0xC0000004
_MAX_BUFFER = 64 * 1024 * 1024
_EPOCH_SECONDS = 11644473600  # 1601 -> 1970


class Proc(NamedTuple):
    pid: int
    ppid: int
    name: str
    created: float  # epoch detik
    cpu: float  # detik user + kernel sejak proses mulai
    private_ws: int  # sama dengan kolom Memory di Task Manager
    private_bytes: int  # memori yang dipesan (commit), untuk peringatan RM-6
    session_id: int


class LayoutError(Exception):
    """Daftar proses tidak bisa dibaca atau hasilnya tidak masuk akal."""


def parse(data: bytes, base: int) -> list[Proc]:
    """Urai buffer mentah. ``base`` = alamat buffer saat diisi kernel (pointer nama bersifat mutlak). Proses Idle (PID 0) dibuang."""
    out: list[Proc] = []
    offset = 0
    while True:
        if offset + HEADER_BYTES > len(data):
            raise LayoutError("entry runs past the buffer")
        next_offset = struct.unpack_from("<I", data, offset)[0]
        if next_offset and (next_offset < HEADER_BYTES or offset + next_offset >= len(data)):
            raise LayoutError("bad next entry offset")
        private_ws = struct.unpack_from("<q", data, offset + 0x08)[0]
        created, user, kernel = struct.unpack_from("<qqq", data, offset + 0x20)
        length, pointer = struct.unpack_from("<H6xQ", data, offset + 0x38)
        pid, ppid = struct.unpack_from("<QQ", data, offset + 0x50)
        session_id = struct.unpack_from("<I", data, offset + 0x64)[0]
        private_bytes = struct.unpack_from("<Q", data, offset + 0xC8)[0]
        name = ""
        if length:
            start = pointer - base
            if length % 2 or start < 0 or start + length > len(data):
                raise LayoutError("process name points outside the buffer")
            name = data[start : start + length].decode("utf-16-le", errors="replace")
        if pid >= 1 << 32 or ppid >= 1 << 32 or private_ws < 0 or user < 0 or kernel < 0:
            raise LayoutError("impossible process values")
        if pid:
            out.append(Proc(pid, ppid, name, created / 1e7 - _EPOCH_SECONDS, (user + kernel) / 1e7, private_ws, private_bytes, session_id))
        if not next_offset:
            return out
        offset += next_offset


def check(procs: list[Proc], *, pid: int, ppid: int, created: float, name: str, total_memory: int) -> None:
    """Bandingkan baris proses ini dengan nilai yang diketahui lewat jalur lain (API terdokumentasi)."""
    own = next((row for row in procs if row.pid == pid), None)
    if own is None:
        raise LayoutError("own process is missing")
    if own.ppid != ppid or abs(own.created - created) > 1.0 or own.name.lower() != name.lower():
        raise LayoutError("own process does not match")
    if not 0 < own.private_ws <= total_memory or own.private_bytes <= 0 or any(row.private_ws > total_memory for row in procs):
        raise LayoutError("impossible memory values")


def memory_status() -> tuple[int, int]:
    """(RAM total, RAM tersedia) dalam byte."""
    if sys.platform != "win32":
        raise LayoutError("only Windows is supported")

    class Status(ctypes.Structure):
        _fields_ = [("length", ctypes.c_uint32), ("load", ctypes.c_uint32), ("total", ctypes.c_uint64), ("available", ctypes.c_uint64),
                    ("rest", ctypes.c_uint64 * 5)]

    status = Status(length=ctypes.sizeof(Status))
    if not ctypes.WinDLL("kernel32").GlobalMemoryStatusEx(ctypes.byref(status)):
        raise LayoutError("memory status is unavailable")
    return status.total, status.available


def system_times() -> tuple[float, float]:
    """(waktu sibuk, waktu total) semua inti sejak boot, seperti sumber angka CPU Task Manager. Termasuk proses yang sudah mati."""
    if sys.platform != "win32":
        raise LayoutError("only Windows is supported")
    idle, kernel, user = ctypes.c_uint64(), ctypes.c_uint64(), ctypes.c_uint64()
    if not ctypes.WinDLL("kernel32").GetSystemTimes(ctypes.byref(idle), ctypes.byref(kernel), ctypes.byref(user)):
        raise LayoutError("system times are unavailable")
    total = kernel.value + user.value  # waktu kernel sudah mencakup idle
    return (total - idle.value) / 1e7, total / 1e7


def _image_name() -> str:
    """Nama exe proses ini menurut Windows (``sys.executable`` di venv menunjuk peluncur, bukan exe yang berjalan)."""
    buffer = ctypes.create_unicode_buffer(32768)
    kernel = ctypes.WinDLL("kernel32")
    kernel.GetModuleFileNameW.argtypes = [ctypes.c_void_p, ctypes.c_wchar_p, ctypes.c_uint32]
    kernel.GetModuleFileNameW(None, buffer, len(buffer))
    return os.path.basename(buffer.value)


def read() -> list[Proc]:
    """Satu potret seluruh proses, sudah diperiksa."""
    if sys.platform != "win32" or ctypes.sizeof(ctypes.c_void_p) != 8:
        raise LayoutError("only 64-bit Windows is supported")
    query = ctypes.WinDLL("ntdll").NtQuerySystemInformation
    query.restype = ctypes.c_uint32  # NTSTATUS
    query.argtypes = [ctypes.c_int, ctypes.c_void_p, ctypes.c_uint32, ctypes.POINTER(ctypes.c_uint32)]
    size = 1 << 20
    for _ in range(8):  # daftar bisa membesar di antara dua panggilan
        buffer = ctypes.create_string_buffer(size)
        needed = ctypes.c_uint32()
        status = query(_SYSTEM_PROCESS_INFORMATION, buffer, size, ctypes.byref(needed))
        if status == _LENGTH_MISMATCH:
            size = max(needed.value, size) + (1 << 16)
            if size > _MAX_BUFFER:
                break
            continue
        if status or not 0 < needed.value <= size:
            raise LayoutError(f"the system call failed (0x{status:08X})")
        base = ctypes.addressof(buffer)
        procs = parse(ctypes.string_at(base, needed.value), base)
        created = process_manager._started_at(os.getpid())
        if created is None:
            raise LayoutError("own start time is unavailable")
        check(procs, pid=os.getpid(), ppid=os.getppid(), created=created, name=_image_name(), total_memory=memory_status()[0])
        return procs
    raise LayoutError("the process list does not fit the buffer")
