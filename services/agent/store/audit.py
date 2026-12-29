"""Log audit append-only dan folder yang diizinkan (Fase 4)."""

from __future__ import annotations

import functools
import ipaddress
import json
import os
import re
import socket
from typing import Any, Optional

from store import db

MAX_SUMMARY_CHARS = 300
MAX_DETAIL_CHARS = 4000


def record(
    tool: str,
    tier: str,
    decision: str,
    *,
    summary: str = "",
    detail: Optional[dict[str, Any]] = None,
    channel: str = "desktop",
    task_id: Optional[str] = None,
    conversation_id: Optional[str] = None,
    actor: str = "agent",
) -> int:
    """Tambah satu baris audit. Ringkasan dan detail dipotong; pemanggil wajib tidak menaruh isi file atau rahasia."""
    text = _detail_json(detail)
    cursor = db.execute(
        "INSERT INTO audit_log (channel, task_id, conversation_id, actor, tool, tier, decision, summary, detail) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (channel, task_id, conversation_id, actor, tool, tier, decision, summary[:MAX_SUMMARY_CHARS], text),
    )
    return int(cursor.lastrowid)


def _detail_json(detail: Optional[dict[str, Any]]) -> Optional[str]:
    """JSON detail yang selalu valid: terlalu panjang diganti pratinjau terpotong, tak bisa diserialisasi diganti penanda (21.7-2, G-20)."""
    if not detail:
        return None
    try:
        text = json.dumps(detail, ensure_ascii=False, default=str)
    except (TypeError, ValueError):
        return json.dumps({"unserializable": True})
    if len(text) <= MAX_DETAIL_CHARS:
        return text
    return json.dumps({"truncated": True, "preview": text[: max(MAX_DETAIL_CHARS - 40, 0)]}, ensure_ascii=False)[:MAX_DETAIL_CHARS * 2]


def record_quietly(*args: Any, **kwargs: Any) -> Optional[int]:
    """``record`` untuk aksi yang SUDAH berhasil: audit yang gagal tidak boleh mengubah sukses nyata menjadi galat (21.7-2, G-17)."""
    try:
        return record(*args, **kwargs)
    except Exception:  # noqa: BLE001
        return None


def recent(limit: int = 100, tool: Optional[str] = None) -> list[dict[str, Any]]:
    if tool:
        return db.rows("SELECT * FROM audit_log WHERE tool = ? ORDER BY id DESC LIMIT ?", (tool, limit))
    return db.rows("SELECT * FROM audit_log ORDER BY id DESC LIMIT ?", (limit,))


# --- folder yang diizinkan -----------------------------------------------------------------------------------------


# Satu berkas punya banyak ejaan di Windows; disamakan di sini (bukan di tiap pemeriksa), tanpa mengakses jaringan.
_DEVICE_PREFIXES = ("\\\\?\\", "\\\\.\\", "\\??\\")
_UNRESOLVED = "\\\\?\\UNRESOLVED\\"  # jalur yang tidak bisa diselesaikan: berawalan perangkat, jadi selalu ditolak


@functools.lru_cache(maxsize=None)
def _own_names() -> frozenset:
    """Nama dan alamat komputer ini. shortcut: dibaca sekali per proses; alamat DHCP yang berganti baru dikenal sesudah restart."""
    names = {socket.gethostname()}
    if os.name == "nt":
        import ctypes

        for kind in (0, 1, 3):  # NetBIOS (= COMPUTERNAME), DnsHostname, DnsFullyQualified; ``socket.getfqdn`` bertanya ke DNS
            buffer, size = ctypes.create_unicode_buffer(512), ctypes.c_ulong(512)
            if ctypes.windll.kernel32.GetComputerNameExW(kind, buffer, ctypes.byref(size)):
                names.add(buffer.value)
    try:
        names |= {info[4][0].split("%")[0] for info in socket.getaddrinfo(socket.gethostname(), None)}
    except OSError:
        pass
    return frozenset(name.lower() for name in names if name)


