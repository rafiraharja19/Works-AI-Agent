"""Fase 21.2 (AB-08-08): keluaran penilai/fixer tidak membawa nilai rahasia yang terkutip dari kode kandidat."""

import json
import unittest

from supervisor import fixer_runner, judge_runner

KEY = "gsk_" + "a" * 40


def cli(**fields):
    return json.dumps({"terminal_reason": "completed", "is_error": False, **fields}).encode()


class RedactionTests(unittest.TestCase):
    def test_judge_reasons_and_bugs_are_scrubbed(self):
        out = judge_runner.parse_output(cli(structured_output={"verdict": "gagal", "reasons": [f"kode memuat {KEY}"], "bugs_found": [f"token={KEY}"], "injection_detected": False}), 0)
        self.assertNotIn(KEY, json.dumps(out.reasons + out.bugs_found))

    def test_judge_cli_error_is_scrubbed(self):
        out = judge_runner.parse_output(json.dumps({"is_error": True, "result": f"gagal membaca {KEY}"}).encode(), 1)
        self.assertNotIn(KEY, out.error)

    def test_fixer_summary_and_error_are_scrubbed(self):
        done = fixer_runner.parse_fix_output(cli(structured_output={"unfixable": False, "summary": f"mengganti {KEY}", "changed_files": []}), 0)
        self.assertNotIn(KEY, done.summary)
        failed = fixer_runner.parse_fix_output(json.dumps({"is_error": True, "result": KEY}).encode(), 1)
        self.assertNotIn(KEY, failed.error)


if __name__ == "__main__":
    unittest.main()
