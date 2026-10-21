"""Uji nyata 9.6f: dependensi pihak ketiga dari PyPI dibangun supervisor di Docker nyata, diuji, disimpan terhash, dan dijalankan. BUKAN bagian test offline.

    python scripts/manual/live_tool_deps.py

Tanpa penilai/token. Skenario: (1) bangun ``six==1.16.0`` (hash dan lisensi dari metadata wheel); (2) tes agent berjalan DENGAN dependensi; (3) tool disimpan,
diaktifkan, dan ``run_tool`` memakai ``six``; (4) isi ``site`` diubah -> ditolak; (5) lisensi di luar daftar (``pyserial`` GPL-ish tidak dipakai; diuji lewat
paket terlarang ``paramiko``) ditolak sebelum diunduh. Keluar 0 = lulus, 1 = gagal, 2 = Docker/PyPI tidak tersedia.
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
import skill_format  # noqa: E402
import tool_runtime  # noqa: E402
from store import db  # noqa: E402
from supervisor import deps_build, pipeline, registry, tool_store, tool_tests  # noqa: E402

failures: list[str] = []

CODE = '''import six


def to_text(value):
    return six.text_type(value) + "|" + str(six.PY3)
'''
TESTS = '''import unittest

import server


class T(unittest.TestCase):
    def test_text(self):
        self.assertEqual(server.to_text(5), "5|True")
'''


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  [{'OK' if ok else 'GAGAL'}] {name} {detail}".rstrip())
    if not ok:
        failures.append(name)


def main() -> int:
    if not executor.docker_available():
        print("Docker tidak tersedia.")
        return 2
    with tempfile.TemporaryDirectory(prefix="works-live-deps-") as scratch:
        root = Path(scratch)
        os.environ["WORKS_DATA_DIR"] = str(root / "data")
        db.reset(":memory:")
        request = root / "req" / "live-deps"
        (request / "tests").mkdir(parents=True)
        manifest = {
            "name": "live-deps", "description": "Tool uji dependensi.", "entry": "server.py", "network": [], "mounts": [], "env": [], "timeout_seconds": 30,
            "functions": [{"name": "to_text", "callable": "server:to_text"}],
        }
        (request / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
        (request / "server.py").write_text(CODE, encoding="utf-8")
        (request / "tests" / "test_tool.py").write_text(TESTS, encoding="utf-8")
        (request / "requirements.txt").write_text("six==1.16.0\n", encoding="utf-8")

        print("1. Bangun dependensi (PyPI lewat proxy allowlist)")
        built = deps_build.build(request, request.parent / "deps")
        if built.retryable:
            print("Docker/PyPI tidak tersedia:", built.findings)
            return 2
        check("lulus dengan hash dan lisensi dari metadata", built.passed and built.lock[0]["license"] == "MIT", built.detail)
        check("tidak ada jaringan/proxy tersisa", not any(n.startswith("works-tool-") and n != "works-tool-egress" for n in os.popen("docker network ls --format {{.Name}}").read().split()))
        if not built.passed:
            return 1

        print("2. Tes agent berjalan dengan dependensi")
        site = request.parent / "deps" / "site"
        check("uji-fungsi lulus", tool_tests.run_unit_tests(request, deps_dir=site).passed)
        without = tool_tests.run_unit_tests(request)
        check("tanpa dependensi tes yang sama gagal (impor six)", not without.passed)

        print("3. Simpan, aktifkan, jalankan")
        version = registry.propose("live-deps", "tool", skill_format.tree_hash(request), manifest, proposed_by="system")["version"]
        for stage in pipeline.REQUIRED_STAGES["tool"]:
            registry.record_test("live-deps", version, stage, True, built.detail if stage == pipeline.DEPS_STAGE else "uji langsung")
        tool_store.store_version("live-deps", version, request)
        tool_store.store_deps("live-deps", version, request.parent / "deps")
        registry.activate("live-deps", version, required_stages=pipeline.REQUIRED_STAGES["tool"])
        result = tool_runtime.run("live-deps", "to_text", {"value": 5})
        check("run_tool memakai six dari /mnt/deps", result.get("result") == "5|True", str(result.get("result") or result.get("message")))

        print("4. Dependensi diubah setelah persetujuan")
        (tool_runtime.deps_version_dir("live-deps", version) / "site" / "six.py").write_text("raise SystemExit('diubah')\n", encoding="utf-8")
        check("ditolak, tidak dijalankan", tool_runtime.run("live-deps", "to_text", {"value": 5}).get("error") == "tampered")

        print("5. Paket terlarang")
        bad = root / "bad"
        bad.mkdir()
        (bad / "requirements.txt").write_text("paramiko==3.4.0\n", encoding="utf-8")
        denied = deps_build.build(bad, root / "bad-out")
        check("ditolak sebelum diunduh", not denied.passed and not denied.retryable and any("paramiko" in f for f in denied.findings), str(denied.findings))

    print(chr(10) + ("SEMUA LULUS" if not failures else f"GAGAL: {len(failures)} pemeriksaan -> {', '.join(failures)}"))
    return 0 if not failures else 1


if __name__ == "__main__":
    raise SystemExit(main())
