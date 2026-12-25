"""14c-7b (AS-38): gelembung progres WhatsApp dengan sidecar palsu dan jam palsu (tanpa WhatsApp sungguhan, tanpa menunggu nyata)."""

import asyncio
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import secret_store
import whatsapp_gateway as wg
from store import db
from store import whatsapp as wa_store
from test_whatsapp import CHAT, OWNER, FakeRun, dm

CALL = {"type": "tool_activity", "id": "t1", "kind": "command", "summary": "Run npm test", "status": "running"}
DONE = {**CALL, "status": "ok", "duration_ms": 1200}


class FakeTime:
    def __init__(self):
        self.now = 1000.0

    def clock(self):
        return self.now

    async def sleep(self, seconds):
        self.now += seconds
        await asyncio.sleep(0)


class AckSidecar:
    """Membalas ``send`` ber-``req`` dengan ``sent`` seperti sidecar asli; mencatat jam tiap perintah."""

    def __init__(self, timing):
        self.timing, self.log, self.gateway, self.fail_cmds = timing, [], None, set()

    async def send(self, payload):
        self.log.append((self.timing.now, payload))
        if payload["cmd"] in self.fail_cmds:
            raise RuntimeError("boom")
        if payload.get("req"):
            number = len(self.log)
            asyncio.get_running_loop().call_soon(lambda: asyncio.ensure_future(self.gateway.handle_event({"type": "sent", "req": payload["req"], "id": f"wa{number}"})))

    def cmds(self, name):
        return [p for _, p in self.log if p["cmd"] == name]

    def flow(self):
        return [p["cmd"] for _, p in self.log if p["cmd"] in ("send", "revoke")]


class PacedLayer:
    """Memutar frame dengan jeda kecil nyata supaya flusher gelembung sempat jalan; ``bump`` memajukan jam palsu di antara frame."""

    def __init__(self, frames, timing, bump=0.0, hold=None):
        self.frames, self.timing, self.bump, self.hold, self.calls, self.stopped = frames, timing, bump, hold, [], []

    async def receive_message(self, principal, text, **kwargs):
        self.calls.append(text)
        return FakeRun()

    async def subscribe(self, run_id, after=0):
        for frame in self.frames:
            self.timing.now += self.bump
            yield "data: " + json.dumps(frame) + "\n\n"
            await asyncio.sleep(0.02)
        if self.hold is not None:
            await self.hold.wait()

    def stop(self, run_id):
        self.stopped.append(run_id)
        if self.hold is not None:
            self.hold.set()


class ProgressCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        secret_store.set_backend(secret_store.MemoryBackend())
        wa_store.update_settings({"whatsapp_allowed_numbers": [OWNER]})
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = mock.patch.object(db, "data_dir", return_value=Path(self.tmp.name))
        patcher.start()
        self.addCleanup(patcher.stop)

    def run_turn(self, frames, *, level=None, bump=0.0, hold=None, extra=None, fail=()):
        if level:
            wa_store.update_settings({"whatsapp_progress": level})
        timing = FakeTime()
        layer = PacedLayer(frames, timing, bump, hold)
        gateway = wg.WhatsAppGateway(channel_layer=layer, clock=timing.clock, sleep=timing.sleep)
        gateway.typing_interval = 0.01
        sidecar = gateway.sidecar = AckSidecar(timing)
        sidecar.gateway, sidecar.fail_cmds = gateway, set(fail)
        self.gateway, self.sidecar, self.layer = gateway, sidecar, layer

        async def go():
            await gateway.handle_event(dm())
            if extra:
                await extra(gateway)
            await asyncio.wait_for(asyncio.gather(*gateway._tasks), 10)

        asyncio.run(go())
        return sidecar


class StoreTests(ProgressCase):
    def test_default_is_detail_and_setting_validates(self):
        self.assertEqual(wa_store.get_settings()["whatsapp_progress"], "detail")
        self.assertEqual(wa_store.update_settings({"whatsapp_progress": "summary"})["whatsapp_progress"], "summary")
        with self.assertRaises(ValueError):
            wa_store.update_settings({"whatsapp_progress": "loud"})


