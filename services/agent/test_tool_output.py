"""14c-2 (AS-39): output tool mengalir. Urutan dan ukuran frame, batas total, Stop, dan penyaluran ke frame SSE."""

import sys
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

import executor
import run_context
import tool_output
from chat_pipeline.finalize import ResponseFinalizer
from response_telemetry import ResponseTelemetry
from tool_activity import ActivityTracker


def run_python(code: str, **kwargs):
    """Jalankan ``code`` lewat HostExecutor; kembalikan (hasil, daftar (stream, teks, waktu) yang dialirkan)."""
    frames: list[tuple[str, str, float]] = []

    def work():
        tool_output._sink.set(lambda stream, text: frames.append((stream, text, time.monotonic())))
        with mock.patch.object(executor, "_shell_argv", lambda _command: [sys.executable, "-u", "-c", code]):
            return executor.HostExecutor().run("ignored", Path("."), **kwargs)

    box: dict = {}
    thread = threading.Thread(target=lambda: box.update(result=work()))
    thread.start()
    thread.join(30)
    return box["result"], frames


class SplitTests(unittest.TestCase):
    def test_parts_respect_byte_limit_and_characters(self):
        text = "é" * 10  # 2 byte per karakter
        parts = tool_output.split_text(text, 5)
        self.assertEqual("".join(parts), text)
        self.assertTrue(all(len(p.encode("utf-8")) <= 5 for p in parts))
        self.assertEqual(tool_output.split_text("", 8), [])
        self.assertEqual("".join(tool_output.split_text("x" * 20000)), "x" * 20000)
        self.assertTrue(all(len(p) <= tool_output.MAX_FRAME_BYTES for p in tool_output.split_text("x" * 20000)))


class CoalescerTests(unittest.TestCase):
    def test_merges_same_stream_in_order_and_splits(self):
        out: list = []
        c = tool_output.Coalescer(1 << 20, lambda s, t: out.append((s, t)))
        c.add("stdout", "a")
        c.add("stdout", "b")
        c.add("stderr", "e")
        c.add("stdout", "c")
        c.flush()
        self.assertEqual(out, [("stdout", "ab"), ("stderr", "e"), ("stdout", "c")])
        out.clear()
        c.add("stdout", "x" * (tool_output.MAX_FRAME_BYTES * 2 + 1))
        c.flush()
        self.assertEqual([len(t) for _, t in out], [tool_output.MAX_FRAME_BYTES, tool_output.MAX_FRAME_BYTES, 1])

    def test_budget_caps_streamed_total_per_stream(self):
        out: list = []
        c = tool_output.Coalescer(10, lambda s, t: out.append((s, t)))
        c.add("stdout", "x" * 8)
        c.flush()
        c.add("stdout", "y" * 8)  # 8 + 8 > 10: tidak dialirkan lagi
        c.add("stderr", "z" * 8)  # stream lain punya anggaran sendiri
        c.flush()
        self.assertEqual(out, [("stdout", "x" * 8), ("stderr", "z" * 8)])


