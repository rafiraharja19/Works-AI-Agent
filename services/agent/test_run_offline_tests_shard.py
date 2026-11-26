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
import json
from pathlib import Path
import run_offline_tests as r
paths = sorted(Path(r.__file__).resolve().parent.glob("test_*.py"))
out = {"total": [p.name for p in paths], "shards": {}}
for count in (1, 2, 3, 7):
    out["shards"][str(count)] = [[p.name for p in r.select_shard(paths, (i, count))] for i in range(1, count + 1)]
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

    def test_shards_are_balanced_by_count(self) -> None:
        sizes = [len(shard) for shard in self.data["shards"]["2"]]
        self.assertLessEqual(max(sizes) - min(sizes), 1)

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
