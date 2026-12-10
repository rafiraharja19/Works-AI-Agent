"""Pembanding versi dan pagar jaringan di run_offline_tests.py (fixture, bukan paket/jaringan sungguhan).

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
import json, socket
import run_offline_tests as r

versions = {"fastapi": "0.1", "markdown": "3.9.0", "google-genai": "2.28.0", "python-multipart": "0.0.9"}
lines = ["fastapi", "# komentar", "", "markdown==3.10.3", "google-genai>=3.2  # inline", "python-multipart", "mcp", "-r other.txt"]
out = {"problems": r.check_requirements(lines, versions.get)}

guard = r.NetworkGuard()
errors = []
with guard.active():
    for target in (("93.184.216.34", 80), ("127.0.0.1", 9)):
        try:
            socket.create_connection(target, timeout=0.2)
        except OSError as error:
            errors.append(str(error))
out["blocked"] = guard.blocked_connections
out["attempts"] = sorted(guard.attempts)
out["errors"] = errors
print(json.dumps(out))
"""


class RunOfflineGuardTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        done = subprocess.run([sys.executable, "-c", _PROBE], cwd=_DIR, capture_output=True, text=True, timeout=60)
        assert done.returncode == 0, done.stderr
        cls.out = json.loads(done.stdout.strip().splitlines()[-1])

    def test_version_comparator(self) -> None:
        problems = self.out["problems"]
        self.assertEqual(len(problems), 3, problems)
        self.assertIn("paket markdown terpasang 3.9.0, butuh ==3.10.3", problems)
        self.assertIn("paket google-genai terpasang 2.28.0, butuh >=3.2", problems)
        self.assertIn("paket mcp tidak terpasang", problems[2])

    def test_network_guard_counts_callers(self) -> None:
        self.assertEqual(self.out["blocked"], 1)
        self.assertEqual(len(self.out["attempts"]), 2)
        self.assertTrue(any("(via proksi mati)" in a for a in self.out["attempts"]), self.out["attempts"])
        self.assertTrue(any("-> 93.184.216.34" in a for a in self.out["attempts"]), self.out["attempts"])
        self.assertTrue(any("pemanggil:" in e for e in self.out["errors"]), self.out["errors"])


if __name__ == "__main__":
    unittest.main()
