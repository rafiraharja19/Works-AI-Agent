"""Seed gerbang 8.5: melengkapi seed_ui_audit + seed_p9_9a dengan semua jenis item Inbox (data SEMENTARA, bukan DB nyata).

    python -I scripts/manual/seed_p8_5.py --data-dir <folder sementara>

Menambah: kartu izin ber-`decision` (tombol Allow once / Allow for this chat / Deny, satu dari job terjadwal), skill menunggu
(Review and install), MCP menunggu (Approve / Deny), item Done (struk finalisasi), permintaan agent yang ditolak (Updates).
`--compact` (gerbang 11.1e): sisakan 4 kartu keputusan seperti mockup (izin job, skill, MCP, chat menunggu); buang kartu lain, item Done, dan percakapan lain (Recents bersih).
Item tool dan plugin memakai tombol Approve / Reject yang sama dengan MCP, tetapi butuh berkas kandidat; tidak diseed.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from seed_ui_audit import _pending_state, refuse_real_data_dir  # noqa: E402

OPTS = [{"id": "approve", "label": "Allow once", "tone": "primary"}, {"id": "approve_session", "label": "Allow for this chat"}, {"id": "deny", "label": "Deny", "tone": "danger"}]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--data-dir", required=True)
    parser.add_argument("--compact", action="store_true", help="sisakan 4 kartu keputusan seperti mockup (I2/I3); seed lama tetap bawaan")
    arguments = parser.parse_args()
    data_dir = Path(arguments.data_dir)
    refuse_real_data_dir(data_dir)
    os.environ["WORKS_DATA_DIR"] = str(data_dir.resolve())
    os.environ.pop("WORKS_DB_PATH", None)
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    import skills_store
    from pending_tool_calls import save_pending_tool_call
    from store import db, jobs as job_store, mcp as mcp_store, skill_requests

    expires = (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()

    def card(title: str, text: str, question: dict, *, job: dict | None = None) -> dict:
        conv = db.insert("conversations", {"title": title})
        user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": text})
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (user["id"], conv["id"]))
        if job:
            run = job_store.create_run(job["id"], "manual", None, status="needs_approval")
            job_store.finish_run(run["id"], "needs_approval", conversation_id=conv["id"])
        questions = [question]
        save_pending_tool_call(conv["id"], "ask_user_question", _pending_state(user["id"], text, questions), questions=questions)
        return conv

    base = {"header": "Permission", "multiSelect": False, "options": OPTS, "kind": "approval", "expires_at": expires}
    job = job_store.create_job("Nightly backup", "Back up", "interval", {"every_minutes": 60})
    card("Nightly backup run", "Back up", {**base, "question": 'Scheduled job "Nightly backup" tried run_shell robocopy D:\Backup E:\. E:\ is not in the job\'s approved folders.', "tool": "run_shell", "target": "robocopy D:\Backup E:\\"}, job=job)
    # Job beramplop (write_folders + shell): usulan "Add to job permissions" tampil (job_envelope.propose_grant).
    import job_envelope

    enveloped = job_store.create_job("Archive backups", "Archive", "interval", {"every_minutes": 60})
    backup = Path(__file__).resolve().parents[4] / "docs"  # folder tulis amplop harus ada dan tidak terlindungi (folder Temp ditolak); tidak ada yang ditulis ke sana
    from store import audit

    audit.add_folder(str(backup), "readwrite")  # amplop hanya menerima folder yang sudah diizinkan
    job_envelope.set_envelope(enveloped["id"], {"read_folders": [], "write_folders": [str(backup)], "tools": ["run_shell"], "shell_patterns": ["^npm test$"]})
    job_envelope.approve(enveloped["id"], job_envelope.status(enveloped["id"])["hash"])
    cmd = "npm run build"  # pola amplop dibatasi 200 karakter: perintah tanpa jalur panjang
    question = f"Scheduled job \"Archive backups\" tried run_shell {cmd}. The command is not in the job's approved commands."
    card("Archive backups run", "Archive", {**base, "question": question, "tool": "run_shell", "target": cmd, "detail": {"type": "command", "text": cmd}}, job=enveloped)
    card("Tidy the docs folder", "Tidy", {**base, "question": "Allow the agent to edit a file?", "tool": "edit_file", "target": "docs/notes/very/long/path/to/a/file/that/keeps/going/on/and/on/readme.md"})

    done = card("Weekly report", "Report", {**base, "question": "Allow the agent to write the report?", "tool": "write_file", "target": "report.md"})
    pending = db.rows("SELECT id FROM pending_tool_calls WHERE conversation_id = ?", (done["id"],))[0]["id"]
    message = db.insert("messages", {"conversation_id": done["id"], "role": "assistant", "content": "ok"})
    db.execute("INSERT INTO pending_tool_call_receipts (pending_id, attempt_id, conversation_id, message_id, response) VALUES (?, 'a', ?, ?, '{}')", (pending, done["id"], message["id"]))
    db.execute("DELETE FROM pending_tool_calls WHERE id = ?", (pending,))

    mcp_store.add_server("csv-tools", "stdio", command="python", args=["csv_server.py"])
    with tempfile.TemporaryDirectory() as scratch:
        src = Path(scratch) / "invoice-extract"
        src.mkdir()
        (src / "SKILL.md").write_text("---\nname: invoice-extract\ndescription: Extract line items from invoice PDFs. Asked for 6 times this month.\n---\n\nRead the invoice and list the line items.\n", encoding="utf-8")
        skills_store.stage(src, source="proposed", proposed_by="agent")

    if arguments.compact:
        card("Rapikan folder backup", "Rapikan folder backup", {"question": "A plan is ready to approve.", "header": "Plan", "multiSelect": False, "options": [{"label": "Approve plan"}, {"label": "Revise"}]})
        keep = [c["id"] for c in db.rows("SELECT id FROM conversations WHERE title IN ('Nightly backup run', 'Rapikan folder backup')")]
        marks = ",".join("?" * len(keep))
        db.execute(f"DELETE FROM pending_tool_calls WHERE conversation_id NOT IN ({marks})", tuple(keep))
        db.execute("DELETE FROM pending_tool_call_receipts")
        db.execute("UPDATE conversations SET active_leaf_id = NULL WHERE id NOT IN (%s)" % marks, tuple(keep))
        db.execute("DELETE FROM messages WHERE conversation_id NOT IN (%s)" % marks, tuple(keep))
        db.execute("DELETE FROM conversations WHERE id NOT IN (%s)" % marks, tuple(keep))  # I3: Recents sidebar bersih seperti mockup

    request = skill_requests.create("bad-skill", "create", reason="try")
    skill_requests.update(request["id"], status="ditolak", report={"findings": ["secrets: API key in SKILL.md"]})
    print(json.dumps({"ok": True}))


if __name__ == "__main__":
    main()
