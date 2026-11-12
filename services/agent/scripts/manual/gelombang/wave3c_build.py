"""Gelombang 3c: skill dokumen berlisensi terbuka (Hermes: pdf, microsoft-office; MIT) dan web-artifacts-builder (Anthropic, Apache-2.0, risiko skrip tinggi).

web-artifacts-builder DISENGAJA masuk walau G4 menolak persetujuan otomatisnya (keputusan pemilik 2026-10-30): item hanya bisa disetujui manual di Catalog.
Skill dokumen Anthropic (docx, pdf, pptx, xlsx) tetap TIDAK dimasukkan: source-available, bukan open source.

Klon dulu (autocrlf WAJIB mati):
    git -c core.autocrlf=false clone --depth 1 https://github.com/NousResearch/hermes-agent <REPO_HM>
    git -c core.autocrlf=false clone --depth 1 https://github.com/anthropics/skills <REPO_AN>
Ubah REPO_HM, REPO_AN, OUT sesuai mesin.
"""
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))
import skill_format  # noqa: E402

REPO_HM = Path(r"D:\tmp-build\w3\hermes")
REPO_AN = Path(r"D:\tmp-build\w3\anthropic-skills")
OUT = Path(r"D:\tmp-build\w3\out3c")
OUT.mkdir(parents=True, exist_ok=True)

PY = {"python": "winget install Python.Python.3.12 (or use the interpreter Works already finds)"}
HERMES = [
    ("hermes-pdf", "skills/productivity/pdf", "needs_bins", ["python"], {**PY, "pdf libraries": "python -m pip install pypdf reportlab pdfplumber (optional: pypdfium2 or poppler for page images)"},
     "Create, read, merge, split, fill and OCR PDF files with small Python scripts."),
    ("hermes-microsoft-office", "skills/productivity/microsoft-office", "needs_bins", ["python"], {**PY, "office libraries": "python -m pip install python-docx python-pptx openpyxl (LibreOffice optional, for rendering and recalculation)"},
     "Create, read and edit Word, PowerPoint and Excel files offline; Office itself is not needed."),
]
ANTHROPIC = [
    ("anthropic-web-artifacts-builder", "skills/web-artifacts-builder", "needs_bins", ["node"], {"node": "winget install OpenJS.NodeJS.LTS", "bash": "Scripts are bash: use Git Bash (the bash on PATH may be WSL)"},
     "Build multi-component HTML artifacts with React, Tailwind and shadcn/ui, bundled to one file. HIGH RISK scripts: they install packages (npm/pnpm) and delete folders; approval is manual only."),
]

items = []
for repo, url, lic, tier, rows, hosts in (
    (REPO_HM, "https://github.com/NousResearch/hermes-agent", "MIT", 1, HERMES, []),
    (REPO_AN, "https://github.com/anthropics/skills", "Apache-2.0", 2, ANTHROPIC, ["registry.npmjs.org"]),
):
    sha = subprocess.check_output(["git", "-C", str(repo), "rev-parse", "HEAD"], text=True).strip()
    for iid, path, win, bins, hints, summary in rows:
        items.append({"id": iid, "kind": "skill", "repo": url, "path": path, "commit_sha": sha, "tree_hash": skill_format.tree_hash(repo / path), "license": lic, "tier": tier, "windows": win,
                      "requires": {"bins": bins, "env": [], "os": []}, "install_hints": hints, "api_hosts": hosts, "summary": summary, "suggested_profiles": []})
json.dump({"version": 1, "items": items}, open(OUT / "wave3c-skills.json", "w", encoding="utf-8"), indent=1, ensure_ascii=False)
print("ditulis", len(items), "item ->", OUT)
