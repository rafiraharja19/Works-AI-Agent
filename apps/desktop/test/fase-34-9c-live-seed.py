"""Seed uji LIVE Fase 34.9c: salin HANYA baris rahasia Gemini (ciphertext) dan konfigurasi provider `gemini` dari DB pemilik ke folder data SEMENTARA.

    python -I fase-34-9c-live-seed.py <folder data sementara> <works.db pemilik>

DB pemilik dibuka read-only (`mode=ro`); tidak ada tulisan ke sana. Kunci master tetap di Credential Manager (hanya dibaca oleh backend uji).
Nilai kunci tidak pernah didekripsi, dicetak, atau ditulis di sini. Hanya jumlah kunci yang dicetak.
"""
import json
import os
import sqlite3
import sys
from pathlib import Path

repo = Path(__file__).resolve().parents[3]
data_dir = Path(sys.argv[1]).resolve()
owner_db = sys.argv[2]
sys.path.insert(0, str(repo / "services" / "agent" / "scripts" / "manual"))
import seed_ui_audit as seed  # noqa: E402

seed.refuse_real_data_dir(data_dir)
data_dir.mkdir(parents=True, exist_ok=True)
os.environ["WORKS_DATA_DIR"] = str(data_dir)
os.environ.pop("WORKS_DB_PATH", None)
sys.path.insert(0, str(repo / "services" / "agent"))
from store import db  # noqa: E402

db.reset()
assert Path(db.db_path()).resolve().parent == data_dir

src = sqlite3.connect(f"file:{owner_db}?mode=ro", uri=True)
provider = src.execute("SELECT api_key_ref, extra_key_refs, key_strategy FROM providers WHERE id = 'gemini'").fetchone()
refs = [r for r in [provider[0], *json.loads(provider[1] or "[]")] if r]
names = [r.split(":", 1)[1] for r in refs if r.startswith("secret:")]
rows = [src.execute("SELECT name, ciphertext, last4 FROM secrets WHERE name = ?", (n,)).fetchone() for n in names]
src.close()
rows = [r for r in rows if r]
conn = db.connection()
now = db.now_iso()
for row in rows:
    conn.execute("INSERT OR REPLACE INTO secrets (name, ciphertext, last4, created_at, updated_at) VALUES (?, ?, ?, ?, ?)", (*row, now, now))
conn.execute("UPDATE providers SET api_key_ref = ?, extra_key_refs = ?, key_strategy = ? WHERE id = 'gemini'", (provider[0], provider[1], provider[2]))
conn.commit()
db.close()
print(f"refs={len(refs)} secrets_disalin={len(rows)}")
