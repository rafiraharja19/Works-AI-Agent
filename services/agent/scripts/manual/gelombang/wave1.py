"""Gelombang 1: bangun entri skill dari klon lokal, jalankan gerbang isi, laporkan. Tidak menulis ke folder pemilik kecuali --write."""
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, r"D:\VSCode\Works-AI-Agent\services\agent")
import catalog_import  # noqa: E402
import catalog_verify  # noqa: E402
import curated_catalog  # noqa: E402
import skill_format  # noqa: E402
import skills_store  # noqa: E402
import static_scan  # noqa: E402

REPOS = Path(r"C:\Users\user\AppData\Local\Temp\claude\D--VSCode-Works-AI-Agent\46a53ec0-0585-4c9c-97fc-01c971d94d43\scratchpad\repos")
SOURCES = [
    ("superpowers", "obra/superpowers", "sp", "skills"),
    ("agent-skills", "addyosmani/agent-skills", "ao", "skills"),
    ("skills", "mattpocock/skills", "mp", "skills"),
]


def license_of(repo_dir: Path, skills_dir: Path) -> str:
    for base in (skills_dir, repo_dir):
        f = base / "LICENSE"
        if f.is_file():
            head = f.read_text(encoding="utf-8", errors="replace")[:400]
            if "MIT License" in head:
                return "MIT"
            if "Apache License" in head:
                return "Apache-2.0"
            return "UNKNOWN"
    return "UNKNOWN"


def main() -> int:
    entries, report = [], []
    for dirname, slug, prefix, sub in SOURCES:
        repo_dir = REPOS / dirname
        sha = subprocess.check_output(["git", "-C", str(repo_dir), "rev-parse", "HEAD"], text=True).strip()
        lic = license_of(repo_dir, repo_dir / sub)
        for marker in sorted((repo_dir / sub).rglob("SKILL.md")):
            folder = marker.parent
            rel = folder.relative_to(repo_dir).as_posix()
            if any(part.startswith(".") for part in folder.relative_to(repo_dir).parts):
                continue
            with tempfile.TemporaryDirectory() as tmp:
                try:
                    name = skills_store._declared_name(folder)
                except Exception as exc:  # noqa: BLE001
                    report.append((f"{prefix}-{folder.name}", "SKIP", f"name: {exc}"))
                    continue
                if skills_store.find_links(folder):
                    report.append((f"{prefix}-{name}", "SKIP", "symlink"))
                    continue
                pinned = Path(tmp) / "pinned"
                skills_store._copy_tree(folder, pinned)
                named = Path(tmp) / "named" / name
                skills_store._copy_tree(folder, named)
                rep = skill_format.validate_skill_dir(named)
                if not rep.ok:
                    report.append((f"{prefix}-{name}", "SKIP", "invalid: " + "; ".join(rep.errors[:2])))
                    continue
                scan = static_scan.scan_tree(named, rep.requested_tools)
                item = {"risk": scan["risk"], "categories": scan["categories"]}
                gate = catalog_verify.verify_skill_copy(named, item, label=name)
                entry_id = re.sub(r"[^a-z0-9-]", "-", f"{prefix}-{name}".lower())[:64]
                entry = {
                    "id": entry_id, "kind": "skill", "repo": f"https://github.com/{slug}", "path": rel, "commit_sha": sha,
                    "tree_hash": skill_format.tree_hash(pinned), "license": lic, "tier": 1 if not scan["has_scripts"] else 2,
                    "windows": "ok", "requires": {"bins": [], "env": scan["env_names"] if scan["env_names"] else [], "os": []},
                    "api_hosts": scan["api_hosts"], "summary": (rep.description or "")[:240],
                }
                try:
                    curated_catalog.validate_entry(entry)
                except curated_catalog.CuratedError as exc:
                    report.append((entry_id, "SKIP", f"manifest: {exc}"))
                    continue
                status = "OK" if gate.passed and lic != "UNKNOWN" else "FAIL"
                detail = "" if status == "OK" else (gate.summary() if not gate.passed else "license unknown")
                report.append((entry_id, status, f"{scan['risk']} scripts={scan['has_scripts']} {detail}"))
                if status == "OK":
                    entries.append(entry)
    for row in report:
        print(*row, sep=" | ")
    ok = sum(1 for r in report if r[1] == "OK")
    print(f"\n{ok} OK / {len(report)} total")
    out = Path(r"C:\Users\user\AppData\Local\Temp\claude\D--VSCode-Works-AI-Agent\46a53ec0-0585-4c9c-97fc-01c971d94d43\scratchpad\wave1_skills.json")
    out.write_text(json.dumps({"version": 1, "items": entries}, indent=1, ensure_ascii=False), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
