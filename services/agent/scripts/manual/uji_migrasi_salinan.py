"""Uji migrasi pada SALINAN data nyata (audit 14b.B3, 2026-11-04).

Pakai:  .venv/Scripts/python.exe -I scripts/manual/uji_migrasi_salinan.py <berkas works.db salinan> [--keep]

Salinan disalin lagi ke folder sementara, lalu dimigrasi memakai kode di cabang ini. Berkas sumber tidak pernah dibuka untuk menulis.
JANGAN diarahkan ke `%APPDATA%\\Works` (ditolak): migrasi baru yang belum dirilis akan membuat aplikasi terpasang menolak membuka data.
Mencetak hitungan baris sebelum dan sesudah, hasil `quick_check` dan `foreign_key_check`, dan keadaan kolom/tabel baru. Tidak mencetak isi data.
"""

import os
import shutil
import sqlite3
import sys
import tempfile
from pathlib import Path

AGENT_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(AGENT_DIR))


def counts(path: str, tables: tuple[str, ...]) -> dict[str, object]:
    connection = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    try:
        result: dict[str, object] = {"user_version": connection.execute("PRAGMA user_version").fetchone()[0]}
        for table in tables:
            try:
                result[table] = connection.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
            except sqlite3.DatabaseError:
                result[table] = None
        return result
    finally:
        connection.close()


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    source = Path(sys.argv[1]).resolve()
    appdata = os.environ.get("APPDATA", "")
    if appdata and str(source).lower().startswith(str(Path(appdata, "Works")).lower()) and "backups" not in source.parts:
        print("menolak: jangan memakai berkas hidup di %APPDATA%\\Works; salin dulu ke tempat lain")
        return 2
    work = Path(tempfile.mkdtemp(prefix="migrasi-salinan-"))
    shutil.copyfile(source, work / "works.db")
    os.environ["WORKS_DATA_DIR"] = str(work)

    tables = ("conversations", "messages", "side_chats", "subagent_profiles", "agent_tasks", "app_settings")
    before = counts(str(work / "works.db"), tables)
    print("sebelum:", before)

    from store import db  # noqa: PLC0415 - setelah WORKS_DATA_DIR diset

    assert Path(db.db_path()).resolve().parent == work.resolve(), "DB harus berada di folder sementara"
    connection = db.connection()
    after = counts(str(work / "works.db"), tables)
    print("sesudah:", after)
    ok = True
    for table in ("conversations", "messages", "agent_tasks", "app_settings", "subagent_profiles"):
        if before.get(table) != after.get(table):
            print(f"  BEDA hitungan {table}: {before.get(table)} -> {after.get(table)}")
            ok = False
    print("quick_check:", [tuple(row) for row in connection.execute("PRAGMA quick_check")])
    violations = connection.execute("PRAGMA foreign_key_check").fetchall()
    print("foreign_key_check pelanggaran:", len(violations))
    ok = ok and not violations
    columns = {row[1] for row in connection.execute("PRAGMA table_info(messages)")}
    needed = {"input_tokens", "output_tokens", "cost_usd", "fallback_from", "duration_ms", "final_status", "error_code"}
    print("kolom messages baru ada:", needed <= columns)
    profile_columns = {row[1] for row in connection.execute("PRAGMA table_info(subagent_profiles)")}
    print("kolom icon/tint ada:", {"icon", "tint"} <= profile_columns)
    print("tabel conversation_chapters ada:", bool(connection.execute("SELECT 1 FROM sqlite_master WHERE name = 'conversation_chapters'").fetchone()))
    side_columns = {row[1] for row in connection.execute("PRAGMA table_info(side_chats)")}
    print("kolom side_chats title/position ada:", {"title", "position"} <= side_columns)
    identity = connection.execute("SELECT icon, tint, COUNT(*) FROM subagent_profiles GROUP BY icon, tint ORDER BY 3 DESC").fetchall()
    print("profil per (icon, tint):", [tuple(row) for row in identity])
    ok = ok and needed <= columns and {"icon", "tint"} <= profile_columns
    db.close()
    if "--keep" not in sys.argv:
        shutil.rmtree(work, ignore_errors=True)
    print("HASIL:", "LULUS" if ok else "GAGAL")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
