"""Koneksi SQLite tunggal (mode WAL), transaksi, dan helper baris untuk lapisan data lokal Works.

Satu proses = satu pengguna, jadi satu koneksi bersama yang dilindungi RLock sudah cukup. Koneksi yang sama dipakai
lintas thread (``asyncio.to_thread``); ini juga membuat ``:memory:`` dapat dipakai test. Lokasi DB:

* ``WORKS_DB_PATH``  : path file DB, atau ``:memory:`` (test).
* ``WORKS_DATA_DIR`` : folder data (default ``%APPDATA%\\Works``); DB default ``<data>/works.db``, file di ``<data>/files``.
"""

from __future__ import annotations

import errno
import hashlib
import json
import logging
import os
import sqlite3
import sys
import tempfile
import threading
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Iterator, Mapping, Optional, Sequence

from store.migrate import SchemaTooNew, applied_versions, current_version, has_pending, migrate

MEMORY = ":memory:"
logger = logging.getLogger(__name__)

# Kolom yang disimpan sebagai teks JSON / INTEGER boolean dan didekode otomatis saat dibaca.
JSON_COLUMNS = frozenset({
    "artifacts", "segments", "stages", "sources", "web_sources", "images", "attachments",
    "state", "questions", "response", "notes", "messages", "options", "checkpoint", "progress",
    "error", "budget", "tags", "preference_value", "tool_activity", "side_card", "model_switches", "context_log",
})
BOOL_COLUMNS = frozenset({"archived", "pinned", "unread", "cancel_requested", "is_completed"})

_lock = threading.RLock()
_conn: Optional[sqlite3.Connection] = None
_depth = 0


def under_test_runner() -> bool:
    """Proses ini dijalankan oleh pelari tes (``python -m unittest``, ``pytest``, ``run_offline_tests.py``, ``python test_x.py``, atau ``python -c``). Sempit sengaja: aplikasi sungguhan selalu dijalankan sebagai ``main.py``."""
    # ``python -m unittest`` mengubah argv[0] menjadi teks "python -m unittest", jadi cukup mencari nama pelari di argv[0].
    first = (sys.argv[0] or "").replace("\\", "/").lower()
    name = Path(first).name
    return "unittest" in first or "pytest" in first or name.startswith("test_") or name == "run_offline_tests.py" or first == "-c"


def data_dir() -> Path:
    configured = os.getenv("WORKS_DATA_DIR", "").strip()
    if configured:
        return Path(configured)
    if under_test_runner():
        # Pengaman (2026-10-30): tes yang mengimpor ``main`` atau memakai folder data pernah menerapkan migrasi baru ke database NYATA pengguna dan memblokir aplikasi terpasang.
        # Tanpa ``WORKS_DATA_DIR`` eksplisit, pelari tes diarahkan ke folder sementara (``run_offline_tests.py`` sudah melakukannya sendiri).
        temporary = tempfile.mkdtemp(prefix="works-test-data-")
        os.environ["WORKS_DATA_DIR"] = temporary
        print(f"[works] WORKS_DATA_DIR tidak diisi di pelari tes: memakai folder sementara {temporary}, bukan data nyata.", file=sys.stderr)
        return Path(temporary)
    appdata = os.getenv("APPDATA", "").strip()
    return (Path(appdata) if appdata else Path.home() / ".works") / "Works"


def files_dir() -> Path:
    configured = os.getenv("WORKS_FILES_DIR", "").strip()
    return Path(configured) if configured else data_dir() / "files"


def db_path() -> str:
    configured = os.getenv("WORKS_DB_PATH", "").strip()
    return configured or str(data_dir() / "works.db")


# --- nilai ---------------------------------------------------------------------------------------------------------


def new_id() -> str:
    return str(uuid.uuid4())


def now_iso(offset_seconds: float = 0) -> str:
    """Timestamp UTC berformat tetap (6 digit mikrodetik) supaya perbandingan teks = perbandingan waktu."""
    moment = datetime.now(timezone.utc) + timedelta(seconds=offset_seconds)
    return moment.strftime("%Y-%m-%dT%H:%M:%S.%f+00:00")


