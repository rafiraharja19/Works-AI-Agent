"""Gelombang 3b-a/d: susun manifes skill yang butuh CLI tambahan (OpenClaw: github, notion, obsidian, trello, nano-pdf) dan skill Anthropic berlisensi per skill.

Klon dulu (autocrlf WAJIB mati supaya hash sama di semua mesin):
    git -c core.autocrlf=false clone --depth 1 https://github.com/openclaw/openclaw <REPO_OC>
    git -c core.autocrlf=false clone --depth 1 https://github.com/anthropics/skills <REPO_AN>
Ubah REPO_OC, REPO_AN, OUT di bawah sesuai mesin. Lisensi OpenClaw dari LICENSE repo (MIT; frontmatter skill kosong). Skill Anthropic membawa LICENSE.txt
sendiri (Apache-2.0 standar, hash sama di semua skill yang dipilih); skill tanpa LICENSE.txt (mis. doc-coauthoring) tidak dimasukkan.
"""
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))
import curated_catalog  # noqa: E402,F401
import skill_format  # noqa: E402

REPO_OC = Path(r"D:\tmp-build\w3\openclaw")
REPO_AN = Path(r"D:\tmp-build\w3\anthropic-skills")
OUT = Path(r"D:\tmp-build\w3\out")
OUT.mkdir(parents=True, exist_ok=True)

# (id, path, windows, bins, env, hints, api_hosts, summary)
OPENCLAW = [
    ("openclaw-github", "skills/github", "needs_bins", ["gh"], [], {"gh": "winget install GitHub.cli, then gh auth login"},
     ["api.github.com"], "GitHub CLI for issues, pull requests, CI logs, reviews and releases."),
    ("openclaw-notion", "skills/notion", "needs_bins", ["curl"], ["NOTION_API_TOKEN"], {"ntn": "npm install -g ntn (optional; curl also works)", "curl": "curl.exe ships with Windows 10 and later"},
     ["api.notion.com"], "Notion pages, data sources, comments and search through the Notion CLI or API."),
    ("openclaw-obsidian", "skills/obsidian", "needs_bins", ["obsidian"], [], {"obsidian": "Install Obsidian 1.12.7+, enable Settings > General > Command line interface"},
     [], "Read, search and edit notes in an Obsidian vault with the official CLI."),
    ("openclaw-trello", "skills/trello", "needs_bins", ["curl", "jq"], ["TRELLO_API_KEY", "TRELLO_TOKEN"], {"jq": "winget install jqlang.jq", "curl": "curl.exe ships with Windows 10 and later"},
     ["api.trello.com"], "Manage Trello boards, lists and cards through the REST API."),
    ("openclaw-nano-pdf", "skills/nano-pdf", "needs_bins", ["nano-pdf"], [], {"nano-pdf": "uv tool install nano-pdf"},
     [], "Edit a page of a PDF from a plain-language instruction with the nano-pdf CLI."),
]
ANTHROPIC = [
    # Tidak dimasukkan setelah uji sinkronisasi 2026-10-30: canvas-design (total_too_large: 54 font, melebihi 2 MB) dan web-artifacts-builder (G4: skrip risiko high).
    ("anthropic-theme-factory", "skills/theme-factory", "ok", [], [], {}, [], "Style slides, documents and pages with ten ready-made themes or a custom one."),
    ("anthropic-algorithmic-art", "skills/algorithmic-art", "ok", [], [], {}, [], "Generative art with p5.js: seeded randomness, flow fields and particle systems."),
]

items = []
for repo, url, lic, tier, rows in ((REPO_OC, "https://github.com/openclaw/openclaw", "MIT", 1, OPENCLAW), (REPO_AN, "https://github.com/anthropics/skills", "Apache-2.0", 2, ANTHROPIC)):
    sha = subprocess.check_output(["git", "-C", str(repo), "rev-parse", "HEAD"], text=True).strip()
    for iid, path, win, bins, env, hints, hosts, summary in rows:
        items.append({"id": iid, "kind": "skill", "repo": url, "path": path, "commit_sha": sha, "tree_hash": skill_format.tree_hash(repo / path), "license": lic, "tier": tier, "windows": win,
                      "requires": {"bins": bins, "env": env, "os": []}, "install_hints": hints, "api_hosts": hosts, "summary": summary, "suggested_profiles": []})
json.dump({"version": 1, "items": items}, open(OUT / "wave3a-skills.json", "w", encoding="utf-8"), indent=1, ensure_ascii=False)
print("ditulis", len(items), "item ->", OUT)
