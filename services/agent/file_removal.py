"""Menghapus tanpa mengikuti tautan (36.12c): hapus permanen dan pindah ke Recycle Bin, hanya di bawah folder ``anchor`` yang dikenal.

Celah antara pemeriksaan dan penghapusan di Windows: tiap objek dibuka dengan ``FILE_FLAG_OPEN_REPARSE_POINT`` (junction = tautannya
sendiri) tanpa ``FILE_SHARE_DELETE`` (tidak bisa diganti nama selagi dipegang), lalu letak sebenarnya handle itu
(``GetFinalPathNameByHandleW``) harus persis sama dengan ``anchor`` + nama-nama yang diharapkan. Baru sesudah itu objek DI HANDLE ITU
yang dihapus. Folder di atasnya yang ditukar dengan junction membuat letaknya berbeda, jadi ditolak.
"""

from __future__ import annotations

import contextlib
import ctypes
import os
import shutil
import stat
import sys
from pathlib import Path
from typing import Callable

WINDOWS = sys.platform == "win32"
NOT_INSIDE = "It is not inside a folder that Works knows."
MOVED = "It moved or is now a link, so Works left it."
NO_BIN = "The Recycle Bin is not available for this file, so Works left it."
# SILENT | NOCONFIRMATION | ALLOWUNDO | NOERRORUI | NO_CONNECTED_ELEMENTS | RECYCLEONDELETE | EARLYFAILURE
_RECYCLE_FLAGS = 0x4 | 0x10 | 0x40 | 0x400 | 0x2000 | 0x80000 | 0x100000


class Refused(Exception):
    """Tidak dihapus; pesannya aman ditampilkan."""


def _parts(path: Path | str, anchor: Path | str) -> tuple[str, ...]:
    """Nama-nama dari ``anchor`` ke ``path``; ``Refused`` bila ``path`` bukan isi ``anchor``."""
    target, base = os.path.abspath(path), os.path.abspath(anchor)
    try:
        inside = os.path.commonpath([os.path.normcase(target), os.path.normcase(base)]) == os.path.normcase(base)
    except ValueError:  # beda drive
        inside = False
    if not inside or os.path.normcase(target) == os.path.normcase(base):
        raise Refused(NOT_INSIDE)
    return Path(os.path.relpath(target, base)).parts


