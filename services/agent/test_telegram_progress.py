"""14c-7a (AS-38): gelembung progres Telegram dengan transport palsu dan jam palsu (tanpa jaringan, tanpa menunggu nyata)."""

import asyncio
import json
import time
import unittest

import channel_progress as cp
import telegram_gateway as tg
from store import db
from store import remote as store
from test_telegram_gateway import OWNER, STRANGER, FakeClient, FakeLayer, frame, message


class FakeTime:
    """Jam palsu: ``sleep`` memajukan jam dan melepas event loop."""

    def __init__(self):
        self.now = 1000.0
        self.sleeps: list[float] = []

    def clock(self):
        return self.now

    async def sleep(self, seconds):
        self.sleeps.append(seconds)
        self.now += seconds
        await asyncio.sleep(0)


class BubbleClient(FakeClient):
    """Mencatat waktu tiap panggilan (jam palsu), id pesan berurutan, dan dapat menolak edit."""

    def __init__(self, fake_time):
        super().__init__()
        self.time = fake_time
        self.stamps: list[tuple[str, float]] = []
        self.fail_edit: list[str] = []

    async def call(self, method, **params):
        self.stamps.append((method, self.time.now))
        if method == "sendMessage" and params.get("disable_notification"):
            self.calls.append((method, params))
            return {"message_id": 77}
        if method == "editMessageText" and self.fail_edit:
            self.calls.append((method, params))
            raise tg.TelegramError(self.fail_edit.pop(0))
        return await super().call(method, **params)

    def at(self, method):
        return [stamp for name, stamp in self.stamps if name == method]


def tool(call_id, status, summary="Run command ls", **extra):
    return frame(type="tool_activity", id=call_id, kind="shell", summary=summary, status=status, **extra)


class StateTests(unittest.TestCase):
    def test_summary_shows_current_step_and_done_count(self):
        state = cp.ProgressState()
        self.assertEqual(cp.render(state, "summary"), "⏳ Working…\nThinking…")
        for payload in ({"type": "tool_activity", "id": "1", "summary": "Read a.txt", "status": "ok"}, {"type": "tool_activity", "id": "2", "summary": "Run command pytest", "status": "running"}):
            state.feed(payload)
        self.assertEqual(cp.render(state, "summary"), "⏳ Working…\nRun command pytest\n1 step done")

    def test_detail_lists_last_steps_output_tail_and_steer_note(self):
        state = cp.ProgressState()
        for index in range(8):
            state.feed({"type": "tool_activity", "id": str(index), "summary": f"Step {index}", "status": "ok", "duration_ms": 1500})
        state.feed({"type": "tool_activity", "id": "s", "kind": "steer", "summary": "note", "status": "ok"})
        state.feed({"type": "tool_activity", "id": "9", "summary": "Run command build", "status": "running"})
        state.feed({"type": "tool_output", "id": "9", "stream": "stdout", "text": "one\ntwo line\n\n"})
        lines = cp.render(state, "detail").split("\n")
        self.assertEqual(lines[0], "⏳ Working…")
        self.assertEqual(len(lines), 1 + cp.DETAIL_STEPS + 1)  # kepala + 6 langkah + ekor keluaran
        self.assertIn("↪ Note added", lines)
        self.assertEqual(lines[-2:], ["… Run command build", "   ↳ two line"])
        self.assertNotIn("Step 0", cp.render(state, "detail"))

    def test_waiting_and_retrying_change_the_header(self):
        state = cp.ProgressState()
        state.feed({"type": "tool_activity", "id": "1", "summary": "Write x", "status": "waiting_approval"})
        self.assertTrue(cp.render(state, "summary").startswith("⏸ Waiting for your approval"))
        state.feed({"type": "tool_activity", "id": "1", "summary": "Write x", "status": "ok"})
        state.feed({"type": "status", "stage": "retrying"})
        self.assertTrue(cp.render(state, "summary").startswith("↻ Retrying"))


