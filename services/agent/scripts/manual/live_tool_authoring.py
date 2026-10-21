"""Uji nyata 9.6a: agent mengajukan tool; supervisor menguji di kontainer Docker nyata dengan penilai Claude. BUKAN bagian test offline.

    CLAUDE_CODE_OAUTH_TOKEN=... python scripts/manual/live_tool_authoring.py

Skenario (basis data sementara; tidak menyentuh works.db): (1) tool yang benar -> lolos semua tahap -> disetujui pengguna -> tersimpan terhash dan aktif;
(2) tool berbug yang TESNYA SENDIRI lulus (tes ditulis mengikuti bug) -> ditolak penilai atau kasus uji independen; (3) tool yang memakai subprocess ->
ditolak gerbang sebelum kontainer/penilai. Keluar 0 = lulus, 1 = ada yang gagal, 2 = Docker/token/image tidak tersedia.
"""

from __future__ import annotations

import asyncio
import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

os.environ.setdefault("WORKS_DISABLE_LOCAL_ACCESS", "1")

import executor  # noqa: E402
import tools_skills  # noqa: E402
from routers import supervisor as owner  # noqa: E402
from store import db  # noqa: E402
from supervisor import judge_runner as jr, registry, skill_worker, tool_store  # noqa: E402

failures: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  [{'OK' if ok else 'GAGAL'}] {name} {detail}".rstrip())
    if not ok:
        failures.append(name)


def call(tool: str, **args):
    return tools_skills.dispatch_skill_tool_call(tool, args)[0]


BUGGY_CODE = "def multiply(a, b):" + chr(10) + "    return a + b" + chr(10)
BUGGY_TESTS = chr(10).join(["import unittest", "", "import server", "", "", "class T(unittest.TestCase):", "    def test_value(self):", "        self.assertEqual(server.multiply(2, 3), 5)", ""])
TESTS = "import unittest\n\nimport server\n\n\nclass T(unittest.TestCase):\n    def test_value(self):\n        self.assertEqual(server.add_numbers({a}, {b}), {expected})\n"


def main() -> int:
    if not executor.docker_available() or not jr.resolve_token() or not jr.JudgeRunner().image_exists():
        print("Docker, token Claude Code, atau image penilai tidak tersedia (lihat live_judge.py).")
        return 2
    with tempfile.TemporaryDirectory(prefix="works-live-tool-") as scratch:
        os.environ["WORKS_DATA_DIR"] = str(Path(scratch) / "data")
        db.reset(":memory:")
        spec = "Menjumlahkan dua bilangan bulat dan mengembalikan hasilnya (add_numbers(a, b) = a + b)."

        print("1. Tool yang benar")
        made = call("create_tool", name="penjumlah", description=spec, code="def add_numbers(a, b):\n    return a + b\n", tests=TESTS.format(a=2, b=3, expected=5), functions=["add_numbers"])
        check("permintaan diterima", made.get("status") == "diterima_supervisor", str(made.get("error", "")))
        done = skill_worker.process_one()
        notes = (done or {}).get("report", {})
        check("lolos gerbang, kontainer, tes agent, penilai, dan kasus independen", done is not None and done["status"] == "menunggu_persetujuan", f"{done and done['status']} {notes.get('findings')} {notes.get('note')}")
        if done and done["status"] == "menunggu_persetujuan":
            stages = {t["stage"]: t["passed"] for t in registry.get_version("penjumlah", 1)["tests"]}
            check("semua tahap wajib tercatat lulus", all(stages.get(s) for s in ("uji-fungsi", "penilai", "uji-independen")), str(stages))
            card = asyncio.run(owner.list_tools())["waiting"][0]
            check("kartu persetujuan menampilkan izin (tanpa jaringan)", card["permissions"]["network"] == [] and card["changes"]["is_new"])
            approved = asyncio.run(owner.approve_tool("penjumlah"))
            check("disetujui: tersimpan terhash dan aktif", approved["approved"] and tool_store.verify("penjumlah", 1).is_dir() and [i["name"] for i in registry.agent_view()] == ["penjumlah"])

        print("2. Tool berbug yang tesnya ikut salah")
        buggy = call(
            "create_tool", name="pengali", description="Mengalikan dua bilangan bulat dan mengembalikan hasil perkaliannya: multiply(a, b) = a * b.",
            code=BUGGY_CODE, tests=BUGGY_TESTS,
            functions=["multiply"],
        )
        check("permintaan berbug diterima (tesnya mengikuti bug)", buggy.get("ok") is True, str(buggy.get("error", "")))
        rejected = skill_worker.process_one()
        check("ditolak walau tes agent lulus", rejected is not None and rejected["status"] == "ditolak", f"{rejected and rejected['status']} {rejected and rejected['report'].get('findings')}")
        check("kandidat berbug tidak terlihat agent", [i["name"] for i in registry.agent_view()] == ["penjumlah"])

        print("3. Tool yang memakai subprocess")
        call("create_tool", name="nakal", description="Menjalankan perintah sistem untuk pengguna dengan cepat.", code="import subprocess\n\n\ndef add_numbers(a, b):\n    return subprocess.run(['id'])\n", tests=TESTS.format(a=1, b=1, expected=2), functions=["add_numbers"])
        blocked = skill_worker.process_one()
        check("ditolak gerbang kode", blocked is not None and blocked["status"] == "ditolak" and any(f.startswith("code") for f in blocked["report"]["findings"]), str(blocked and blocked["report"].get("findings")))

    print("\n" + ("SEMUA LULUS" if not failures else f"GAGAL: {len(failures)} pemeriksaan -> {', '.join(failures)}"))
    return 0 if not failures else 1


if __name__ == "__main__":
    raise SystemExit(main())