if WINDOWS:
    import winreg
    from ctypes import wintypes

    _kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    _kernel.CreateFileW.restype = wintypes.HANDLE
    _kernel.CreateFileW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE]
    _kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    _kernel.GetFinalPathNameByHandleW.argtypes = [wintypes.HANDLE, wintypes.LPWSTR, wintypes.DWORD, wintypes.DWORD]
    _kernel.GetFileInformationByHandle.argtypes = [wintypes.HANDLE, ctypes.c_void_p]
    _kernel.SetFileInformationByHandle.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD]

    _DELETE, _LIST, _READ_ATTRIBUTES = 0x00010000, 0x1, 0x80
    _SHARE_READ_WRITE = 0x1 | 0x2  # tanpa FILE_SHARE_DELETE
    _OPEN_REPARSE, _BACKUP = 0x00200000, 0x02000000
    _IS_DIRECTORY, _IS_REPARSE = 0x10, 0x400
    _INVALID = wintypes.HANDLE(-1).value

    class _Information(ctypes.Structure):
        _fields_ = [("attributes", wintypes.DWORD), ("times", wintypes.FILETIME * 3), ("volume", wintypes.DWORD), ("size_high", wintypes.DWORD),
                    ("size_low", wintypes.DWORD), ("links", wintypes.DWORD), ("index_high", wintypes.DWORD), ("index_low", wintypes.DWORD)]

    def _long(path: str) -> str:
        full = os.path.abspath(path)
        if full.startswith("\\\\?\\"):
            return full
        return "\\\\?\\UNC\\" + full[2:] if full.startswith("\\\\") else "\\\\?\\" + full

    def _open(path: str, access: int, share: int = _SHARE_READ_WRITE, flags: int = _OPEN_REPARSE | _BACKUP):
        handle = _kernel.CreateFileW(_long(path), access | _READ_ATTRIBUTES, share, None, 3, flags, None)  # 3 = OPEN_EXISTING
        if handle == _INVALID:
            raise ctypes.WinError(ctypes.get_last_error())
        return handle

    def _final(handle) -> str:
        buffer = ctypes.create_unicode_buffer(32768)
        if not _kernel.GetFinalPathNameByHandleW(handle, buffer, len(buffer), 0):
            raise ctypes.WinError(ctypes.get_last_error())
        return buffer.value

    def _information(handle) -> _Information:
        info = _Information()
        if not _kernel.GetFileInformationByHandle(handle, ctypes.byref(info)):
            raise ctypes.WinError(ctypes.get_last_error())
        return info

    def _expected(anchor: Path | str, parts: tuple[str, ...]) -> str:
        """Letak sebenarnya yang seharusnya. ``anchor`` sendiri boleh lewat junction (mis. TEMP yang dipindah pemilik)."""
        handle = _open(os.fspath(anchor), 0, share=7, flags=_BACKUP)
        try:
            return "\\".join([_final(handle).rstrip("\\"), *parts])
        finally:
            _kernel.CloseHandle(handle)

    def _same(left: str, right: str) -> bool:
        return os.path.normcase(left) == os.path.normcase(right)

    def _dispose(handle) -> bool:
        flags = wintypes.DWORD(0x1 | 0x2 | 0x10)  # DELETE | POSIX_SEMANTICS | IGNORE_READONLY_ATTRIBUTE
        if _kernel.SetFileInformationByHandle(handle, 21, ctypes.byref(flags), ctypes.sizeof(flags)):
            return True
        if ctypes.get_last_error() != 87:  # ERROR_INVALID_PARAMETER: sistem berkas tanpa FileDispositionInfoEx
            return False
        basic = wintypes.BOOLEAN(1)
        return bool(_kernel.SetFileInformationByHandle(handle, 4, ctypes.byref(basic), ctypes.sizeof(basic)))


def delete_tree(path: Path | str, anchor: Path | str, cancelled: Callable[[], bool] = lambda: False) -> tuple[int, int]:
    """Hapus permanen satu berkas/folder. Mengembalikan (byte terbebaskan, jumlah entri yang tertinggal karena dipakai)."""
    parts = _parts(path, anchor)
    if not WINDOWS:
        return _delete_posix(path, anchor, parts)
    freed, left = 0, 0

    def walk(current: str, expected: str, top: bool) -> None:
        nonlocal freed, left
        try:
            handle = _open(current, _DELETE)
        except FileNotFoundError:
            return
        except OSError:
            left += 1
            return
        try:
            if not _same(_final(handle), expected):
                if top:
                    raise Refused(MOVED)
                left += 1
                return
            info = _information(handle)
            link = bool(info.attributes & _IS_REPARSE)
            directory = bool(info.attributes & _IS_DIRECTORY)
            if top and link:
                raise Refused(MOVED)
            if directory and not link:
                try:
                    names = os.listdir(current)
                except OSError:
                    names = []
                for name in names:
                    if cancelled():
                        return
                    walk(os.path.join(current, name), f"{expected}\\{name}", False)
            if cancelled():
                return
            if not _dispose(handle):
                left += 1
            elif not directory:
                freed += (info.size_high << 32) | info.size_low
        finally:
            _kernel.CloseHandle(handle)

    try:
        expected = _expected(anchor, parts)
    except FileNotFoundError:
        raise Refused(MOVED) from None
    walk(os.path.abspath(path), expected, True)
    return freed, left