def _this_computer(host: str) -> bool:
    """True bila ``host`` pada UNC menunjuk komputer ini. Alias DNS/hosts tidak dikenali (butuh kueri jaringan)."""
    host = host.split("@")[0].rstrip(".").lower()  # ``host@port`` = WebDAV
    if host == "wsl.localhost":
        return False
    if host == "localhost" or host.endswith(".localhost") or host in _own_names():
        return True
    if host.endswith(".ipv6-literal.net"):
        host = host.removesuffix(".ipv6-literal.net").replace("-", ":").replace("s", "%")
    try:
        address = ipaddress.ip_address(host.split("%")[0])
    except ValueError:
        try:
            address = ipaddress.ip_address(socket.inet_aton(host))  # ``127.1`` dan ejaan pendek lain
        except (OSError, ValueError):
            return False
    address = getattr(address, "ipv4_mapped", None) or address
    return address.is_loopback or address.is_unspecified or str(address) in _own_names()


def _plain(path: str) -> str:
    """Ejaan biasa (``C:\\...``) untuk ``\\\\?\\``, ``\\\\.\\``, ``\\??\\``, share administratif komputer ini, dan ``\\\\wsl$\\...\\mnt\\c``. Olah teks saja."""
    if os.name != "nt":
        return path
    text = path.replace("/", "\\")
    if text.startswith(_DEVICE_PREFIXES):
        rest = text[4:]
        if rest[:4].upper() == "UNC\\":
            text = "\\\\" + rest[4:]
        elif re.match(r"[A-Za-z]:\\", rest):
            return rest
        else:
            return text  # perangkat (PhysicalDrive, GLOBALROOT, Volume{...}): ditolak ``refused_spelling``
    if not text.startswith("\\\\") or text.startswith(_DEVICE_PREFIXES):
        return text
    host, _, tail = text[2:].partition("\\")
    share, _, rest = tail.partition("\\")
    if host.lower() in ("wsl$", "wsl.localhost"):
        mounted = re.match(r"mnt\\([a-z])(?:\\|$)", rest, re.IGNORECASE)
        return f"{mounted[1]}:\\{rest[mounted.end():]}" if mounted else text
    if not _this_computer(host):
        return text
    if re.fullmatch(r"[A-Za-z]\$", share):
        return f"{share[0]}:\\{rest}"
    if share.lower() == "admin$":
        return os.path.join(os.environ.get("SystemRoot") or "C:\\Windows", rest)
    return text


def refused_spelling(path: str) -> bool:
    """True bila hasil ``real_path`` masih berupa perangkat, jalur tak terselesaikan, atau share komputer ini yang lokasinya tidak diketahui."""
    if os.name != "nt":
        return path.startswith(_UNRESOLVED)
    if path.startswith(_DEVICE_PREFIXES):
        return True
    if not path.startswith("\\\\"):
        return False
    host = path[2:].split("\\")[0]
    return not host or _this_computer(host)  # host kosong (tiga garis miring) bukan jalur jaringan yang sah


# Komputer lain di jaringan tidak boleh dihubungi sebelum kartu disetujui: ``realpath``/``stat`` pada UNC membuka SMB atau WebDAV.
def is_network(canonical: str) -> bool:
    """True bila hasil ``real_path`` menunjuk komputer lain."""
    return os.name == "nt" and canonical.startswith("\\\\") and not refused_spelling(canonical)


def _drive_target(drive: str) -> str:
    """Tujuan huruf drive (``Z:``) menurut tabel perangkat lokal; tidak menghubungi server."""
    import ctypes

    buffer = ctypes.create_unicode_buffer(1024)
    return buffer.value if ctypes.windll.kernel32.QueryDosDeviceW(drive, buffer, 1024) else ""


def _unmapped(path: str) -> str:
    """Drive terpetakan ke jaringan menjadi UNC, drive ``subst`` menjadi tujuannya; drive lain tetap."""
    if not re.match(r"[A-Za-z]:(\\|$)", path):
        return path
    target = _drive_target(path[:2].upper())
    share = re.match(r"\\Device\\.+?\\;[A-Za-z]:[0-9a-fA-F]*(\\.+)", target)  # LanmanRedirector, WebDavRedirector, Mup
    if share:
        target = "\\" + share[1]
    elif not target.startswith("\\??\\"):
        return path
    return _plain(_plain(target).rstrip("\\") + path[2:])