class HostStreamTests(unittest.TestCase):
    def test_long_running_output_arrives_in_steps_and_result_is_intact(self):
        code = "import time,sys\nfor i in range(4):\n    print('line', i); time.sleep(0.3)\nsys.stderr.write('oops\\n')"
        result, frames = run_python(code)
        self.assertEqual(result.exit_code, 0)
        self.assertEqual(result.stdout.split(), ["line", "0", "line", "1", "line", "2", "line", "3"])
        out = [f for f in frames if f[0] == "stdout"]
        self.assertGreaterEqual(len(out), 3)  # bertahap, bukan sekaligus di akhir
        self.assertGreater(out[-1][2] - out[0][2], 0.5)
        self.assertEqual("".join(t for s, t, _ in out), result.stdout)
        self.assertEqual("".join(t for s, t, _ in frames if s == "stderr").strip(), "oops")
        self.assertTrue(all(len(t.encode("utf-8")) <= tool_output.MAX_FRAME_BYTES for _, t, _ in frames))

    def test_total_limit_unchanged_and_stream_stops_at_budget(self):
        result, frames = run_python("print('x' * 50000)", max_output=1000)
        self.assertTrue(result.truncated)
        self.assertIn(executor.TRUNCATION_MARKER, result.stdout)
        self.assertLessEqual(sum(len(t.encode()) for _, t, _ in frames), 1000)

    def test_multibyte_split_across_reads_is_not_corrupted(self):
        result, frames = run_python("import sys,time\nb='é'.encode()\nsys.stdout.buffer.write(b[:1]); sys.stdout.buffer.flush(); time.sleep(0.2); sys.stdout.buffer.write(b[1:])")
        self.assertEqual(result.stdout, "é")
        self.assertEqual("".join(t for _, t, _ in frames), "é")

    def test_stop_kills_process_and_readers_end_cleanly(self):
        cancel = threading.Event()
        threading.Timer(0.6, cancel.set).start()
        started = time.monotonic()
        with mock.patch.object(run_context, "current", lambda: run_context.RunContext(cancel_event=cancel)):
            result, frames = run_python("import time\nprint('start', flush=True)\ntime.sleep(60)")
        self.assertTrue(result.cancelled)
        self.assertIsNone(result.exit_code)
        self.assertLess(time.monotonic() - started, 10)
        self.assertIn("start", "".join(t for _, t, _ in frames))
        self.assertFalse([t for t in threading.enumerate() if t.name in ("exec-stdout", "exec-stderr") and t.is_alive()])

    def test_timeout_still_applies(self):
        result, _ = run_python("import time\ntime.sleep(60)", timeout=1)
        self.assertTrue(result.timed_out)


class CallTests(unittest.TestCase):
    def drain(self, gen):
        items = []
        try:
            while True:
                items.append(next(gen))
        except StopIteration as stop:
            return items, stop.value

    def test_streaming_tool_yields_items_then_returns_result(self):
        def fn(a):
            tool_output.emit("stdout", "one")
            tool_output.emit("stderr", "two")
            return {"ok": a}

        items, result = self.drain(tool_output.call("run_shell", "c1", fn, 7))
        self.assertEqual(items, [("__tool_output__", "c1", "stdout", "one"), ("__tool_output__", "c1", "stderr", "two")])
        self.assertEqual(result, {"ok": 7})

    def test_other_tools_run_directly_and_errors_propagate(self):
        items, result = self.drain(tool_output.call("read_file", "c1", lambda: "x"))
        self.assertEqual((items, result), ([], "x"))

        def boom():
            raise ValueError("bad")

        with self.assertRaises(ValueError):
            self.drain(tool_output.call("run_shell", "c1", boom))

    def test_mute_silences_the_call(self):
        def fn():
            tool_output.mute()
            tool_output.emit("stdout", "secret")
            return 1

        items, result = self.drain(tool_output.call("run_shell", "c1", fn))
        self.assertEqual((items, result), ([], 1))


class FrameTests(unittest.TestCase):
    def test_tracker_output_frame_only_while_running_and_redacts(self):
        tracker = ActivityTracker()
        self.assertIsNone(tracker.output("nope", "stdout", "x"))
        tracker.call("run_shell", {"command": "ping"}, "c1")
        frame = tracker.output("c1", "stdout", "Bearer sk-abcdefghijklmnopqrstuvwxyz123456 hi")
        self.assertEqual((frame["type"], frame["id"], frame["stream"]), ("tool_output", "c1", "stdout"))
        self.assertNotIn("sk-abcdefghijklmnop", frame["text"])
        tracker.result("c1", {"exit_code": 0}, 5)
        self.assertIsNone(tracker.output("c1", "stdout", "late"))

    def test_finalizer_turns_items_into_frames(self):
        fin = ResponseFinalizer(protocol_version=1, telemetry=ResponseTelemetry(), web_search_tool_names={"web_search"})
        list(fin.iter_accept_item(("__tool_call__", "run_shell", {"command": "ping"}, "c1")))
        frames = list(fin.iter_accept_item(("__tool_output__", "c1", "stdout", "reply\n")))
        self.assertEqual(frames, [{"type": "tool_output", "id": "c1", "stream": "stdout", "text": "reply\n"}])

if __name__ == "__main__":
    unittest.main()