def _delete_posix(path: Path | str, anchor: Path | str, parts: tuple[str, ...]) -> tuple[int, int]:
    if os.path.islink(path) or os.path.realpath(path) != os.path.join(os.path.realpath(anchor), *parts):
        raise Refused(MOVED)
    info = os.lstat(path)
    if not stat.S_ISDIR(info.st_mode):
        os.unlink(path)
        return info.st_size, 0
    size = sum(os.lstat(os.path.join(current, name)).st_size for current, _, files in os.walk(path) for name in files)
    failed: list[str] = []
    shutil.rmtree(path, onexc=lambda _function, name, _error: failed.append(name))  # berbasis fd: tidak mengikuti symlink
    return (0 if failed else size), len(failed)


@contextlib.contextmanager
def pinned(folder: Path | str, anchor: Path | str):
    """Selama blok ini ``folder`` (dan induknya) tidak bisa diganti nama atau ditukar. ``Refused`` bila letaknya bukan yang diharapkan."""
    parts = () if os.path.normcase(os.path.abspath(folder)) == os.path.normcase(os.path.abspath(anchor)) else _parts(folder, anchor)
    if not WINDOWS:
        if os.path.realpath(folder) != os.path.join(os.path.realpath(anchor), *parts).rstrip(os.sep):
            raise Refused(MOVED)
        yield
        return
    try:
        expected, handle = _expected(anchor, parts), _open(os.fspath(folder), _LIST)
    except OSError:
        raise Refused(MOVED) from None
    try:
        if not _same(_final(handle).rstrip("\\"), expected.rstrip("\\")) or _information(handle).attributes & _IS_REPARSE:
            raise Refused(MOVED)
        yield
    finally:
        _kernel.CloseHandle(handle)


def recycle(path: Path | str, anchor: Path | str) -> None:
    """Pindahkan SATU berkas ke Recycle Bin. Tidak pernah menghapus permanen: bila tidak bisa masuk, ``Refused``."""
    _parts(path, anchor)
    if not WINDOWS:
        raise Refused(NO_BIN)
    try:
        info = os.lstat(path)
    except OSError:
        raise Refused(MOVED) from None
    if not stat.S_ISREG(info.st_mode) or getattr(info, "st_reparse_tag", 0):
        raise Refused(MOVED)
    limit = _bin_limit(os.path.abspath(path))
    if limit is None:
        raise Refused(NO_BIN)
    if info.st_size > limit:
        raise Refused("It is too big for the Recycle Bin, so Works left it.")
    with pinned(os.path.dirname(os.path.abspath(path)), anchor):
        _shell_recycle(os.path.abspath(path))


def _registry_value(root, key: str, name: str):
    try:
        with winreg.OpenKey(root, key) as handle:
            return winreg.QueryValueEx(handle, name)[0]
    except OSError:
        return None


def _bin_limit(path: str) -> int | None:
    """Ukuran terbesar yang masih masuk Recycle Bin drive ini, atau ``None`` bila Recycle Bin tidak tersedia atau dimatikan."""
    root = os.path.splitdrive(path)[0] + "\\"
    if _kernel.GetDriveTypeW(root) != 3:  # hanya drive tetap
        return None

    class Query(ctypes.Structure):
        _fields_ = [("cbSize", wintypes.DWORD), ("size", ctypes.c_int64), ("items", ctypes.c_int64)]

    query = Query(cbSize=ctypes.sizeof(Query))
    if ctypes.windll.shell32.SHQueryRecycleBinW(root, ctypes.byref(query)) != 0:
        return None
    policy = r"Software\Microsoft\Windows\CurrentVersion\Policies\Explorer"
    if any(_registry_value(hive, policy, "NoRecycleFiles") == 1 for hive in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE)):
        return None
    volume = ctypes.create_unicode_buffer(64)
    if not _kernel.GetVolumeNameForVolumeMountPointW(root, volume, len(volume)):
        return None
    guid = volume.value[volume.value.find("{"):].rstrip("\\")
    key = rf"Software\Microsoft\Windows\CurrentVersion\Explorer\BitBucket\Volume\{guid}"
    if _registry_value(winreg.HKEY_CURRENT_USER, key, "NukeOnDelete") == 1:
        return None
    megabytes = _registry_value(winreg.HKEY_CURRENT_USER, key, "MaxCapacity")
    # Belum ada pengaturan tersimpan: batas bawaan Windows lebih besar dari 1% drive, jadi 1% aman.
    return megabytes * 1024 * 1024 if isinstance(megabytes, int) else shutil.disk_usage(root).total // 100


