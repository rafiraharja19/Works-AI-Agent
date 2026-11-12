"""9.16: satu percakapan dengan blok kode 1, 6, dan 14 baris di folder data SEMENTARA. Dipanggil oleh uji.mjs."""
import os, sys
from pathlib import Path
data = Path(sys.argv[1])
os.environ["WORKS_DATA_DIR"] = str(data)
os.environ.pop("WORKS_DB_PATH", None)
sys.path.insert(0, sys.argv[2])
from store import db

db.reset()
assert Path(db.db_path()).resolve().parent == data.resolve()
def blok(n):
    return "```python\n" + "\n".join(f"value_{i} = compute_value({i}, name=\"item_{i}\")" for i in range(n)) + "\n```"
body = "Satu baris:\n\n" + blok(1) + "\n\nEnam baris:\n\n" + blok(6) + "\n\nEmpat belas baris:\n\n" + blok(14) + "\n\nSelesai."
conv = db.insert("conversations", {"title": "P916 blok 1 6 14"})
user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "tiga blok"})
asst = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": body, "parent_id": user["id"]})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (asst["id"], conv["id"]))
print(conv["id"])
