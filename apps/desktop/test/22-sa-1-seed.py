"""Seed uji 22.U-sa-1 (folder data SEMENTARA): profil subagen tambahan dan usulan profil.

    .venv/Scripts/python.exe -I apps/desktop/test/22-sa-1-seed.py <data-dir> base|more|sugg [tag]

base = hanya profil bawaan; more = + 5 profil buatan (8 total, satu mati, satu berisiko); sugg = 3 usulan (tag membuat id baru).
"""
import os
import sys
from pathlib import Path

data_dir = Path(sys.argv[1]).resolve()
mode = sys.argv[2]
tag = sys.argv[3] if len(sys.argv) > 3 else "a"
if "appdata" in str(data_dir).lower() and data_dir.name.lower() == "works":
    raise SystemExit("menolak: folder data nyata")
os.environ["WORKS_DATA_DIR"] = str(data_dir)
os.environ.pop("WORKS_DB_PATH", None)
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "services" / "agent"))

import subagents as subagents_rt  # noqa: E402
from store import db, subagent_proposals, subagents  # noqa: E402

if Path(db.db_path()).resolve().parent != data_dir:
    raise SystemExit(f"menolak: DB berada di {db.db_path()}")
subagents.ensure_defaults()
valid = subagents_rt.selectable_tool_names()

EXTRA = [
    ("catatan-rilis", "Release notes writer", "Turns a list of changes into plain release notes.", ["read_file"], "claude-haiku-5-5", True),
    ("pengekstrak-tabel", "Table extractor", "Pulls tables out of documents and returns them as clean rows.", ["read_file", "list_dir"], None, True),
    ("penulis-email", "Email drafter", "Drafts short replies in your tone. Never sends anything.", [], "claude-sonnet-5-5", False),
    ("penyiap-rapat", "Meeting prep", "Collects the notes and files for an upcoming meeting.", ["read_file", "list_dir", "memory_search"], None, True),
    ("triase-inbox", "Inbox triage", "Sorts messages by urgency and looks up unknown senders on the web.", ["read_file", "web_search"], None, True),
]

if mode == "more":
    for pid, name, desc, tools, model, enabled in EXTRA:
        if subagents.get_profile(pid) is None:
            subagents.create_profile(pid, {"name": name, "description": desc, "instruction": "Do the sub-task and report briefly.", "tools": tools, "model": model, "enabled": enabled}, valid)
elif mode == "sugg":
    items = [
        (f"pemeriksa-tabel-{tag}", "Spreadsheet checker", "You asked three times this week to compare two spreadsheets.", ["read_file"]),
        (f"pembanding-{tag}", "Source comparer", "You often ask Works to compare claims across web pages.", ["web_search", "calculate"]),
        (f"ringkasan-harian-{tag}", "Daily digest", "Works summarized your unread notes every morning.", ["memory_search"]),
    ]
    for pid, name, reason, tools in items:
        try:
            subagent_proposals.propose(pid, {"name": name, "description": reason, "instruction": "Compare two sources and report differences.", "tools": tools}, reason, valid)
        except subagent_proposals.ProposalError as exc:
            print("lewati", pid, exc)
print("ok", mode)
