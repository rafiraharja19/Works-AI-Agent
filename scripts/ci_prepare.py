"""Menyiapkan venv backend dan node_modules di CI, memakai ulang yang sudah ada bila kuncinya tidak berubah.

Dipanggil dari .github/workflows/ci.yml (hanya stdlib; tidak bergantung pada PowerShell atau profil mesin). Berjalan dari akar repo.
Penanda `.lock-hash` di dalam venv/node_modules menyimpan hash berkas kunci + versi interpreter; bila sama, instalasi dilewati.
`CI_PREPARE_DRY=1` hanya mencetak keputusan (untuk uji); `CI_PREPARE_ROOT` menunjuk akar lain (untuk uji).
"""

from __future__ import annotations

import hashlib
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(os.environ.get("CI_PREPARE_ROOT") or Path(__file__).resolve().parents[1])
DRY = os.environ.get("CI_PREPARE_DRY") == "1"


def digest(path: Path, extra: str) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest() + " " + extra


def run(*cmd: str, cwd: Path = ROOT) -> None:
    print("+", " ".join(cmd), flush=True)
    if not DRY:
        subprocess.run(list(cmd), cwd=cwd, check=True)


def ensure(target: Path, want: str, build) -> None:
    marker = target / ".lock-hash"
    name = target.relative_to(ROOT)
    if marker.exists() and marker.read_text(encoding="utf-8").strip() == want:
        print(f"{name}: kunci sama, dipakai ulang")
        return
    print(f"{name}: kunci berubah atau belum ada, dibangun ulang")
    if target.exists() and not DRY:
        shutil.rmtree(target, ignore_errors=True)
    build()
    if not DRY:
        target.mkdir(parents=True, exist_ok=True)
        marker.write_text(want, encoding="utf-8")


def main() -> int:
    venv = ROOT / "services" / "agent" / ".venv"
    lock = ROOT / "services" / "agent" / "requirements.lock"
    py = venv / ("Scripts/python.exe" if os.name == "nt" else "bin/python")

    def build_venv() -> None:
        run(sys.executable, "-m", "venv", str(venv))
        run(str(py), "-m", "pip", "install", "--upgrade", "pip")
        run(str(py), "-m", "pip", "install", "-r", str(lock))

    # Argumen opsional: "venv" atau "node" hanya menyiapkan satu bagian (job CI yang dipisah).
    only = sys.argv[1] if len(sys.argv) > 1 else ""
    if only not in ("", "venv", "node"):
        print("pemakaian: ci_prepare.py [venv|node]", file=sys.stderr)
        return 2

    if only in ("", "venv"):
        ensure(venv, digest(lock, sys.version.split()[0]), build_venv)

    if only in ("", "node"):
        npm = shutil.which("npm") or "npm"
        node = shutil.which("node")
        node_version = subprocess.run([node, "--version"], capture_output=True, text=True).stdout.strip() if node else "tanpa-node"

        def build_node() -> None:
            run(npm, "ci", "--ignore-scripts", "--no-audit", "--no-fund")

        ensure(ROOT / "node_modules", digest(ROOT / "package-lock.json", node_version), build_node)
    return 0


if __name__ == "__main__":
    sys.exit(main())
