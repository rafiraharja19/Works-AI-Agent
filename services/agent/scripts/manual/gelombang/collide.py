"""Cari bentrok nama skill/server antar item bawaan, gelombang 1 dan gelombang 2 (nama skill = yang dideklarasikan di SKILL.md)."""
import json
import subprocess
import sys
import tempfile
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, r"D:\VSCode\Works-AI-Agent\services\agent")
import curated_catalog  # noqa: E402
import skills_store  # noqa: E402

SP = Path(r"C:\Users\user\AppData\Local\Temp\claude\D--VSCode-Works-AI-Agent\46a53ec0-0585-4c9c-97fc-01c971d94d43\scratchpad")
REPOS = SP / "repos"
REPO_DIR = {
    "https://github.com/obra/superpowers": REPOS / "superpowers", "https://github.com/addyosmani/agent-skills": REPOS / "agent-skills",
    "https://github.com/mattpocock/skills": REPOS / "skills", "https://github.com/anthropics/claude-plugins-official": REPOS / "plugins",
    "https://github.com/NousResearch/hermes-agent": REPOS / "hermes",
}
names = defaultdict(list)  # nama skill -> [id item]
servers = defaultdict(list)


def add_skill_folder(item_id, folder):
    try:
        names[skills_store._declared_name(folder)].append(item_id)
    except Exception as exc:  # noqa: BLE001
        print("lewati", item_id, exc)


sources = [("bundled", curated_catalog.load())]
for f in ("wave1-skills.json", "wave1-mcp.json"):
    sources.append(("w1", json.loads((SP / "wave1_out" / f).read_text(encoding="utf-8"))["items"]))
for f in ("wave2-plugins.json", "wave2-mcp-oauth.json"):
    sources.append(("w2", json.loads((SP / "wave2_out" / f).read_text(encoding="utf-8"))["items"]))

bundled_hermes_need = []
for label, items in sources:
    for e in items:
        tag = f"{label}:{e['id']}"
        if e["kind"] == "mcp":
            servers[e["id"]].append(tag)
        elif e["kind"] == "skill":
            base = REPO_DIR.get(e["repo"])
            if base is None:  # bawaan di repo lain (openclaw): ambil nama dari id
                names[e["id"].split("-", 1)[-1] if e["id"].startswith(("openclaw-",)) else e["id"]].append(tag)
                continue
            add_skill_folder(tag, base / e["path"])
        elif e["kind"] == "plugin":
            base = REPO_DIR[e["repo"]] / e["path"] / "skills"
            if base.is_dir():
                for sub in sorted(p for p in base.iterdir() if p.is_dir()):
                    add_skill_folder(f"{tag} (skill di plugin)", sub)
print("== BENTROK NAMA SKILL")
for name, ids in sorted(names.items()):
    if len(ids) > 1:
        print(name, "<-", ids)
print("== BENTROK ID SERVER MCP")
for name, ids in sorted(servers.items()):
    if len(ids) > 1:
        print(name, "<-", ids)
