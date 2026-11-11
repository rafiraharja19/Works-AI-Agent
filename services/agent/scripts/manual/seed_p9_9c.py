"""Seed sapuan 9.9c: percakapan dengan kode sebaris (Tingkat 2) dan satu blok kode.

Hanya untuk folder data SEMENTARA yang sudah diisi ``seed_ui_audit.py``; mencetak JSON judul/nama di baris terakhir.

    .venv/Scripts/python.exe -I scripts/manual/seed_p9_9c.py --data-dir <folder sementara>
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from seed_ui_audit import refuse_real_data_dir  # noqa: E402

TITLE = "P99c · Kode sebaris"
ANSWER = "Jalankan `npm ci --no-audit` lalu `npm run build`, dan periksa berkas `apps/ui/dist` sebelum merge.\n\n```bash\nnpm test -- --run\n```"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--data-dir", required=True)
    data_dir = Path(parser.parse_args().data_dir)
    refuse_real_data_dir(data_dir)
    os.environ["WORKS_DATA_DIR"] = str(data_dir.resolve())
    os.environ.pop("WORKS_DB_PATH", None)
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from store import db

    db.reset()
    conv = db.insert("conversations", {"title": TITLE})
    user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Bagaimana cara membangun?"})
    asst = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": ANSWER, "parent_id": user["id"]})
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (asst["id"], conv["id"]))
    print(json.dumps({"title": TITLE}))


if __name__ == "__main__":
    main()
