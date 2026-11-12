"""9.15: tambah satu percakapan dengan blok kode 14 baris (>= LINE_NUMBER_MIN_LINES) ke folder data SEMENTARA. Dipanggil oleh uji-appearance.mjs."""
import os, sys
from pathlib import Path
data = Path(sys.argv[1])
os.environ["WORKS_DATA_DIR"] = str(data)
os.environ.pop("WORKS_DB_PATH", None)
sys.path.insert(0, sys.argv[2])
from store import db

db.reset()
assert Path(db.db_path()).resolve().parent == data.resolve()
code = "```python\n" + "\n".join(f"value_{i} = compute_value({i}, name=\"item_{i}\")" for i in range(14)) + "\n```"
conv = db.insert("conversations", {"title": "P915 kode 14 baris"})
user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "kode panjang"})
asst = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": "Contoh:\n\n" + code + "\n\nSelesai.", "parent_id": user["id"]})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (asst["id"], conv["id"]))
print(conv["id"])
