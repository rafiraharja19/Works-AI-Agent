"""Uji nyata 9.6b: tool aktif dijalankan di kontainer Docker nyata. BUKAN bagian test offline. Tidak memakai penilai/token (tahap itu sudah diuji di live_tool_authoring.py).

    python scripts/manual/live_tool_runtime.py

Tool didaftarkan dan diaktifkan langsung lewat registry (peran supervisor) agar tidak memakai kuota penilai. Skenario: (1) hasil benar, (2) galat di fungsi
dilaporkan, (3) loop tak berujung kena batas waktu, (4) koneksi jaringan dari dalam tool gagal (tanpa jaringan), (5) salinan yang diubah ditolak,
(6) tarik = langsung tidak bisa dijalankan. Keluar 0 = lulus, 1 = gagal, 2 = Docker tidak tersedia.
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

CODE = '''import socket


def add_numbers(a, b):
    return a + b


def boom():
    raise ValueError("sengaja")


def spin():
    while True:
        pass


def phone_home():
    socket.create_connection(("1.1.1.1", 443), timeout=3)
    return "terhubung"
'''


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  [{'OK' if ok else 'GAGAL'}] {name} {detail}".rstrip())
    if not ok:
        failures.append(name)


def install(scratch: Path) -> None:
    folder = scratch / "kandidat"
    folder.mkdir()
    functions = ["add_numbers", "boom", "spin", "phone_home"]
    manifest = {
        "name": "live-tool", "description": "Tool uji runtime.", "entry": "server.py", "network": [], "mounts": [], "env": [], "timeout_seconds": 4,
        "functions": [{"name": f, "callable": f"server:{f}"} for f in functions],
    }
    (folder / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    (folder / "server.py").write_text(CODE, encoding="utf-8")
    version = registry.propose("live-tool", "tool", skill_format.tree_hash(folder), manifest, proposed_by="system")["version"]
    for stage in pipeline.REQUIRED_STAGES["tool"]:
        registry.record_test("live-tool", version, stage, True, "uji langsung")
    tool_store.store_version("live-tool", version, folder)
    registry.activate("live-tool", version, required_stages=pipeline.REQUIRED_STAGES["tool"])


def main() -> int:
    if not executor.docker_available():
        print("Docker tidak tersedia.")
        return 2
    with tempfile.TemporaryDirectory(prefix="works-live-runtime-") as scratch:
        os.environ["WORKS_DATA_DIR"] = str(Path(scratch) / "data")
        db.reset(":memory:")
        install(Path(scratch))
        print("1. Hasil benar")
        started = time.time()
        result = tool_runtime.run("live-tool", "add_numbers", {"a": 40, "b": 2})
        check("40 + 2 = 42, ditandai tidak tepercaya", result.get("result") == 42 and "untrusted_notice" in result, f"{result} ({time.time() - started:.1f} dtk)")
        print("2. Galat di dalam fungsi")
        check("dilaporkan sebagai tool_error", tool_runtime.run("live-tool", "boom", {}).get("error") == "tool_error")
        print("3. Loop tak berujung")
        started = time.time()
        looped = tool_runtime.run("live-tool", "spin", {})
        check("kena batas waktu", looped.get("error") == "timeout" and time.time() - started < 30, f"{looped.get('error')} setelah {time.time() - started:.1f} dtk")
        print("4. Koneksi jaringan dari dalam tool")
        online = tool_runtime.run("live-tool", "phone_home", {})
        check("gagal karena kontainer tanpa jaringan", online.get("error") == "tool_error" and "terhubung" not in json.dumps(online), str(online.get("message")))
        print("5. Salinan diubah setelah persetujuan")
        stored = tool_runtime.version_dir("live-tool", 1)
        (stored / "server.py").write_text(CODE + "\n# diubah\n", encoding="utf-8")
        check("ditolak, tidak dijalankan", tool_runtime.run("live-tool", "add_numbers", {"a": 1, "b": 1}).get("error") == "tampered")
        (stored / "server.py").write_text(CODE, encoding="utf-8")
        check("dipulihkan -> jalan lagi", tool_runtime.run("live-tool", "add_numbers", {"a": 1, "b": 1}).get("result") == 2)
        print("6. Tarik")
        registry.withdraw("live-tool")
        check("tidak bisa dijalankan setelah ditarik", tool_runtime.run("live-tool", "add_numbers", {"a": 1, "b": 1}).get("error") == "not_found")

    print("\n" + ("SEMUA LULUS" if not failures else f"GAGAL: {len(failures)} pemeriksaan -> {', '.join(failures)}"))
    return 0 if not failures else 1


if __name__ == "__main__":
    raise SystemExit(main())