def _shell_recycle(path: str) -> None:
    """``IFileOperation`` dengan sink: shell memberi tahu per berkas apakah akan didaur ulang; bila tidak, operasi dibatalkan SEBELUM menghapus."""
    import uuid

    ole, shell = ctypes.windll.ole32, ctypes.windll.shell32

    def guid(text: str):
        return (ctypes.c_byte * 16).from_buffer_copy(uuid.UUID(text).bytes_le)

    def method(pointer, index: int, *types):
        table = ctypes.cast(pointer, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p))).contents
        return lambda *args: ctypes.WINFUNCTYPE(ctypes.c_long, ctypes.c_void_p, *types)(table[index])(pointer, *args)

    P, D, H, W = ctypes.c_void_p, wintypes.DWORD, ctypes.c_long, wintypes.LPCWSTR
    recycled = []

    def query(this, _iid, out):
        ctypes.cast(out, ctypes.POINTER(P))[0] = this
        return 0

    def before_delete(_this, flags, _item):
        return 0 if flags & 0x80 else -2147467260  # tanpa TSF_DELETE_RECYCLE_IF_POSSIBLE = akan permanen: E_ABORT

    def after_delete(_this, _flags, _item, result, created):
        recycled.append(result >= 0 and bool(created))
        return 0

    def nothing(*_args):
        return 0

    def one(*_args):
        return 1

    # Urutan IFileOperationProgressSink (IUnknown lalu 16 metode).
    slots = [
        (query, H, P, P), (one, D), (one, D), (nothing, H), (nothing, H, H), (nothing, H, D, P, W), (nothing, H, D, P, W, H, P), (nothing, H, D, P, P, W),
        (nothing, H, D, P, P, W, H, P), (nothing, H, D, P, P, W), (nothing, H, D, P, P, W, H, P), (before_delete, H, D, P), (after_delete, H, D, P, H, P),
        (nothing, H, D, P, W), (nothing, H, D, P, W, W, D, H, P), (nothing, H, D, D), (nothing, H), (nothing, H), (nothing, H),
    ]
    callbacks = [ctypes.WINFUNCTYPE(result, P, *args)(function) for function, result, *args in slots]
    table = (P * len(callbacks))(*[ctypes.cast(callback, P) for callback in callbacks])
    sink = ctypes.pointer(ctypes.cast(table, P))

    started = ole.CoInitializeEx(None, 2)  # apartment threaded
    operation, item = P(), P()
    try:
        if ole.CoCreateInstance(guid("3ad05575-8857-4850-9277-11b85bdb8e09"), None, 23, guid("947aab5f-0a5c-4c13-b4d6-4bf7836fc9f8"), ctypes.byref(operation)) < 0:
            raise Refused(NO_BIN)
        if shell.SHCreateItemFromParsingName(W(path), None, guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), ctypes.byref(item)) < 0:
            raise Refused(NO_BIN)
        if method(operation, 5, D)(_RECYCLE_FLAGS) < 0:
            raise Refused(NO_BIN)
        if method(operation, 18, P, P)(item, ctypes.cast(sink, P)) < 0:
            raise Refused(NO_BIN)
        method(operation, 21)()
    finally:
        for pointer in (item, operation):
            if pointer:
                method(pointer, 2)()
        if started >= 0:
            ole.CoUninitialize()
    if recycled != [True] or os.path.lexists(path):
        raise Refused(NO_BIN if os.path.lexists(path) else "Windows removed it without the Recycle Bin.")
