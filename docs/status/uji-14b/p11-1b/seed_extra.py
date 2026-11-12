"""Seed sekali pakai 11.1b (data SEMENTARA): kartu izin ber-`kind` dengan id opsi nyata, diff, kanal Email, bintang, izin job. Tidak mengubah seed repo."""
import argparse, json, os, sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[4] / "services/agent/scripts/manual"))
from seed_ui_audit import _pending_state, refuse_real_data_dir  # noqa: E402

ap = argparse.ArgumentParser(); ap.add_argument("--data-dir", required=True)
d = Path(ap.parse_args().data_dir); refuse_real_data_dir(d)
os.environ["WORKS_DATA_DIR"] = str(d.resolve()); os.environ.pop("WORKS_DB_PATH", None)
sys.path.insert(0, str(Path(__file__).resolve().parents[4] / "services/agent"))
from pending_tool_calls import save_pending_tool_call  # noqa: E402
from store import db, jobs as job_store  # noqa: E402

OPTS = [{"id": "approve", "label": "Allow once", "tone": "primary"}, {"id": "approve_session", "label": "Allow for this chat"}, {"id": "deny", "label": "Deny", "tone": "danger"}]
exp = (datetime.now(timezone.utc) + timedelta(minutes=9, seconds=42)).isoformat()
DIFF = "--- a/src/reports/date.ts\n+++ b/src/reports/date.ts\n@@ -10,3 +10,5 @@\n export function fmt(d: Date) {\n-  return d.toISOString()\n+  const utc = toUTC(d)\n+  return utc.toISOString()\n }\n"

def pending(title, q, text="Lanjutkan", job=None):
    conv = db.insert("conversations", {"title": title})
    u = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": text})
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (u["id"], conv["id"]))
    if job:
        run = job_store.create_run(job["id"], "manual", None, status="needs_approval")
        job_store.finish_run(run["id"], "needs_approval", conversation_id=conv["id"])
    save_pending_tool_call(conv["id"], "ask_user_question", _pending_state(u["id"], text, [q]), questions=[q])
    return conv

base = {"header": "Permission", "multiSelect": False, "options": OPTS, "kind": "approval", "expires_at": exp}
pending("P11 · izin edit file diff", {**base, "question": "Edit file src/reports/date.ts", "tool": "edit_file", "target": "src/reports/date.ts", "reason": "Use UTC when formatting report dates.", "detail": {"type": "diff", "text": DIFF}})
pending("P11 · izin shell", {**base, "question": "Run command", "tool": "run_shell", "target": "npm test", "reason": "Run the unit tests.", "detail": {"type": "command", "text": "npm test -- --run src/reports"}})
job = job_store.create_job("Nightly backup", "Back up", "interval", {"every_minutes": 60})
pending("P11 · izin job", {**base, "question": "Run command", "tool": "run_shell", "target": "robocopy D:\Backup E:\\", "detail": {"type": "command", "text": "robocopy D:\Backup E:\\"}}, job=job)
for t in ("Balasan email pelanggan", "Ringkas email masuk"):
    c = db.insert("conversations", {"title": "[P11] " + t, "origin_channel": "email"})
    u = db.insert("messages", {"conversation_id": c["id"], "role": "user", "content": t})
    a = db.insert("messages", {"conversation_id": c["id"], "role": "assistant", "content": "Baik.", "parent_id": u["id"]})
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (a["id"], c["id"]))
db.execute("UPDATE conversations SET pinned = 1 WHERE title = ?", ("[Demo] Berbintang",))
print(json.dumps({"ok": True}))
