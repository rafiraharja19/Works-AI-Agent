"""Seed uji 8.4b: job terjadwal beramplop (disetujui) dengan dua izin menunggu (tulis berkas di folder baru, perintah shell persis).

Hanya untuk folder data SEMENTARA yang sudah diisi ``seed_ui_audit.py``:

    .venv/Scripts/python.exe -I scripts/manual/seed_p8_4b.py --data-dir <folder sementara> --work-dir <folder sementara lain>

Mencetak JSON: id job, folder, dan judul percakapan.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from seed_ui_audit import _pending_state, refuse_real_data_dir  # noqa: E402

OPTIONS = [
    {"id": "approve", "label": "Allow once", "description": "Run it this once.", "tone": "primary"},
    {"id": "approve_session", "label": "Allow for this chat", "description": "Allow similar actions in this conversation until the app closes.", "tone": "neutral"},
    {"id": "deny", "label": "Deny", "description": "Do not do it.", "tone": "neutral"},
]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--data-dir", required=True)
    parser.add_argument("--work-dir", required=True)
    args = parser.parse_args()
    data_dir = Path(args.data_dir)
    refuse_real_data_dir(data_dir)
    os.environ["WORKS_DATA_DIR"] = str(data_dir.resolve())
    os.environ.pop("WORKS_DB_PATH", None)
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    import job_envelope
    from pending_tool_calls import save_pending_tool_call
    from store import db
    from store import jobs as job_store

    db.reset()
    work = Path(args.work_dir).resolve()
    approved, fresh = work / "Approved", work / "Fresh"
    approved.mkdir(parents=True, exist_ok=True)
    fresh.mkdir(parents=True, exist_ok=True)
    job = job_store.create_job("Nightly backup", "Back up the folder", "daily", {"time": "23:00"})
    status = job_envelope.set_envelope(job["id"], {"read_folders": [], "write_folders": [str(approved)], "tools": ["write_file", "run_shell"], "shell_patterns": ["^dir$"], "max_actions": 50})
    job_envelope.approve(job["id"], status["hash"])
    expires = (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()

    def waiting(title: str, tool: str, target: str, detail: dict) -> None:
        conv = db.insert("conversations", {"title": title})
        run = job_store.create_run(job["id"], "schedule", None, status="needs_approval")
        job_store.finish_run(run["id"], "needs_approval", conversation_id=conv["id"])
        user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Back up the folder"})
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (user["id"], conv["id"]))
        question = {"question": f"Allow Works to do this?\n{target}", "header": "Approval", "multiSelect": False, "options": OPTIONS, "kind": "approval", "tool": tool, "target": target, "summary": f"{tool} {target}"[:100], "expires_at": expires, "detail": detail}
        save_pending_tool_call(conv["id"], "ask_user_question", _pending_state(user["id"], "Back up the folder", [question]), questions=[question])

    file_target = str(fresh / "report.txt")
    waiting("P84b · write file", "write_file", file_target, {"type": "text", "text": "Create " + file_target})
    command = "attrib report.txt && attrib (draft).txt"
    waiting("P84b · shell", "run_shell", command, {"type": "command", "text": command})
    print(json.dumps({"job_id": job["id"], "approved": str(approved), "fresh": str(fresh), "file_target": file_target, "command": command}))


if __name__ == "__main__":
    main()