def dumps(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def encode(value: Any) -> Any:
    """Python -> parameter SQLite: dict/list menjadi JSON, bool menjadi 0/1."""
    if isinstance(value, bool):
        return int(value)
    if isinstance(value, (dict, list, tuple)):
        return dumps(value)
    return value


REASONING_MARKER = '{"works_reasoning":1,'


def pack_reasoning(text: Optional[str], duration_ms: Optional[int] = None, text_offset: Optional[int] = None) -> Optional[str]:
    """R4a: kolom ``messages.reasoning`` (TEXT, tanpa migrasi) memuat teks polos; bila ada durasi/posisi, dibungkus JSON bertanda ``works_reasoning``."""
    if not text:
        return None
    if duration_ms is None and text_offset is None:
        return text
    meta: dict[str, Any] = {"works_reasoning": 1, "text": text}
    if duration_ms is not None:
        meta["duration_ms"] = max(0, int(duration_ms))
    if text_offset is not None:
        meta["text_offset"] = max(0, int(text_offset))
    return json.dumps(meta, ensure_ascii=False, separators=(",", ":"))


def unpack_reasoning(value: Any) -> tuple[Any, Optional[int], Optional[int]]:
    """Kebalikan ``pack_reasoning``: ``(teks, durasi_ms, offset)``. Teks polos lama dikembalikan apa adanya."""
    if isinstance(value, str) and value.startswith(REASONING_MARKER):
        try:
            meta = json.loads(value)
            if isinstance(meta, dict) and isinstance(meta.get("text"), str):
                duration, offset = meta.get("duration_ms"), meta.get("text_offset")
                return meta["text"], duration if isinstance(duration, int) else None, offset if isinstance(offset, int) else None
        except ValueError:
            pass
    return value, None, None


def decode_row(row: Optional[sqlite3.Row]) -> Optional[dict[str, Any]]:
    if row is None:
        return None
    out: dict[str, Any] = {}
    for key in row.keys():
        value = row[key]
        if key == "reasoning" and value is not None:
            value, reasoning_duration, reasoning_offset = unpack_reasoning(value)
            if reasoning_duration is not None:
                out["reasoning_duration_ms"] = reasoning_duration
            if reasoning_offset is not None:
                out["reasoning_text_offset"] = reasoning_offset
        if value is not None:
            if key in JSON_COLUMNS and isinstance(value, str):
                try:
                    value = json.loads(value)
                except ValueError:
                    pass
            elif key in BOOL_COLUMNS:
                value = bool(value)
        out[key] = value
    return out


# --- koneksi -------------------------------------------------------------------------------------------------------


VEC_LOADED: set[int] = set()  # id() koneksi yang berhasil memuat sqlite-vec


def _load_vec(conn: sqlite3.Connection) -> bool:
    """Muat ekstensi sqlite-vec bila terpasang (opsional: memori jatuh ke FTS tanpa ini)."""
    try:
        import sqlite_vec

        conn.enable_load_extension(True)
        try:
            sqlite_vec.load(conn)
        finally:
            conn.enable_load_extension(False)
        VEC_LOADED.add(id(conn))
        return True
    except Exception:  # noqa: BLE001 - paket tidak ada, ekstensi tidak didukung build SQLite, dst.
        return False


def vec_available() -> bool:
    return id(connection()) in VEC_LOADED


def _open(path: str) -> sqlite3.Connection:
    if path != MEMORY:
        Path(path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, check_same_thread=False, isolation_level=None)  # autocommit; transaksi eksplisit
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("PRAGMA busy_timeout = 5000")
        if path != MEMORY:
            conn.execute("PRAGMA journal_mode = WAL")  # berkas rusak gagal di sini ("malformed"): pegangan harus ditutup agar berkas bisa dipindah
            conn.execute("PRAGMA synchronous = NORMAL")
    except BaseException:
        conn.close()
        raise
    _load_vec(conn)
    before: Optional[set[int]] = None  # terisi hanya bila sedang memperbarui data yang sudah ada
    size = 0
    try:
        if path != MEMORY and has_pending(conn):
            before = applied_versions(conn)
            size = sum(f.stat().st_size for f in (Path(path), Path(f"{path}-wal")) if f.is_file())
            pre_migration_backup(conn, Path(path))
        migrate(conn)
    except BaseException as exc:
        if before is not None and isinstance(exc, Exception):
            exc.update_blocked = _update_failure(exc, size, applied_versions(conn) != before)  # type: ignore[attr-defined]
        conn.close()
        raise
    return conn


def _update_failure(exc: Exception, size: int, partly: bool) -> dict[str, str]:
    """Kode dan teks layar pembuka untuk pembaruan data yang gagal; tanpa isi galat mentah."""
    data = "Your data is safe, but the update is only partly done." if partly else "Your data is unchanged."
    if "disk is full" in str(exc).lower() or getattr(exc, "errno", None) == errno.ENOSPC:
        # Puncak pemakaian saat membuat cadangan: salinan + VACUUM salinan (berkas sementara + journal) = 3x ukuran data.
        megabytes = max(1, -(-3 * size // (1024 * 1024)))
        return {"code": "db_disk_full", "message": f"Not enough disk space to update your data. Make sure at least {megabytes} MB is free, then quit Works and open it again. {data}"}
    return {"code": "db_update_failed", "message": f"Works could not update your data. Quit Works and open it again to retry. {data}"}


def _digest(conn: sqlite3.Connection) -> str:
    """Sidik isi logis: skema dan semua baris. ``secrets`` dibuang dari cadangan jadi tidak ikut; isi tabel virtual ada di tabel bayangannya."""
    digest = hashlib.sha256(str(current_version(conn)).encode())
    for kind, name, sql in [tuple(found) for found in conn.execute("SELECT type, name, sql FROM sqlite_master ORDER BY type, name")]:
        digest.update(repr((kind, name, sql)).encode())
        if kind == "table" and name != "secrets" and not (sql or "").upper().startswith("CREATE VIRTUAL"):
            for found in conn.execute(f'SELECT * FROM "{name}" NOT INDEXED'):
                digest.update(repr(tuple(found)).encode("utf-8", "surrogatepass"))
    return digest.hexdigest()


def _reusable_backup(conn: sqlite3.Connection, folder: Path) -> Optional[Path]:
    """Cadangan pra-migrasi yang pasti utuh, tanpa rahasia, dan isinya sama dengan data sekarang. Ragu sedikit pun = None."""
    wanted: Optional[str] = None
    for candidate in sorted(folder.glob(f"works-*-pre-migrate-v{current_version(conn)}.db"), reverse=True):
        if any(Path(f"{candidate}{suffix}").exists() for suffix in ("-journal", "-wal")):
            continue  # penulisan terputus
        try:
            copy = sqlite3.connect(readonly_uri(candidate), uri=True)
            try:
                _load_vec(copy)
                if copy.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                    continue
                if copy.execute("SELECT 1 FROM sqlite_master WHERE name = 'secrets'").fetchone() and copy.execute("SELECT 1 FROM secrets LIMIT 1").fetchone():
                    continue  # mati sebelum rahasia dibuang
                wanted = wanted or _digest(conn)
                if _digest(copy) == wanted:
                    return candidate
            finally:
                VEC_LOADED.discard(id(copy))
                copy.close()
        except Exception as exc:  # noqa: BLE001 - tidak bisa dipastikan: buat cadangan baru
            logger.warning("cadangan %s tidak dipakai ulang: %s", candidate.name, type(exc).__name__)
    return None


def pre_migration_backup(conn: sqlite3.Connection, path: Path) -> Path:
    """Salinan pengaman DB sebelum migrasi (``<data>/backups/works-<stamp>-pre-migrate-v<N>.db``, tanpa rahasia).

    Cadangan yang sudah ada untuk versi dan isi yang sama dipakai ulang: peluncuran yang gagal berulang tidak menumpuk salinan.
    Gagal membuat salinan = migrasi dibatalkan (lebih baik tidak mulai daripada mengubah data tanpa jalan kembali).
    """
    folder = path.parent / "backups"
    folder.mkdir(parents=True, exist_ok=True)
    existing = _reusable_backup(conn, folder)
    if existing:
        return existing
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    target = folder / f"works-{stamp}-pre-migrate-v{current_version(conn)}.db"
    counter = 1
    while target.exists():
        counter += 1
        target = folder / f"works-{stamp}-{counter}-pre-migrate-v{current_version(conn)}.db"
    try:
        conn.execute("VACUUM INTO ?", (str(target),))
        from store.maintenance import _strip_secrets  # impor lambat: maintenance mengimpor modul ini

        _strip_secrets(target)
    except BaseException:
        target.unlink(missing_ok=True)  # VACUUM INTO pada DB rusak meninggalkan berkas 0 byte (insiden 2026-11-17): bukan backup, jangan ditinggal
        raise
    return target


def connection() -> sqlite3.Connection:
    global _conn
    with _lock:
        if _conn is None:
            _conn = _open(db_path())
        return _conn


_reset_hooks: list[Callable[[], None]] = []


def on_reset(hook: Callable[[], None]) -> None:
    """Daftarkan pembuang cache modul: isinya basi begitu basis data diganti (31c.10, A6)."""
    _reset_hooks.append(hook)


def reset(path: Optional[str] = None) -> sqlite3.Connection:
    """Tutup koneksi lama dan buka yang baru (``None`` = path dari env). Test memakai ``reset(':memory:')``."""
    global _conn, _depth
    with _lock:
        if _conn is not None:
            VEC_LOADED.discard(id(_conn))
            _conn.close()
        _conn, _depth = None, 0
        _conn = _open(path if path is not None else db_path())
        for hook in _reset_hooks:
            hook()
        return _conn


def close() -> None:
    global _conn, _depth
    with _lock:
        if _conn is not None:
            VEC_LOADED.discard(id(_conn))
            _conn.close()
        _conn, _depth = None, 0


@contextmanager
def transaction() -> Iterator[sqlite3.Connection]:
    """Transaksi ``BEGIN IMMEDIATE`` (menulis serial). Bersarang bergabung ke transaksi terluar."""
    global _depth
    with _lock:
        conn = connection()
        if _depth:
            _depth += 1
            try:
                yield conn
            finally:
                _depth -= 1
            return
        conn.execute("BEGIN IMMEDIATE")
        _depth = 1
        try:
            yield conn
        except BaseException:
            _rollback_quietly(conn)
            raise
        else:
            try:
                conn.execute("COMMIT")
            except BaseException:
                _rollback_quietly(conn)  # AB-11-06: COMMIT gagal tidak boleh meninggalkan transaksi terbuka (koneksi terjebak)
                raise
        finally:
            _depth = 0


def _rollback_quietly(conn: sqlite3.Connection) -> None:
    """ROLLBACK yang tidak menutupi galat aslinya; transaksi yang sudah berakhir sendiri bukan masalah."""
    try:
        if conn.in_transaction:
            conn.execute("ROLLBACK")
    except sqlite3.Error:
        pass


# --- query ---------------------------------------------------------------------------------------------------------


def execute(sql: str, params: Sequence[Any] | Mapping[str, Any] = ()) -> sqlite3.Cursor:
    with _lock:
        return connection().execute(sql, _encode_params(params))


def _encode_params(params: Sequence[Any] | Mapping[str, Any]) -> Any:
    if isinstance(params, Mapping):
        return {key: encode(value) for key, value in params.items()}
    return tuple(encode(value) for value in params)


def rows(sql: str, params: Sequence[Any] | Mapping[str, Any] = ()) -> list[dict[str, Any]]:
    with _lock:
        cursor = connection().execute(sql, _encode_params(params))
        return [decode_row(row) for row in cursor.fetchall()]  # type: ignore[misc]


def row(sql: str, params: Sequence[Any] | Mapping[str, Any] = ()) -> Optional[dict[str, Any]]:
    with _lock:
        # fetchall (bukan fetchone): menghabiskan cursor agar INSERT/UPDATE ... RETURNING langsung selesai (autocommit).
        found = connection().execute(sql, _encode_params(params)).fetchall()
        return decode_row(found[0]) if found else None


def scalar(sql: str, params: Sequence[Any] | Mapping[str, Any] = ()) -> Any:
    with _lock:
        found = connection().execute(sql, _encode_params(params)).fetchall()
        return found[0][0] if found else None


NO_ID_TABLES = frozenset({"message_explain_notes", "action_decisions", "pending_tool_call_receipts"})


def readonly_uri(path: Any) -> str:
    """URI SQLite ``mode=ro`` untuk ``path``; karakter khusus (``#``, ``?``, ``%``, spasi) di-escape (21.7-2, G-11)."""
    return Path(path).resolve().as_uri() + "?mode=ro"


def insert(table: str, values: Mapping[str, Any]) -> dict[str, Any]:
    """INSERT satu baris (``id`` uuid dibuat bila tabel memakainya) dan kembalikan baris yang tersimpan."""
    payload = dict(values)
    if table not in NO_ID_TABLES:
        payload.setdefault("id", new_id())
    payload.setdefault("created_at", now_iso())  # presisi mikrodetik; default DDL hanya milidetik
    columns = list(payload)
    sql = f"INSERT INTO {table} ({', '.join(columns)}) VALUES ({', '.join('?' for _ in columns)}) RETURNING *"
    with transaction() as conn:
        return decode_row(conn.execute(sql, tuple(encode(payload[column]) for column in columns)).fetchone())  # type: ignore[return-value]