def _network_path(path: str) -> Optional[str]:
    """Bila membuka ``path`` (absolut) akan sampai ke jaringan: ejaan UNC-nya; selain itu None. Hanya olah teks, tabel drive, dan tautan di disk lokal,
    diperiksa dari akar supaya tidak ada panggilan yang melewati tautan yang belum dibaca."""
    if os.name != "nt":
        return None
    for _ in range(40):
        path = _unmapped(path)
        if path.startswith("\\\\"):
            return path
        parts = path.split("\\")
        current = parts[0] + "\\"
        for index, part in enumerate(parts[1:], 1):
            current = os.path.join(current, part)
            if not part or not (os.path.islink(current) or os.path.isjunction(current)):
                continue
            target = _plain(os.readlink(current))
            if target.startswith("\\\\?\\Volume{"):  # volume lokal yang dipasang di folder
                continue
            path = os.path.normpath(os.path.join(os.path.dirname(current), target, *parts[index + 1:]))
            break
        else:
            return None
    raise OSError("too many links")


def real_path(path: str) -> str:
    """Path absolut dengan symlink diselesaikan dan ejaan disamakan, huruf asli dipertahankan. Tidak melempar ``OSError``."""
    text = _plain(os.path.expanduser(path))
    try:
        if os.name == "nt" and text.startswith(_DEVICE_PREFIXES):
            return text
        text = _plain(os.path.abspath(text))
        if refused_spelling(text):
            return text  # ``realpath`` di sini membuka perangkat atau SMB
        remote = _network_path(text)
        if remote is not None:
            return remote  # disamakan dengan olah teks saja
        return _plain(os.path.realpath(text))
    except (OSError, ValueError):
        return _UNRESOLVED + text


def normalize(path: str) -> str:
    """Path absolut kanonik (``real_path``, huruf kecil di Windows) untuk perbandingan."""
    return os.path.normcase(real_path(path))


@functools.lru_cache(maxsize=512)
def _remembered(path: str) -> str:
    result = normalize(path)
    if refused_spelling(result):
        raise LookupError(path)  # hasil gagal tidak disimpan
    return result


def fixed(path: str) -> str:
    """``normalize`` untuk jalur tetap (daftar terlindung dan terlarang), sekali per proses. Kuncinya jalur absolut mentah, jadi ``WORKS_DATA_DIR``
    atau folder rumah yang berubah = kunci baru. shortcut: junction yang dibuat PADA jalur tetap sesudah pemakaian pertama baru terlihat sesudah restart."""
    try:
        return _remembered(os.path.abspath(path))
    except LookupError:
        return normalize(path)


def stored(path: str) -> str:
    """Folder yang tersimpan dengan ejaan lama tetap dikenali sebagai ejaan biasanya."""
    plain = _plain(path)
    return path if plain == path else os.path.normcase(plain)


def add_folder(path: str, access: str = "read") -> dict[str, Any]:
    if access not in ("read", "readwrite"):
        raise ValueError("access must be 'read' or 'readwrite'")
    canonical = normalize(path)
    if refused_spelling(canonical):
        raise ValueError(f"unsupported path spelling, use a plain path like C:\\folder: {path}")
    if not os.path.isdir(canonical):
        raise ValueError(f"not a folder: {path}")
    if canonical == os.path.normcase(os.path.realpath(os.path.splitdrive(canonical)[0] + os.sep)):
        raise ValueError("a drive root cannot be allowed")
    _delete_folder(canonical, keep=canonical)  # baris ejaan lama tidak boleh menyimpan akses yang lebih luas
    db.execute(
        "INSERT INTO allowed_folders (id, path, access) VALUES (?, ?, ?) ON CONFLICT (path) DO UPDATE SET access = excluded.access",
        (db.new_id(), canonical, access),
    )
    return db.row("SELECT * FROM allowed_folders WHERE path = ?", (canonical,))


def _delete_folder(canonical: str, keep: str = "") -> bool:
    rows = [row["path"] for row in db.rows("SELECT path FROM allowed_folders")]
    return sum(db.execute("DELETE FROM allowed_folders WHERE path = ?", (path,)).rowcount for path in rows if path != keep and canonical in (path, stored(path))) > 0


def remove_folder(path: str) -> bool:
    return _delete_folder(normalize(path))


def list_folders() -> list[dict[str, Any]]:
    return [{**row, "path": stored(row["path"])} for row in db.rows("SELECT * FROM allowed_folders ORDER BY path")]
