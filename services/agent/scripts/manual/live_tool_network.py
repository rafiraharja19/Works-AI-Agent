"""Uji nyata 9.6c: jaringan per domain manifest lewat proxy allowlist per panggilan, Docker nyata. BUKAN bagian test offline. Tidak memakai penilai/token (tahap itu sudah diuji di live_tool_authoring.py).

    python scripts/manual/live_tool_network.py

Tool didaftarkan dan diaktifkan lewat registry (peran supervisor), tanpa penilai. Skenario: domain di manifest terjangkau; domain lain dan IP langsung ditolak;
jaringan dan proxy per panggilan tidak tersisa. Keluar 0 = lulus, 1 = gagal, 2 = Docker tidak tersedia.
"""

from __future__ import annotations

import json
import os
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

os.environ.setdefault("WORKS_DISABLE_LOCAL_ACCESS", "1")

import executor  # noqa: E402
import skill_format  # noqa: E402
import tool_runtime  # noqa: E402
from store import db  # noqa: E402
from supervisor import pipeline, registry, tool_store  # noqa: E402

failures: list[str] = []

CODE = """import urllib.request


def fetch(url):
    return urllib.request.urlopen(url, timeout=10).status
"""


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  [{'OK' if ok else 'GAGAL'}] {name} {detail}".rstrip())
    if not ok:
        failures.append(name)


def install(scratch: Path) -> None:
    folder = scratch / "kandidat"
    folder.mkdir()
    functions = ["fetch"]
    manifest = {
        "name": "live-tool", "description": "Tool uji runtime.", "entry": "server.py", "network": ["example.com"], "mounts": [], "env": [], "timeout_seconds": 30,
        "functions": [{"name": f, "callable": f"server:{f}"} for f in functions],
    }
    (folder / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    (folder / "server.py").write_text(CODE, encoding="utf-8")
    version = registry.propose("live-tool", "tool", skill_format.tree_hash(folder), manifest, proposed_by="system")["version"]
    for stage in pipeline.REQUIRED_STAGES["tool"]:
        registry.record_test("live-tool", version, stage, True, "uji langsung")
    tool_store.store_version("live-tool", version, folder)
    registry.activate("live-tool", version, required_stages=pipeline.REQUIRED_STAGES["tool"])


def leftovers() -> list[str]:
    import subprocess
    names = subprocess.run(["docker", "ps", "-a", "--format", "{{.Names}}"], capture_output=True, text=True).stdout.split()
    nets = subprocess.run(["docker", "network", "ls", "--format", "{{.Name}}"], capture_output=True, text=True).stdout.split()
    return [n for n in names if n.startswith("works-tool-proxy-")] + [n for n in nets if n.startswith("works-tool-") and n != "works-tool-egress"]


def main() -> int:
    if not executor.docker_available():
        print("Docker tidak tersedia.")
        return 2
    with tempfile.TemporaryDirectory(prefix="works-live-net-") as scratch:
        os.environ["WORKS_DATA_DIR"] = str(Path(scratch) / "data")
        db.reset(":memory:")
        install(Path(scratch))
        print("1. Domain di manifest")
        started = time.time()
        allowed = tool_runtime.run("live-tool", "fetch", {"url": "https://example.com"})
        check("example.com terjangkau lewat proxy", allowed.get("result") == 200, f"{allowed.get('result') or allowed.get('message')} ({time.time() - started:.1f} dtk)")
        print("2. Domain di luar manifest")
        denied = tool_runtime.run("live-tool", "fetch", {"url": "https://github.com"})
        check("github.com ditolak proxy", denied.get("error") == "tool_error" and "403" in str(denied.get("message")) or "Forbidden" in str(denied.get("message")), str(denied.get("message")))
        print("3. IP langsung dan HTTP biasa")
        direct = tool_runtime.run("live-tool", "fetch", {"url": "https://1.1.1.1"})
        check("IP langsung ditolak", direct.get("error") == "tool_error", str(direct.get("message")))
        print("4. Pembersihan")
        check("tidak ada jaringan atau proxy tersisa", leftovers() == [], str(leftovers()))

    print(chr(10) + ("SEMUA LULUS" if not failures else f"GAGAL: {len(failures)} pemeriksaan -> {', '.join(failures)}"))
    return 0 if not failures else 1


if __name__ == "__main__":
    raise SystemExit(main())
