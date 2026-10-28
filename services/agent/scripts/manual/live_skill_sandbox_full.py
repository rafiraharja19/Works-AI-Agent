"""Uji nyata 15.9-d lengkap (C13-26; butuh Docker, citra python:3.12-slim dan node:22-slim): Python, Bash, Node, tulis read-only, jaringan
tanpa/dengan persetujuan host, jalur terlarang, skill yang berubah, dan Docker tidak tersedia. Jalankan: python scripts/manual/live_skill_sandbox_full.py"""
import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
scratch = Path(tempfile.mkdtemp(prefix="live-sandbox-full-"))
os.environ["WORKS_DATA_DIR"] = str(scratch / "data")
os.environ["WORKS_SKILLS_DIR"] = str(scratch / "skills")

import skill_format  # noqa: E402
import skill_sandbox  # noqa: E402
import skills_store as ss  # noqa: E402
from store import catalog, db  # noqa: E402

db.reset(":memory:")
results: list[bool] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    results.append(bool(ok))
    print(("PASS " if ok else "FAIL ") + name + (f" :: {detail}" if detail else ""), flush=True)


def install(name: str, files: dict[str, str]) -> None:
    src = scratch / "src" / name
    (src / "scripts").mkdir(parents=True)
    (src / "SKILL.md").write_text(f"---\nname: {name}\ndescription: Probe {name}.\n---\n\n# {name}\n", encoding="utf-8")
    for rel, content in files.items():
        (src / rel).write_text(content, encoding="utf-8")
    assert ss.stage(src, source="folder", origin=str(src))["ok"]
    ss.approve(name)


def approve_item(name: str) -> dict:
    folder = ss.skills_dir() / name
    item = catalog.record("skill", name, folder, source="folder", tree_hash=skill_format.tree_hash(folder))
    catalog.set_review_status(item["id"], "approved")
    return catalog.get(item["id"])


install("probe", {
    "scripts/host.py": "print(open('/etc/hostname').read().strip())\n",
    "scripts/hello.sh": 'echo "bash $1"\n',
    "scripts/hello.js": "console.log('node ' + process.argv[2] + ' ' + require('fs').readFileSync('/etc/hostname','utf8').trim().length)\n",
    "scripts/write.py": "try:\n    open('/workspace/scripts/new.txt','w').write('x'); print('allowed')\nexcept OSError as e:\n    print('blocked', type(e).__name__)\n",
    "scripts/net.py": "import urllib.request\nfor u in ('https://example.com/', 'https://' + 'iana' + '.org/'):\n    try:\n        urllib.request.urlopen(u, timeout=8); print(u, 'reachable')\n    except Exception as e:\n        print(u, 'blocked', type(e).__name__)\n",
    "scripts/x.ps1": "Write-Output hi\n",
})
r = skill_sandbox.run_script("probe", "scripts/host.py")
check("Python di python:3.12-slim", r.get("ok") and r.get("image") == "python:3.12-slim", str({k: r.get(k) for k in ("ok", "error", "image")}))
r = skill_sandbox.run_script("probe", "scripts/hello.sh", ["dunia"])
check("Bash berjalan", r.get("ok") and "bash dunia" in r.get("stdout", ""), str(r.get("error") or r.get("stderr"))[:120])
r = skill_sandbox.run_script("probe", "scripts/hello.js", ["dunia"])
check("Node di node:22-slim", r.get("ok") and r.get("image") == "node:22-slim" and "node dunia" in r.get("stdout", ""), str({k: r.get(k) for k in ("ok", "error", "image", "stderr")})[:200])
r = skill_sandbox.run_script("probe", "scripts/write.py")
check("tulis ke /workspace ditolak (read-only)", "blocked" in r.get("stdout", ""), r.get("stdout", "")[:80])
r = skill_sandbox.run_script("probe", "scripts/net.py")
check("tanpa persetujuan katalog tidak ada jaringan", r.get("network") == [] and "reachable" not in r.get("stdout", ""), r.get("stdout", "")[:160])
item = approve_item("probe")
r = skill_sandbox.run_script("probe", "scripts/net.py")
out = r.get("stdout", "")
check("setelah disetujui hanya host yang dideklarasikan (example.com terjangkau, iana.org tidak)", r.get("network") == ["example.com"] and "https://example.com/ reachable" in out and "iana.org/ blocked" in out, f"network={r.get('network')} | {out[:200]!r} | {str(r.get('error') or r.get('stderr'))[:120]}")
for rel in ("scripts/../SKILL.md", "scripts/x.ps1"):
    r = skill_sandbox.run_script("probe", rel)
    check(f"{rel} ditolak", r.get("error") in ("invalid_script", "unsupported_script"), str(r.get("error")))
(ss.skills_dir() / "probe" / "scripts" / "host.py").write_text("print('diubah')\n", encoding="utf-8")
try:
    r = skill_sandbox.run_script("probe", "scripts/host.py")
    check("skill yang diubah tanpa persetujuan ditolak", False, str(r)[:120])
except ss.SkillError as exc:
    check("skill yang diubah tanpa persetujuan ditolak", True, str(exc)[:100])
os.environ["PATH"] = str(scratch)  # tanpa docker di PATH: sama dengan Docker Desktop belum terpasang/menyala
install("probe2", {"scripts/a.py": "print(1)\n"})
r = skill_sandbox.run_script("probe2", "scripts/a.py")
check("tanpa Docker: sandbox_unavailable menyebut Docker Desktop", r.get("error") == "sandbox_unavailable" and "Docker Desktop" in str(r.get("message")), str(r.get("error")))
print("HASIL", sum(results), "/", len(results))
