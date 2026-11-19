"""Fase 21.6-8 (C-F11, C-F12, C-F16, H-28): kanal email/WhatsApp tidak memulai dua run untuk satu pengirim, kursor email tidak membuang surat, galat protokol 2 tercatat gagal, pairing sah tidak terkunci penebak lain."""

import asyncio
import json
import unittest

import email_gateway as eg
import remote_access
from store import audit, db, remote
import test_email_gateway as te
import test_run_manager as tr
import test_whatsapp as tw


class SlowLayer:
    """Lapisan kanal yang ``receive_message``-nya menunggu, supaya dua pesan serentak bisa berlomba."""

    def __init__(self, inner):
        self.inner, self.release = inner, asyncio.Event()

    @property
    def calls(self):
        return self.inner.calls

    async def receive_message(self, *args, **kwargs):
        await self.release.wait()
        return await self.inner.receive_message(*args, **kwargs)

    def __getattr__(self, name):
        return getattr(self.inner, name)


async def until(condition, timeout=30.0):
    """Tunggu kondisi tanpa tebakan waktu: tes tidak bergantung pada kecepatan mesin (batas hanya agar tidak menggantung)."""
    async with asyncio.timeout(timeout):
        while not condition():
            await asyncio.sleep(0)
            await asyncio.sleep(0.001)


class EmailRaceTests(te.Case):
    def test_two_simultaneous_emails_from_one_sender_start_only_one_run(self):  # C-F11
        gateway = self.gateway()
        gateway.layer = slow = SlowLayer(gateway.layer)

        async def go():
            first = asyncio.create_task(gateway.handle_message(te.make_message(mid="a")))
            second = asyncio.create_task(gateway.handle_message(te.make_message(mid="b", message_id="<m2@contoh.id>")))
            await until(lambda: len(self.gmail.sent) == 1)  # surat kedua sudah dijawab "masih bekerja"; yang pertama masih tertahan
            slow.release.set()
            await asyncio.gather(first, second)

        asyncio.run(go())
        self.assertEqual(len(slow.calls), 1)
        self.assertEqual(len(self.gmail.sent), 2)  # yang kedua dijawab "masih bekerja"


class EmailCursorTests(te.Case):
    def test_messages_beyond_the_batch_limit_are_carried_to_the_next_poll(self):  # C-F12
        remote.set_email_history_id("100")
        gateway = self.gateway()
        handled = []

        async def record(message_id):
            handled.append(message_id)

        gateway.handle_message_id = record
        ids = [f"m{index}" for index in range(eg.MAX_MESSAGES_PER_BATCH + 5)]
        self.gmail.history = ("110", ids)

        async def go():
            await gateway.poll_once()
            await asyncio.gather(*gateway._tasks)
            self.gmail.history = ("111", [])
            await gateway.poll_once()
            await asyncio.gather(*gateway._tasks)

        asyncio.run(go())
        self.assertEqual(handled, ids)

    def test_a_backlog_that_overflows_is_audited(self):
        remote.set_email_history_id("100")
        gateway = self.gateway()
        ids = [f"m{index}" for index in range(eg.MAX_BACKLOG + eg.MAX_MESSAGES_PER_BATCH + 3)]
        self.gmail.history = ("110", ids)
        asyncio.run(gateway.poll_once())
        self.assertEqual(len(gateway._backlog), eg.MAX_BACKLOG)
        self.assertTrue(any("dibuang" in str(row.get("summary", "")) for row in audit.recent(50)))


class WhatsAppRaceTests(tw.Case):
    def test_two_simultaneous_messages_from_one_number_start_only_one_run(self):  # C-F11
        gateway = self.gateway()
        gateway.layer = slow = SlowLayer(gateway.layer)

        async def go():
            first = asyncio.create_task(gateway.handle_event(tw.dm("satu")))
            second = asyncio.create_task(gateway.handle_event(tw.dm("dua")))
            await until(lambda: len(self.sidecar.sent) == 1)  # pesan kedua sudah dijawab "masih bekerja"; yang pertama masih tertahan
            slow.release.set()
            await asyncio.gather(first, second)
            await asyncio.gather(*gateway._tasks)

        asyncio.run(go())
        self.assertEqual(len(slow.calls), 1)


class ProtocolTwoErrorTests(tr.RunManagerTestCase):
    async def test_a_response_error_frame_is_recorded_as_failed(self):  # C-F16
        async def stream():
            yield 'data: {"type": "response_error", "message": "Provider gagal."}\n\n'

        run = await self.started(stream())
        await self.wait_done(run)
        self.assertEqual(run.status, "failed")


class PairingLimiterTests(unittest.TestCase):
    def test_a_few_guessing_sources_do_not_lock_out_pairing_for_everyone(self):  # H-28
        remote.reset_limiters()
        self.addCleanup(remote.reset_limiters)
        for index in range(5):
            for _ in range(5):
                remote.source_limiter.record(f"10.0.0.{index}")
                remote.limiter.fail()
        self.assertFalse(remote.limiter.locked())


if __name__ == "__main__":
    unittest.main()
