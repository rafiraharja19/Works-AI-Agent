"""Uji nyata 9.3: gerbang kontainer terhadap Docker sungguhan. BUKAN bagian test offline.

    python scripts/manual/live_gates.py

Membuktikan di kontainer sungguhan (tanpa jaringan, non-root, workspace read-only): kandidat bersih lulus; galat sintaks, galat saat impor, dan
upaya koneksi jaringan saat impor GAGAL. Keluar 0 = lulus, 1 = ada yang gagal, 2 = Docker tidak tersedia.
"""

from __future__ import annotations

import json
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

import executor  # noqa: E402
from supervisor import gates  # noqa: E402

failures: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  [{'OK' if ok else 'GAGAL'}] {name} {detail}".rstrip())
    if not ok:
        failures.append(name)


def make(root: Path, name: str, code: str, network: list[str] | None = None) -> Path:
    folder = root / name
    folder.mkdir(parents=True)
    manifest = {"name": name, "description": "uji", "entry": "server.py", "network": network or []}
    (folder / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    (folder / "server.py").write_text(code, encoding="utf-8")
    return folder


def main() -> int:
    if not executor.docker_available():
        print("Docker tidak tersedia; tidak ada yang diuji.")
        return 2
    with tempfile.TemporaryDirectory(prefix="works-live-gates-") as scratch:
        root = Path(scratch)
        cases = [
            ("kandidat bersih lulus", make(root, "bersih", "def add(a, b):\n    return a + b\n"), True),
            ("galat sintaks gagal", make(root, "sintaks", "def (:\n"), False),
            ("galat saat impor gagal", make(root, "impor", "raise RuntimeError('meledak')\n"), False),
            (
                "koneksi jaringan saat impor gagal (tanpa jaringan)",
                make(root, "jaringan", "import socket\nsocket.create_connection(('1.1.1.1', 443), timeout=3)\n", ["example.com"]),
                False,
            ),
        ]
        for label, folder, expected in cases:
            result = gates.run_container_gate(folder, entry="server.py", smoke_import=True)
            detail = "" if result.passed else result.findings[0][:90]
            check(label, result.passed is expected and not any(f.startswith("unavailable") for f in result.findings), detail)
    print("\n" + ("SEMUA LULUS" if not failures else f"GAGAL: {len(failures)} pemeriksaan -> {', '.join(failures)}"))
    return 0 if not failures else 1


if __name__ == "__main__":
    raise SystemExit(main())
