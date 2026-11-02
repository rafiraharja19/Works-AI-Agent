"""14b.B4e: giliran yang berhenti di tengah (galat, Stop) menyimpan teks parsial dan aktivitas tool dengan final_status."""

import asyncio
import unittest

from test_conversation_status import run_chat


def _failing_stream(**kwargs):
    yield "Sebagian jawaban. "
    yield ("__tool_call__", "run_shell", {"command": "ls"}, "t1")
    raise RuntimeError("model putus")


def _cancelled_stream(**kwargs):
    yield "Setengah jalan"
    raise asyncio.CancelledError()


def _silent_failure(**kwargs):
    raise RuntimeError("langsung gagal")
    yield  # pragma: no cover


class PartialTurnTests(unittest.TestCase):
    def test_failure_saves_partial_text_activity_and_status(self):
        saved = []
        frames, _ = run_chat(_failing_stream, insert=lambda **kw: saved.append(kw) or {"id": "m-2"})
        self.assertEqual(frames[-1]["type"], "error")
        partial = [kw for kw in saved if kw.get("role") == "assistant"]
        self.assertEqual(len(partial), 1)
        self.assertIn("Sebagian jawaban.", partial[0]["content"])
        self.assertEqual((partial[0]["usage"]["final_status"], partial[0]["usage"]["error_code"]), ("failed", "RuntimeError"))
        self.assertEqual(partial[0]["tool_activity"][0]["status"], "error")  # panggilan yang menggantung ditutup

    def test_stop_saves_partial_as_stopped(self):
        saved = []
        with self.assertRaises(asyncio.CancelledError):
            run_chat(_cancelled_stream, insert=lambda **kw: saved.append(kw) or {"id": "m-3"})
        partial = [kw for kw in saved if kw.get("role") == "assistant"]
        self.assertEqual(len(partial), 1)
        self.assertEqual(partial[0]["usage"]["final_status"], "stopped")
        self.assertEqual(partial[0]["content"], "Setengah jalan")

    def test_nothing_to_show_saves_nothing(self):
        saved = []
        run_chat(_silent_failure, insert=lambda **kw: saved.append(kw) or {"id": "m-4"})
        self.assertEqual([kw for kw in saved if kw.get("role") == "assistant"], [])

    def test_incognito_never_saves(self):
        saved = []
        run_chat(_failing_stream, incognito=True, insert=lambda **kw: saved.append(kw) or {"id": "m-5"})
        self.assertEqual(saved, [])


if __name__ == "__main__":
    unittest.main()
