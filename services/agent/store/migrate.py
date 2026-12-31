"""Runner migrasi bernomor.

``schema.sql`` adalah versi 1. Migrasi berikutnya berupa ``store/migrations/NNNN_nama.sql`` (NNNN > 1; celah nomor boleh);
tiap file yang belum tercatat di ``schema_migrations`` dijalankan sekali dalam satu transaksi (nomor kecil yang terlambat
bergabung tetap terpasang), dan ``PRAGMA user_version`` = nomor tertinggi yang terpasang. Skema yang lebih baru dari kode (user_version terlalu tinggi) ditolak.
"""

from __future__ import annotations

import json
import re
import sqlite3
from pathlib import Path

STORE_DIR = Path(__file__).resolve().parent
BASELINE = STORE_DIR / "schema.sql"
MIGRATIONS_DIR = STORE_DIR / "migrations"
_NAME = re.compile(r"^(\d{4})_[a-z0-9_]+\.sql$")


class SchemaTooNew(RuntimeError):
    """Database dibuat oleh versi Works yang lebih baru daripada kode ini; tidak boleh dibuka atau diubah."""

    def __init__(self, found: int, supported: int) -> None:
        super().__init__(f"skema DB versi {found} lebih baru dari kode (versi {supported})")
        self.found = found
        self.supported = supported


def migration_files(directory: Path = MIGRATIONS_DIR) -> list[tuple[int, Path]]:
    found: list[tuple[int, Path]] = []
    if directory.is_dir():
        for path in sorted(directory.iterdir()):
            match = _NAME.match(path.name)
            if match:
                found.append((int(match.group(1)), path))
            elif path.suffix.lower() == ".sql":
                raise RuntimeError(f"nama berkas migrasi tidak dikenali (harus NNNN_nama.sql huruf kecil): {path.name}")  # jangan dilewati diam-diam (21.6-6c, D2-37)
    versions = [version for version, _ in found]
    if len(set(versions)) != len(versions):
        raise RuntimeError("nomor migrasi store ganda")
    if any(version < 2 for version in versions):
        raise RuntimeError("nomor migrasi harus >= 0002 (0001 adalah schema.sql)")
    return sorted(found)


def latest_version(directory: Path = MIGRATIONS_DIR) -> int:
    files = migration_files(directory)
    return files[-1][0] if files else 1


def current_version(conn: sqlite3.Connection) -> int:
    return int(conn.execute("PRAGMA user_version").fetchone()[0])


def _apply(conn: sqlite3.Connection, version: int, name: str, script: str, user_version: int | None = None) -> None:
    # executescript() melakukan COMMIT implisit; BEGIN/COMMIT ada di dalam skrip agar tetap atomik.
    conn.executescript(
        "BEGIN IMMEDIATE;\n"
        f"{script}\n"
        "CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, "
        "applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')));\n"
        f"INSERT INTO schema_migrations (version, name) VALUES ({int(version)}, '{name.replace(chr(39), '')}');\n"
        f"PRAGMA user_version = {int(user_version if user_version is not None else version)};\n"
        "COMMIT;"
    )


def applied_versions(conn: sqlite3.Connection) -> set[int]:
    try:
        return {int(row[0]) for row in conn.execute("SELECT version FROM schema_migrations")}
    except sqlite3.Error:
        return set()  # DB lama tanpa tabel ini: belum ada yang tercatat (D2-39)


def has_pending(conn: sqlite3.Connection, directory: Path = MIGRATIONS_DIR) -> bool:
    """True bila DB yang SUDAH berisi (versi >= 1) masih punya migrasi yang belum terpasang. DB kosong baru bukan 'pending'."""
    version = current_version(conn)
    if version < 1 or version > latest_version(directory):  # kosong, atau lebih baru dari kode (ditolak migrate, bukan dicadangkan)
        return False
    try:
        applied = {int(row[0]) for row in conn.execute("SELECT version FROM schema_migrations")}
    except sqlite3.Error:
        applied = set()
    return any(number not in applied for number, _ in migration_files(directory))


def _resign_envelope(instruction, schedule_kind, schedule_spec, envelope, signature):
    """Migrasi 0092: mode masuk hash amplop. Persetujuan yang sedang berlaku ikut pindah dari manual ke auto; yang sudah mati tetap mati."""
    try:
        from job_envelope import GATED, content_hash

        job = {"instruction": instruction, "schedule_kind": schedule_kind, "schedule_spec": json.loads(schedule_spec), "mode": "manual"}
        body = json.loads(envelope)
        prefix = GATED if signature.startswith(GATED) else ""
        return prefix + content_hash({**job, "mode": "auto"}, body) if signature == prefix + content_hash(job, body) else None
    except Exception:  # noqa: BLE001 - amplop rusak atau kosong: tanpa persetujuan (lebih sempit), aplikasi tetap terbuka
        return None


def migrate(conn: sqlite3.Connection, directory: Path = MIGRATIONS_DIR) -> int:
    """Bawa skema ke versi terbaru; mengembalikan versi akhir."""
    files = migration_files(directory)
    target = files[-1][0] if files else 1
    version = current_version(conn)
    if version > target:
        raise SchemaTooNew(version, target)
    conn.create_function("job_envelope_resign", 5, _resign_envelope)
    try:
        if version < 1:
            _apply(conn, 1, "schema", BASELINE.read_text(encoding="utf-8-sig"))
            version = 1
        # Isi juga celah: cabang yang digabung belakangan dapat membawa nomor lebih kecil daripada yang sudah terpasang (mis. 0006
        # milik skill bergabung setelah 0007/0008 jadwal-subagent). Yang sudah tercatat di schema_migrations dilewati.
        applied = applied_versions(conn)
        for number, path in files:
            if number not in applied:
                version = max(version, number)
                try:
                    _apply(conn, number, path.stem, path.read_text(encoding="utf-8-sig"), user_version=version)  # utf-8-sig: BOM tidak menjadi galat sintaks (D2-40)
                except sqlite3.Error:
                    if conn.in_transaction:
                        conn.execute("ROLLBACK")
                    if number in applied_versions(conn):
                        continue  # proses lain menerapkannya di antara pembacaan dan transaksi ini (D2-38)
                    raise
    except sqlite3.Error:
        if conn.in_transaction:
            conn.execute("ROLLBACK")
        raise
    return version
