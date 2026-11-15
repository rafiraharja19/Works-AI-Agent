"""Seed L5.2b: percakapan dengan subagen, tugas latar, dan goal yang bertaut ke pesan pengguna (kolom message_id, migrasi 0074).

Hanya untuk folder data SEMENTARA yang sudah diisi ``seed_ui_audit.py``; mencetak JSON judul di baris terakhir.

    .venv/Scripts/python.exe -I scripts/manual/seed_l5_2b.py --data-dir <folder sementara>
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from seed_ui_audit import refuse_real_data_dir  # noqa: E402

TITLE = "L52b · Pulihkan delegasi"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--data-dir", required=True)
    data_dir = Path(parser.parse_args().data_dir)
    refuse_real_data_dir(data_dir)
    os.environ["WORKS_DATA_DIR"] = str(data_dir.resolve())
    os.environ.pop("WORKS_DB_PATH", None)
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    import goal as goals
    from store import db

    db.reset()
    conv = db.insert("conversations", {"title": TITLE})
    u1 = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Teliti dua hal lalu catat hasilnya"})
    a1 = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": "Saya delegasikan ke subagen dan tugas latar.", "parent_id": u1["id"]})
    u2 = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Lanjutkan sampai selesai", "parent_id": a1["id"]})
    a2 = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": "Berikut kelanjutannya.", "parent_id": u2["id"]})
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (a2["id"], conv["id"]))
    db.execute("INSERT INTO subagent_runs (id, conversation_id, profile_id, profile_name, instruction, tools, status, tokens, message_id) VALUES (?, ?, 'peneliti', 'Peneliti', 'Cari rujukan parser tanggal', '[]', 'completed', 1200, ?)", (db.new_id(), conv["id"], u1["id"]))
    db.execute("INSERT INTO subagent_runs (id, conversation_id, profile_id, profile_name, instruction, tools, status) VALUES (?, ?, 'lama', 'Run lama', 'tanpa pesan', '[]', 'completed')", (db.new_id(), conv["id"]))
    db.execute("INSERT INTO background_runs (id, kind, title, instruction, source_conversation_id, status, created_at, message_id) VALUES (?, 'bg', 'Catat hasil ke berkas', 'catat', ?, 'completed', ?, ?)", (db.new_id(), conv["id"], db.now_iso(), u1["id"]))
    goals.set_goal(conv["id"], "Selesaikan penelitian parser")
    goals.anchor_turn(conv["id"], u2["id"])
    db.execute("UPDATE conversation_goals SET steps = 3, phase = 'waiting', reason = 'masih ada yang kurang' WHERE conversation_id = ?", (conv["id"],))
    print(json.dumps({"title": TITLE}))


if __name__ == "__main__":
    main()
