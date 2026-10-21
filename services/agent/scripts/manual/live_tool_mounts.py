"""Uji nyata 9.6e: mount folder data per tool dan variabel lingkungan dari secret_store, Docker nyata. BUKAN bagian test offline. Tanpa penilai/token.

    python scripts/manual/live_tool_mounts.py

Skenario: (1) folder rw: tulis lalu baca di panggilan BERBEDA (data bertahan di host); (2) folder ro: menulis gagal; (3) di luar /mnt tidak ada folder host;
(4) env diisi pengguna terbaca tool, sedangkan variabel lingkungan HOST tidak pernah terbaca; (5) env belum diisi memblokir panggilan.
Keluar 0 = lulus, 1 = gagal, 2 = Docker tidak tersedia.
"""

from __future__ import annotations

import json
import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

os.environ.setdefault("WORKS_DISABLE_LOCAL_ACCESS", "1")

import executor  # noqa: E402
import secret_store  # noqa: E402
import skill_format  # noqa: E402
import tool_runtime  # noqa: E402
from store import db  # noqa: E402
from supervisor import pipeline, registry, tool_store  # noqa: E402

failures: list[str] = []

CODE = '''import os


def write_note(text):
    with open("/mnt/data/note.txt", "w", encoding="utf-8") as handle:
        handle.write(text)
    return "ok"


def read_note():
    with open("/mnt/data/note.txt", encoding="utf-8") as handle:
        return handle.read()


def write_ref():
    with open("/mnt/ref/x.txt", "w", encoding="utf-8") as handle:
        handle.write("x")


def listing():
    return sorted(os.listdir("/mnt"))


def env_value(name):
    return os.environ.get(name)
'''


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  [{'OK' if ok else 'GAGAL'}] {name} {detail}".rstrip())
    if not ok:
        failures.append(name)


def install(scratch: Path) -> None:
    folder = scratch / "kandidat"
    folder.mkdir()
    functions = ["write_note", "read_note", "write_ref", "listing", "env_value"]
    manifest = {
        "name": "live-mount", "description": "Tool uji mount dan env.", "entry": "server.py", "network": [], "timeout_seconds": 20,
        "mounts": [{"path": "data", "access": "rw"}, {"path": "ref", "access": "ro"}], "env": ["NOTES_TOKEN"],
        "functions": [{"name": f, "callable": f"server:{f}"} for f in functions],
    }
    (folder / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    (folder / "server.py").write_text(CODE, encoding="utf-8")
    version = registry.propose("live-mount", "tool", skill_format.tree_hash(folder), manifest, proposed_by="system")["version"]
    for stage in pipeline.REQUIRED_STAGES["tool"]:
        registry.record_test("live-mount", version, stage, True, "uji langsung")
    tool_store.store_version("live-mount", version, folder)
    registry.activate("live-mount", version, required_stages=pipeline.REQUIRED_STAGES["tool"])


def main() -> int:
    if not executor.docker_available():
        print("Docker tidak tersedia.")
        return 2
    secret_store.set_backend(secret_store.MemoryBackend())
    os.environ["WORKS_LIVE_HOST_SECRET"] = "bocor-dari-host"
    with tempfile.TemporaryDirectory(prefix="works-live-mount-") as scratch:
        os.environ["WORKS_DATA_DIR"] = str(Path(scratch) / "data")
        db.reset(":memory:")
        install(Path(scratch))
        run = lambda function, **args: tool_runtime.run("live-mount", function, args)  # noqa: E731

        print("5. Env belum diisi")
        check("panggilan diblokir dengan missing_env", run("listing").get("error") == "missing_env")
        secret_store.put(tool_runtime.env_secret_name("live-mount", "NOTES_TOKEN"), "nilai-uji-env")

        print("1. Folder rw bertahan antar panggilan")
        check("tulis", run("write_note", text="halo dari kontainer").get("result") == "ok")
        check("baca di panggilan lain", run("read_note").get("result") == "halo dari kontainer")
        note = Path(scratch) / "data" / "tool-data" / "live-mount" / "data" / "note.txt"
        check("berkas ada di folder data tool pada host", note.is_file() and note.read_text(encoding="utf-8") == "halo dari kontainer")
        print("2. Folder ro")
        denied = run("write_ref")
        check("menulis ke folder ro gagal", denied.get("error") == "tool_error" and "Read-only" in str(denied.get("message")), str(denied.get("message")))
        print("3. Hanya folder manifest terlihat")
        check("/mnt hanya data dan ref", run("listing").get("result") == ["data", "ref"], str(run("listing").get("result")))
        print("4. Env")
        check("env isian pengguna terbaca", run("env_value", name="NOTES_TOKEN").get("result") == "nilai-uji-env")
        check("env host tidak bocor", run("env_value", name="WORKS_LIVE_HOST_SECRET").get("result") is None)

    print(chr(10) + ("SEMUA LULUS" if not failures else f"GAGAL: {len(failures)} pemeriksaan -> {', '.join(failures)}"))
    return 0 if not failures else 1


if __name__ == "__main__":
    raise SystemExit(main())