class BubbleTests(unittest.IsolatedAsyncioTestCase):
    def make(self, fail_edit=None):
        self.time = FakeTime()
        self.log: list[tuple] = []

        async def send(text):
            self.log.append(("send", text, self.time.now))
            return 5

        async def edit(message_id, text):
            self.log.append(("edit", text, self.time.now))
            if fail_edit:
                raise tg.TelegramError(fail_edit.pop(0))

        async def delete(message_id):
            self.log.append(("delete", message_id, self.time.now))

        return cp.ProgressBubble(send, edit, delete, clock=self.time.clock, sleep=self.time.sleep)

    async def settle(self, bubble):
        while bubble._task is not None and not bubble._task.done():
            await asyncio.sleep(0)

    async def test_fast_updates_are_coalesced_and_never_exceed_one_edit_per_second(self):
        bubble = self.make()
        for index in range(50):  # 50 pembaruan dalam satu putaran event loop: digabung
            bubble.update(f"v{index}")
        await asyncio.sleep(0)
        for index in range(50, 100):  # dan 50 lagi saat pesan pertama baru terkirim: edit tertunda 1 detik
            bubble.update(f"v{index}")
        await self.settle(bubble)
        self.assertEqual([entry[:2] for entry in self.log], [("send", "v49"), ("edit", "v99")])
        self.assertGreaterEqual(self.log[1][2] - self.log[0][2], 1.0)

    async def test_identical_text_is_not_resent(self):
        bubble = self.make()
        bubble.update("same")
        await self.settle(bubble)
        bubble.update("same")
        await self.settle(bubble)
        self.assertEqual(len(self.log), 1)

    async def test_429_retry_after_is_honoured_and_failures_stop_the_bubble(self):
        bubble = self.make(fail_edit=["Too Many Requests: retry after 7"] * 3)
        bubble.update("a")
        await self.settle(bubble)
        bubble.update("b")
        await self.settle(bubble)
        edits = [entry for entry in self.log if entry[0] == "edit"]
        self.assertEqual(len(edits), 3)  # lalu menyerah
        self.assertTrue(all(b[2] - a[2] >= 7.0 for a, b in zip(edits, edits[1:])), edits)  # retry after 7 dihormati
        bubble.update("c")
        await self.settle(bubble)
        self.assertEqual(len([entry for entry in self.log if entry[0] == "edit"]), 3)

    async def test_close_deletes_the_bubble_and_falls_back_to_done(self):
        bubble = self.make()
        bubble.update("x")
        await self.settle(bubble)
        await bubble.close()
        self.assertEqual(self.log[-1][:2], ("delete", 5))
        bubble.update("late")  # sesudah ditutup tidak mengirim apa pun
        await asyncio.sleep(0)
        self.assertEqual(len(self.log), 2)

        async def boom(_):
            raise tg.TelegramError("cannot delete")

        other = self.make()
        other._delete = boom
        other.update("x")
        await self.settle(other)
        await other.close()
        self.assertEqual(self.log[-1][:2], ("edit", "Done."))


class YieldingLayer(FakeLayer):
    """Seperti jaringan asli: tiap frame tiba pada putaran event loop sendiri."""

    def subscribe(self, run_id, after=0):
        frames, gate = list(self.frames), self.gate

        async def stream():
            if gate is not None:
                await gate.wait()
            for item in frames:
                await asyncio.sleep(0)
                yield item

        return stream()


class GatewayProgressTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        store.limiter.reset()
        self.addCleanup(store.limiter.reset)
        store.update_settings({"telegram_allowed_ids": [OWNER]})
        self.time = FakeTime()
        self.client, self.layer = BubbleClient(self.time), YieldingLayer()
        self.gateway = tg.TelegramGateway(self.client, channel_layer=self.layer, clock=self.time.clock)
        self.gateway.sleep = self.time.sleep
        self.gateway.typing_interval = 4.0

    def level(self, value):
        store.update_settings({"telegram_progress": value})

    async def run_turn(self, frames, gate=False):
        self.layer.frames = frames
        await self.gateway.handle_update(message(OWNER, "kerjakan"))

    def methods(self):
        return [name for name, _ in self.client.calls]

    async def wait_until(self, predicate, timeout=5.0):
        deadline = time.monotonic() + timeout
        ticks = 0
        while not predicate() and time.monotonic() < deadline:
            ticks += 1
            await asyncio.sleep(0 if ticks < 50 else 0.001)

    async def test_default_is_summary_and_setting_validates(self):
        self.assertEqual(store.get_settings()["telegram_progress"], "detail")
        with self.assertRaises(ValueError):
            store.update_settings({"telegram_progress": "verbose"})

    async def test_off_keeps_the_old_behaviour_exactly(self):
        self.level("off")
        await self.run_turn([tool("1", "running"), tool("1", "ok"), frame(type="token", text="Selesai."), frame(type="done")])
        self.assertEqual(self.methods(), ["sendChatAction", "sendMessage"])  # satu typing, satu jawaban, tanpa gelembung
        self.assertEqual(self.client.texts(), ["Selesai."])

    async def test_summary_bubble_is_edited_in_place_then_deleted_before_the_answer(self):
        self.level("summary")
        await self.run_turn([tool("1", "running"), tool("1", "ok", duration_ms=900), tool("2", "running", summary="Run command pytest"), tool("2", "ok"), frame(type="token", text="Semua lulus."), frame(type="done")])
        methods = self.methods()
        self.assertEqual(methods.count("deleteMessage"), 1)
        self.assertEqual(methods[-1], "sendMessage")  # jawaban terakhir, sesudah gelembung dihapus
        self.assertLess(methods.index("deleteMessage"), len(methods) - 1)
        self.assertEqual(self.client.texts()[-1], "Semua lulus.")
        bubble_sends = [p for n, p in self.client.calls if n == "sendMessage" and p.get("disable_notification")]
        self.assertEqual(len(bubble_sends), 1)  # satu gelembung per giliran
        self.assertEqual(self.client.sent("deleteMessage")[0]["message_id"], 77)
        for p in self.client.sent("editMessageText"):
            self.assertEqual(p["message_id"], 77)

    async def test_edits_respect_the_rate_limit_on_a_long_turn(self):
        self.level("detail")
        frames = []
        for index in range(40):
            frames += [tool(str(index), "running", summary=f"Step {index}"), frame(type="tool_output", id=str(index), stream="stdout", text=f"line {index}"), tool(str(index), "ok")]
        await self.run_turn(frames + [frame(type="token", text="ok")])
        stamps = [stamp for name, stamp in self.client.stamps if name == "editMessageText"]
        self.assertGreater(len(stamps), 1)
        self.assertTrue(all(b - a >= 1.0 for a, b in zip(stamps, stamps[1:])), stamps)
        self.assertLess(len(stamps), 120)  # 120 frame digabung menjadi jauh lebih sedikit edit

    async def test_typing_is_refreshed_while_the_turn_runs(self):
        self.level("summary")
        gate = asyncio.Event()
        self.layer.gate = gate
        self.layer.frames = [frame(type="token", text="hai")]
        task = asyncio.ensure_future(self.gateway.handle_update(message(OWNER, "lama")))
        try:
            await self.wait_until(lambda: len(self.client.sent("sendChatAction")) >= 3)
            self.assertGreaterEqual(len(self.client.sent("sendChatAction")), 3)  # awal + pembaruan tiap 4 dtk (jam palsu)
        finally:
            gate.set()
            await task
        count = len(self.client.sent("sendChatAction"))
        for _ in range(10):
            await asyncio.sleep(0)
        self.assertEqual(len(self.client.sent("sendChatAction")), count)  # berhenti setelah giliran selesai

    async def test_error_in_the_middle_closes_the_bubble_and_reports_it(self):
        self.level("summary")
        await self.run_turn([tool("1", "running"), tool("1", "error", error_code="exit_1"), frame(type="error", message="Model gagal.")])
        self.assertEqual(self.client.texts()[-1], "Model gagal.")
        self.assertEqual(len(self.client.sent("deleteMessage")), 1)

    async def test_stop_closes_the_bubble_and_sends_the_status_message(self):
        self.level("summary")
        await self.run_turn([tool("1", "running"), frame(type="task_status", status="cancelled", message="The task was stopped.")])
        self.assertEqual(self.client.texts()[-1], "The task was stopped.")
        self.assertEqual(len(self.client.sent("deleteMessage")), 1)

    async def test_waiting_approval_shows_in_the_bubble_then_question_follows(self):
        self.level("detail")
        question = frame(type="ask_user_question", pending_id="p1", questions=[{"question": "Allow?", "options": [{"label": "Yes"}, {"label": "No"}]}])
        await self.run_turn([tool("1", "waiting_approval", summary="Write notes.md"), question])
        shown = [p["text"] for n, p in self.client.calls if n in ("sendMessage", "editMessageText") and "Waiting" in p.get("text", "")]
        self.assertTrue(shown)
        last = [p for n, p in self.client.calls if n == "sendMessage"][-1]
        self.assertIn("Allow?", last["text"])
        self.assertIn("inline_keyboard", last["reply_markup"])
        self.assertEqual(len(self.client.sent("deleteMessage")), 1)

    async def test_failed_delete_edits_the_bubble_to_done(self):
        self.level("summary")
        original = self.client.call

        async def flaky(method, **params):
            if method == "deleteMessage":
                self.client.calls.append((method, params))
                raise tg.TelegramError("message can't be deleted")
            return await original(method, **params)

        self.client.call = flaky
        await self.run_turn([tool("1", "running"), frame(type="token", text="ok")])
        self.assertEqual(self.client.sent("editMessageText")[-1]["text"], "Done.")

    async def test_unknown_sender_still_gets_nothing(self):
        self.level("detail")
        await self.gateway.handle_update(message(STRANGER, "halo"))
        self.assertEqual((self.client.calls, self.layer.received), ([], []))


if __name__ == "__main__":
    unittest.main()
