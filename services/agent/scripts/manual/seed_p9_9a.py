"""Seed tambahan sapuan 9.9a: kartu izin edit-berkas (diff), kartu izin perintah panjang, dan diff di chat, sama dengan keadaan mockup 9.9a-m.

Hanya untuk folder data SEMENTARA yang sudah diisi ``seed_ui_audit.py``:

    .venv/Scripts/python.exe -I scripts/manual/seed_p9_9a.py --data-dir <folder sementara>
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from seed_ui_audit import APPROVAL_OPTS, _activity, _pending_state  # noqa: E402
from seed_ui_audit import refuse_real_data_dir  # noqa: E402

DIFF = "\n".join(
    [
        "--- a/src/reports/date.ts",
        "+++ b/src/reports/date.ts",
        "@@ -20,4 +20,6 @@",
        "   if (!value) return null",
        " ",
        "-  return parseISO(value)",
        "+  return parseISO(value, {",
        '+    in: tz("UTC"),',
        "+  })",
        " }",
    ]
)
LONG_COMMAND = "\n".join(
    [
        "$ErrorActionPreference = 'Stop'",
        "$root = Join-Path $env:USERPROFILE 'Works' | Join-Path -ChildPath 'reports'",
        "$out  = Join-Path $root 'build'",
        "",
        "Write-Host 'Cleaning generated files...'",
        "if (Test-Path $out) { Remove-Item -Recurse -Force $out }",
        "New-Item -ItemType Directory -Path $out | Out-Null",
        "",
        "Write-Host 'Installing dependencies...'",
        "npm ci --prefix $root --no-audit --no-fund",
        "python -m pytest $root/tests -q --maxfail=1",
        "Write-Host 'Done'",
    ]
)
TITLE_FILE = "P99a · Edit file"
TITLE_LONG = "P99a · Perintah panjang"
TITLE_DIFF = "P99a · Diff chat"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--data-dir", required=True)
    data_dir = Path(parser.parse_args().data_dir)
    refuse_real_data_dir(data_dir)
    os.environ["WORKS_DATA_DIR"] = str(data_dir.resolve())
    os.environ.pop("WORKS_DB_PATH", None)
    agent_dir = Path(__file__).resolve().parents[2]
    sys.path.insert(0, str(agent_dir))
    from pending_tool_calls import save_pending_tool_call
    from store import db

    db.reset()
    expires = (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()

    def pending(title: str, text: str, question: dict) -> None:
        conv = db.insert("conversations", {"title": title})
        user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": text})
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (user["id"], conv["id"]))
        questions = [question]
        save_pending_tool_call(conv["id"], "ask_user_question", _pending_state(user["id"], text, questions), questions=questions)

    base = {"header": "Persetujuan", "multiSelect": False, "options": APPROVAL_OPTS, "kind": "approval", "expires_at": expires}
    pending(TITLE_FILE, "Perbaiki zona waktu", {**base, "question": "Izinkan agent melakukan ini?\nEdit file\n\n" + DIFF, "summary": "Applies the UTC timezone when parsing report dates.", "tool": "edit_file", "target": "src/reports/date.ts", "diff": DIFF, "detail": {"type": "diff", "text": DIFF}})
    pending(TITLE_LONG, "Bangun laporan", {**base, "question": "Izinkan agent melakukan ini?\nJalankan perintah shell\n\n" + LONG_COMMAND, "summary": "Jalankan perintah shell", "tool": "run_shell", "target": LONG_COMMAND, "detail": {"type": "command", "text": LONG_COMMAND}})

    conv = db.insert("conversations", {"title": TITLE_DIFF})
    user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Perbaiki zona waktu parser tanggal"})
    activity = [_activity("e1", "edit", "edit", "Edit src/reports/date.ts", "src/reports/date.ts", stats={"lines_added": 3, "lines_removed": 1}, result_preview=DIFF)]
    asst = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": "Done. Dates in `src/reports/date.ts` are now parsed as UTC.", "parent_id": user["id"], "tool_activity": activity})
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (asst["id"], conv["id"]))
    print(json.dumps({"file": TITLE_FILE, "long": TITLE_LONG, "diff": TITLE_DIFF}))


if __name__ == "__main__":
    main()
