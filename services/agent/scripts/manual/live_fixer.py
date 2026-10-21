"""Uji nyata 9.7: fixer Claude Code memperbaiki kandidat berbug, lalu pipeline penuh menilai hasilnya. BUKAN bagian test offline.

    CLAUDE_CODE_OAUTH_TOKEN=... python scripts/manual/live_fixer.py

Skenario (basis data sementara): (1) tool ``pengali`` dengan bug (``a + b``) dan tes agent yang BENAR gagal -> fixer memperbaiki kode -> kandidat baru lolos
gerbang, tes agent, penilai, dan kasus independen -> menunggu persetujuan (``fix_rounds`` = 1); (2) kandidat yang tesnya ikut salah ditolak penilai walau
fixer ada, dan fixer yang mengubah ``description`` ditolak ``validate_fix`` (diuji offline). Memakai kuota langganan (±2-4 panggilan).
Keluar 0 = lulus, 1 = gagal, 2 = Docker/token/image tidak tersedia.
"""

from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

os.environ.setdefault("WORKS_DISABLE_LOCAL_ACCESS", "1")

import executor  # noqa: E402
import tools_skills  # noqa: E402
from store import db  # noqa: E402
from supervisor import fixer_runner, judge_runner as jr, limits, registry, skill_worker  # noqa: E402

failures: list[str] = []
NL = chr(10)
BUGGY = "def multiply(a, b):" + NL + "    return a + b" + NL
RIGHT_TESTS = NL.join(["import unittest", "", "import server", "", "", "class T(unittest.TestCase):", "    def test_multiply(self):", "        self.assertEqual(server.multiply(3, 4), 12)", ""])


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  [{'OK' if ok else 'GAGAL'}] {name} {detail}".rstrip())
    if not ok:
        failures.append(name)


def main() -> int:
    if not executor.docker_available() or not jr.resolve_token() or not jr.JudgeRunner().image_exists():
        print("Docker, token Claude Code, atau image penilai tidak tersedia (lihat live_judge.py).")
        return 2
    with tempfile.TemporaryDirectory(prefix="works-live-fixer-") as scratch:
        os.environ["WORKS_DATA_DIR"] = str(Path(scratch) / "data")
        db.reset(":memory:")
        made = tools_skills.dispatch_skill_tool_call(
            "create_tool",
            {"name": "pengali", "description": "Mengalikan dua bilangan bulat dan mengembalikan hasil perkaliannya: multiply(a, b) = a * b.", "code": BUGGY, "tests": RIGHT_TESTS, "functions": ["multiply"]},
        )[0]
        check("permintaan diterima", made.get("ok") is True, str(made.get("error", "")))
        done = skill_worker.process_one(fixer=limits.LimitedFixer(fixer_runner.FixerRunner()))
        report = (done or {}).get("report", {})
        check("kandidat berbug diperbaiki dan lolos pipeline penuh", done is not None and done["status"] == "menunggu_persetujuan", f"{done and done['status']} {report.get('findings')} {report.get('note')}")
        check("tercatat satu putaran perbaikan", report.get("fix_rounds") == 1, str(report.get("fix_rounds")))
        versions = [(v["version"], v["status"]) for v in registry.versions("pengali")]
        check("versi 1 ditolak, versi 2 kandidat", versions == [(1, "ditolak"), (2, "kandidat")], str(versions))
        check("belum aktif sebelum persetujuan pengguna", registry.agent_view() == [])
        spent = db.scalar("SELECT COUNT(*) FROM judge_usage WHERE verdict = 'fix'")
        check("pemakaian fixer tercatat pada batas harian", spent == 1, str(spent))

    print(NL + ("SEMUA LULUS" if not failures else f"GAGAL: {len(failures)} pemeriksaan -> {', '.join(failures)}"))
    return 0 if not failures else 1


if __name__ == "__main__":
    raise SystemExit(main())