class BubbleTests(ProgressCase):
    FRAMES = [CALL, {"type": "tool_output", "id": "t1", "text": "41 passed"}, DONE, {"type": "token", "text": "Selesai."}]

    def test_one_bubble_edited_in_place_then_revoked_before_the_answer_arrives_as_a_new_message(self):
        sidecar = self.run_turn(self.FRAMES)
        sends = sidecar.cmds("send")
        self.assertEqual(len(sends), 2)  # gelembung + jawaban
        self.assertTrue(sends[0]["req"])
        self.assertIn("Run npm test", sends[0]["text"])
        bubble_id = f"wa{[p for _, p in sidecar.log].index(sends[0]) + 1}"
        self.assertTrue(all(p["id"] == bubble_id for p in sidecar.cmds("edit") + sidecar.cmds("revoke")))
        self.assertEqual(sidecar.flow(), ["send", "revoke", "send"])
        self.assertEqual(sends[1]["text"], "Selesai.")
        self.assertNotIn("req", sends[1])
        presence = sidecar.cmds("presence")
        self.assertEqual((presence[0]["state"], presence[-1]["state"]), ("composing", "paused"))

    def test_summary_level_hides_the_step_list(self):
        sidecar = self.run_turn(self.FRAMES, level="summary")
        self.assertNotIn("✓", sidecar.cmds("send")[0]["text"])
        self.assertIn("Run npm test", sidecar.cmds("send")[0]["text"])

    def test_off_keeps_the_old_behaviour_exactly(self):
        sidecar = self.run_turn(self.FRAMES, level="off")
        self.assertEqual([p for _, p in sidecar.log], [{"cmd": "send", "to": CHAT, "text": "Selesai."}])  # tanpa edit, hapus, atau indikator mengetik

    def test_edits_are_at_least_three_seconds_apart(self):
        steps = [{**CALL, "id": f"t{i}", "summary": f"Step {i}"} for i in range(8)]
        sidecar = self.run_turn(steps + [{"type": "token", "text": "ok"}], bump=0.5)
        moments = [moment for moment, p in sidecar.log if p["cmd"] == "edit" or (p["cmd"] == "send" and p.get("req"))]
        self.assertGreaterEqual(len(moments), 2)
        self.assertTrue(all(b - a >= wg.PROGRESS_INTERVAL_SECONDS - 1e-6 for a, b in zip(moments, moments[1:])))

    def test_no_edit_after_the_fifteen_minute_window_of_a_long_turn(self):
        steps = [{**CALL, "id": f"t{i}", "summary": f"Step {i}"} for i in range(6)]
        sidecar = self.run_turn(steps + [{"type": "token", "text": "ok"}], bump=300.0)  # 5 menit per frame
        self.assertNotIn("Step 5", "".join(p["text"] for p in sidecar.cmds("edit")))
        self.assertTrue(all(moment - 1000.0 < wg.PROGRESS_WINDOW_SECONDS + 300 for moment, p in sidecar.log if p["cmd"] == "edit"))
        self.assertEqual(sidecar.cmds("send")[-1]["text"], "ok")

    def test_edit_and_revoke_failures_never_block_the_answer(self):
        sidecar = self.run_turn(self.FRAMES, fail=("edit", "revoke"))
        self.assertEqual(sidecar.cmds("send")[-1]["text"], "Selesai.")

    def test_error_frame_reports_the_reason_after_closing_the_bubble(self):
        sidecar = self.run_turn([CALL, {"type": "error", "message": "Model unavailable"}])
        self.assertEqual(sidecar.flow(), ["send", "revoke", "send"])
        self.assertEqual(sidecar.cmds("send")[-1]["text"], "Model unavailable")

    def test_stop_ends_the_turn_and_removes_the_bubble(self):
        hold = asyncio.Event()

        async def stop_later(gateway):
            await asyncio.sleep(0.2)
            await gateway.handle_event(dm("/stop"))

        sidecar = self.run_turn([CALL], hold=hold, extra=stop_later)
        self.assertEqual(self.layer.stopped, ["r1"])
        self.assertEqual(len(sidecar.cmds("revoke")), 1)
        self.assertIn("Stopped.", [p["text"] for p in sidecar.cmds("send")])

    def test_waiting_approval_shows_in_the_bubble_then_the_numbered_card_follows(self):
        wait = {**CALL, "status": "waiting_approval"}
        approval = {"type": "ask_user_question", "pending_id": "p1", "questions": [{"kind": "approval", "question": "Run it?", "options": [{"id": "approve", "label": "Allow once"}, {"id": "deny", "label": "Deny"}]}]}
        sidecar = self.run_turn([wait, approval])
        self.assertIn("Waiting for your approval", sidecar.cmds("send")[0]["text"])
        self.assertEqual(sidecar.flow(), ["send", "revoke", "send"])
        self.assertIn("1. Allow once", sidecar.cmds("send")[-1]["text"])

    def test_unknown_sender_still_gets_nothing(self):
        timing = FakeTime()
        gateway = wg.WhatsAppGateway(channel_layer=PacedLayer(self.FRAMES, timing), clock=timing.clock, sleep=timing.sleep)
        gateway.sidecar = sidecar = AckSidecar(timing)
        stranger = "6289999999999@s.whatsapp.net"

        async def go():
            await gateway.handle_event(dm(sender=stranger, chat=stranger))
            await asyncio.gather(*gateway._tasks)

        asyncio.run(go())
        self.assertEqual(sidecar.log, [])


if __name__ == "__main__":
    unittest.main()
