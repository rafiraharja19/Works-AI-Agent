"""Gelombang 3d: skill Google Workspace dari googleworkspace/cli (Apache-2.0; BUKAN produk resmi Google). Hanya SKILL.md untuk CLI `gws`; tanpa skrip.

Dipilih 28 dari 95 skill: layanan inti (Gmail, Calendar, Drive, Sheets, Docs, Slides, Tasks, People, Forms, Meet, Keep), pembantu `+send/+read/+reply/...`, dan 4 alur kerja.
Tidak dipilih: admin-reports, classroom, script, modelarmor, events (Pub/Sub), chat, persona-*, dan semua recipe-* (bisa menyusul).
Aksi tulis (kirim email, buat acara, unggah) lewat CLI = `run_shell` = kartu persetujuan.

Klon dulu (autocrlf WAJIB mati):
    git -c core.autocrlf=false clone --depth 1 https://github.com/googleworkspace/cli <REPO>
Ubah REPO dan OUT sesuai mesin.
"""
import json
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))
import skill_format  # noqa: E402

REPO = Path(r"D:\tmp-build\w3\gws")
OUT = Path(r"D:\tmp-build\w3\out3d")
OUT.mkdir(parents=True, exist_ok=True)
URL = "https://github.com/googleworkspace/cli"
PICK = [
    "gws-shared", "gws-gmail", "gws-gmail-read", "gws-gmail-send", "gws-gmail-reply", "gws-gmail-reply-all", "gws-gmail-forward", "gws-gmail-triage",
    "gws-calendar", "gws-calendar-agenda", "gws-calendar-insert", "gws-drive", "gws-drive-upload", "gws-sheets", "gws-sheets-read", "gws-sheets-append",
    "gws-docs", "gws-docs-write", "gws-slides", "gws-tasks", "gws-people", "gws-forms", "gws-meet", "gws-keep",
    "gws-workflow-email-to-task", "gws-workflow-meeting-prep", "gws-workflow-standup-report", "gws-workflow-weekly-digest",
]
HINTS = {"gws": "npm install -g @googleworkspace/cli (or download the release binary), then run gws auth login with your own Google OAuth client"}
HOSTS = ["www.googleapis.com", "oauth2.googleapis.com"]

sha = subprocess.check_output(["git", "-C", str(REPO), "rev-parse", "HEAD"], text=True).strip()
items = []
for name in PICK:
    folder = REPO / "skills" / name
    text = (folder / "SKILL.md").read_text(encoding="utf-8")
    match = re.search(r'^description:\s*"?(.*?)"?\s*$', text, re.M)
    summary = (match.group(1) if match else name)[:160]
    items.append({"id": name, "kind": "skill", "repo": URL, "path": f"skills/{name}", "commit_sha": sha, "tree_hash": skill_format.tree_hash(folder), "license": "Apache-2.0", "tier": 2,
                  "windows": "needs_bins", "requires": {"bins": ["gws"], "env": [], "os": []}, "install_hints": HINTS, "api_hosts": HOSTS,
                  "summary": summary + " (community CLI, not an official Google product)", "suggested_profiles": []})
json.dump({"version": 1, "items": items}, open(OUT / "wave3d-gws-skills.json", "w", encoding="utf-8"), indent=1, ensure_ascii=False)
print("ditulis", len(items), "item pada", sha[:12], "->", OUT)
