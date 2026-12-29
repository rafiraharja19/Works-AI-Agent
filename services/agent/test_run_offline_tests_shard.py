"""Logika `--shard I/N` di run_offline_tests.py: gabungan shard = suite penuh, tanpa irisan.

run_offline_tests.py menimpa os.environ dan membuat folder data sementara saat diimpor, jadi dimuat di subproses.
"""

from __future__ import annotations

import json
import subprocess
import sys
import unittest
from pathlib import Path

_DIR = Path(__file__).resolve().parent
_PROBE = """
import contextlib
import io
import json
from pathlib import Path
import run_offline_tests as r
paths = sorted(Path(r.__file__).resolve().parent.glob("test_*.py"))
out = {"total": [p.name for p in paths], "shards": {}}
for count in (1, 2, 3, 7):
    out["shards"][str(count)] = [[p.name for p in r.select_shard(paths, (i, count))] for i in range(1, count + 1)]
known = r.load_durations()
out["durations"] = {p.name: known[p.name] for p in paths if p.name in known}
fake = [Path("test_a.py"), Path("test_b.py"), Path("test_c.py")]
buf = io.StringIO()
with contextlib.redirect_stderr(buf):
    out["fallback"] = [[p.name for p in r.select_shard(fake, (i, 2), {"test_a.py": 10.0, "test_b.py": 4.0})] for i in (1, 2)]
out["fallback_warn"] = buf.getvalue()
with contextlib.redirect_stderr(buf):
    r.select_shard(fake + [Path("test_d.py")], (1, 2), {"test_a.py": 10.0, "test_b.py": 1.0, "test_c.py": 1.0})
out["mean_warn"] = buf.getvalue()
out["log"] = r.parse_durations("backend (shard 1/4)\\tx\\t2026Z MODUL_DURASI 83.84 test_a.py\\nMODUL_TERLAMBAT 9.00 test_b.py\\n")
out["parsed"] = list(r.parse_shard("2/3"))
bad = {}
for value in ("0/2", "3/2", "1/0", "-1/2", "a/b", "1", "1/2/3", ""):
    try:
        r.parse_shard(value)
        bad[value] = False
    except Exception as error:
        bad[value] = type(error).__name__
out["bad"] = bad
print(json.dumps(out))
"""


def _probe() -> dict:
    result = subprocess.run(
        [sys.executable, "-I", "-c", f"import sys; sys.path.insert(0, {str(_DIR)!r})\n{_PROBE}"],
        capture_output=True, text=True, encoding="utf-8", timeout=60,
    )
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout.strip().splitlines()[-1])


class ShardTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.data = _probe()

    def test_union_equals_full_without_overlap(self) -> None:
        total = self.data["total"]
        self.assertGreater(len(total), 100)
        for count, shards in self.data["shards"].items():
            merged = [name for shard in shards for name in shard]
            self.assertEqual(sorted(merged), total, f"N={count}: ada modul hilang atau ganda")
            self.assertEqual(len(merged), len(set(merged)))

    def test_single_shard_equals_unsharded(self) -> None:
        self.assertEqual(self.data["shards"]["1"], [self.data["total"]])

    def test_shards_are_balanced_by_duration(self) -> None:
        # Greedy (modul terberat ke shard teringan): selisih total dua shard <= durasi modul terberat.
        durations = self.data["durations"]
        for count, shards in self.data["shards"].items():
            if count == "1":
                continue
            totals = [sum(durations.get(name, 0.0) for name in shard) for shard in shards]
            self.assertLessEqual(max(totals) - min(totals), max(durations.values()) + 1e-6, f"N={count}")

    def test_fallback_for_module_without_duration(self) -> None:
        # test_c.py tanpa durasi memakai median {10, 4} = 7; greedy: a(10)->1, c(7)->2, b(4)->2.
        self.assertEqual(self.data["fallback"], [["test_a.py"], ["test_b.py", "test_c.py"]])
        self.assertIn("test_c.py", self.data["fallback_warn"])

    def test_missing_duration_uses_mean_not_median(self) -> None:
        self.assertIn("rata-rata 4.00s", self.data["mean_warn"])

    def test_durations_read_from_ci_log(self) -> None:
        self.assertEqual(self.data["log"], {"test_a.py": 83.84})

    def test_parse_valid(self) -> None:
        self.assertEqual(self.data["parsed"], [2, 3])

    def test_parse_invalid_rejected(self) -> None:
        for value, outcome in self.data["bad"].items():
            self.assertEqual(outcome, "ArgumentTypeError", f"{value!r} harus ditolak")

    def test_cli_rejects_bad_shard(self) -> None:
        result = subprocess.run(
            [sys.executable, "-I", str(_DIR / "run_offline_tests.py"), "--shard", "3/2"],
            capture_output=True, text=True, encoding="utf-8", timeout=60,
        )
        self.assertEqual(result.returncode, 2)
        self.assertIn("1 <= I <= N", result.stderr)


if __name__ == "__main__":
    unittest.main()
