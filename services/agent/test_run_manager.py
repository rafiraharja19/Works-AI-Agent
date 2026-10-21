"""Fase 3: Run Manager (tugas lepas dari klien, replay `Last-Event-ID`, stop, anggaran waktu), endpoint tugas, dan channel layer."""

import asyncio
import json
import unittest
from contextlib import aclosing
from unittest import mock

from fastapi import HTTPException

import channels
import run_manager
from channels import ChannelLayer, Principal
from routers import tasks as tasks_router
from run_manager import RunManager, sse_event
from store import db
from store import tasks as task_store


def frame(n) -> str:
    return f"data: {json.dumps({'n': n})}\n\n"


def parse(chunks: list[str]) -> list[tuple[int, int]]:
    """[(id, n)] dari potongan SSE yang membawa ``id:``."""
    out = []
    for chunk in chunks:
        if chunk.startswith("id: "):
            head, body = chunk.split("\n", 1)
            value = json.loads(body[len("data: "):]).get("n")
            if value is not None:  # frame status tugas (tanpa "n") dilewati
                out.append((int(head[4:]), value))
    return out


class Gate:
    """Stream terkendali: tiap ``release()`` mengeluarkan satu frame."""

    def __init__(self, total: int, fail_at: int | None = None):
        self.total, self.fail_at = total, fail_at
        self.sem = asyncio.Semaphore(0)
        self.closed = False
        self.cancelled = False

    def release(self, count: int = 1):
        for _ in range(count):
            self.sem.release()

    async def __aiter__(self):
        try:
            for n in range(1, self.total + 1):
                await self.sem.acquire()
                if self.fail_at == n:
                    raise RuntimeError("model gagal")
                yield frame(n)
        except asyncio.CancelledError:
            self.cancelled = True
            raise
        finally:
            self.closed = True


async def collect(agen, limit: int | None = None) -> list[str]:
    out = []
    async with aclosing(agen):  # berhenti lebih awal = klien putus: generator langganan ditutup
        async for item in agen:
            out.append(item)
            if limit is not None and len(out) >= limit:
                break
    return out


class RunManagerTestCase(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.manager = RunManager()
        self.addAsyncCleanup(self.manager.shutdown)

    async def started(self, stream, **kwargs):
        stream_obj = stream.__aiter__()
        return await self.manager.start("chat", stream_obj, **kwargs)

    async def wait_done(self, run, timeout=2.0):
        await asyncio.wait_for(asyncio.shield(run.task), timeout)


class DetachedFromClientTests(RunManagerTestCase):
    async def test_run_survives_subscriber_disconnect_and_client_resumes_without_loss(self):
        gate = Gate(4)
        run = await self.started(gate)
        gate.release(2)
        first = await collect(self.manager.subscribe(run.id), limit=2)  # klien membaca 2 frame lalu putus
        self.assertEqual(parse(first), [(1, 1), (2, 2)])
        await asyncio.sleep(0)
        self.assertFalse(run.finished)  # putusnya klien tidak menghentikan tugas
        self.assertEqual(run.subscribers, set())
        gate.release(2)  # tugas tetap jalan tanpa pelanggan
        await self.wait_done(run)
        self.assertEqual(run.status, "completed")
        rest = await collect(self.manager.subscribe(run.id, last_event_id=2))  # sambung ulang dengan Last-Event-ID
        self.assertEqual(parse(rest), [(3, 3), (4, 4)])
        everything = await collect(self.manager.subscribe(run.id))
        self.assertEqual([n for _, n in parse(everything)], [1, 2, 3, 4])  # tanpa kehilangan maupun ganda

    async def test_live_subscriber_follows_new_frames_and_ends_when_done(self):
        gate = Gate(3)
        run = await self.started(gate)
        reader = asyncio.create_task(collect(self.manager.subscribe(run.id)))
        await asyncio.sleep(0)
        gate.release(3)
        chunks = await asyncio.wait_for(reader, 2)
        self.assertEqual(parse(chunks), [(1, 1), (2, 2), (3, 3)])

    async def test_two_subscribers_get_identical_streams(self):
        gate = Gate(3)
        run = await self.started(gate)
        a = asyncio.create_task(collect(self.manager.subscribe(run.id)))
        await asyncio.sleep(0)
        gate.release(1)
        await asyncio.sleep(0.01)
        b = asyncio.create_task(collect(self.manager.subscribe(run.id)))
        await asyncio.sleep(0)
        gate.release(2)
        self.assertEqual(parse(await asyncio.wait_for(a, 2)), parse(await asyncio.wait_for(b, 2)))


class StopBudgetFailureTests(RunManagerTestCase):
    async def test_stop_cancels_the_stream_and_emits_terminal_frame(self):
        gate = Gate(5)
        run = await self.started(gate)
        gate.release(1)
        await asyncio.sleep(0.01)
        self.assertTrue(self.manager.stop(run.id))
        await self.wait_done(run)
        self.assertEqual(run.status, "cancelled")
        self.assertTrue(gate.cancelled and gate.closed)  # generator menerima pembatalan dan dibersihkan
        last = json.loads(run.events[-1][len("data: "):])
        self.assertEqual((last["type"], last["status"]), ("task_status", "cancelled"))
        self.assertFalse(self.manager.stop(run.id))  # sudah selesai

    async def test_time_budget_stops_the_run_with_clear_status(self):
        gate = Gate(2)
        run = await self.started(gate, seconds=0.05)
        await self.wait_done(run)
        self.assertEqual(run.status, "budget_exceeded")
        self.assertEqual(json.loads(run.events[-1][len("data: "):])["status"], "budget_exceeded")

    async def test_generator_exception_marks_failed_and_keeps_earlier_frames(self):
        gate = Gate(3, fail_at=2)
        run = await self.started(gate)
        gate.release(3)
        await self.wait_done(run)
        self.assertEqual(run.status, "failed")
        self.assertEqual(json.loads(run.events[0][len("data: "):])["n"], 1)
        self.assertEqual(json.loads(run.events[-1][len("data: "):])["status"], "failed")

    async def test_stream_that_ends_with_an_error_frame_is_recorded_as_failed(self):
        """B2: pipeline chat mengubah galat provider menjadi frame error lalu selesai normal; tugas tidak boleh tercatat completed."""

        async def stream():
            yield 'data: {"type": "status", "stage": "generating"}\n\n'
            yield 'data: {"type": "error", "message": "Maaf, terjadi kendala."}\n\n'

        run = await self.started(stream())
        await self.wait_done(run)
        self.assertEqual(run.status, "failed")
        row = task_store.get(run.id)
        self.assertEqual((row["status"], row["error"]), ("failed", "stream_error"))


class PersistenceTests(RunManagerTestCase):
    async def test_persistent_run_is_replayable_from_the_database_after_restart(self):
        gate = Gate(3)
        run = await self.started(gate, conversation_id="c1")
        gate.release(3)
        await self.wait_done(run)
        row = task_store.get(run.id)
        self.assertEqual((row["status"], row["last_seq"], row["conversation_id"], row["channel"]), ("completed", 3, "c1", "desktop"))
        restarted = RunManager()  # proses baru: tidak ada Run hidup di memori
        self.addAsyncCleanup(restarted.shutdown)
        chunks = await collect(restarted.subscribe(run.id, last_event_id=1))
        self.assertEqual(parse(chunks), [(2, 2), (3, 3)])

    async def test_incognito_run_never_touches_the_database(self):
        gate = Gate(2)
        run = await self.started(gate, persistent=False)
        gate.release(2)
        await self.wait_done(run)
        self.assertEqual(db.scalar("SELECT count(*) FROM agent_tasks"), 0)
        self.assertEqual(db.scalar("SELECT count(*) FROM agent_events"), 0)
        self.assertEqual(len(parse(await collect(self.manager.subscribe(run.id)))), 2)  # tetap bisa diikuti dari memori

    async def test_task_left_running_by_a_dead_process_is_marked_interrupted(self):
        task_store.create("old-task", "chat", "c1")
        task_store.append_events("old-task", [(1, frame(1)), (2, frame(2))])
        self.assertEqual(task_store.mark_interrupted(), 1)  # dilakukan lifespan saat backend mulai
        self.assertEqual(task_store.get("old-task")["status"], "interrupted")
        chunks = await collect(self.manager.subscribe("old-task", last_event_id=0))
        self.assertEqual(parse(chunks)[:2], [(1, 1), (2, 2)])
        terminal = json.loads(chunks[-1].split("\n", 1)[1][len("data: "):])
        self.assertEqual((terminal["type"], terminal["status"]), ("task_status", "interrupted"))
        self.assertEqual(chunks[-1].split("\n", 1)[0], "id: 3")

    async def test_subscribe_to_a_stale_running_row_marks_only_that_task(self):
        task_store.create("stale", "chat", None)
        task_store.create("other", "chat", None)
        await collect(self.manager.subscribe("stale"))
        self.assertEqual(task_store.get("stale")["status"], "interrupted")
        self.assertEqual(task_store.get("other")["status"], "running")

    async def test_unknown_task_yields_nothing(self):
        self.assertEqual(await collect(self.manager.subscribe("tidak-ada")), [])

    async def test_retention_purges_old_finished_tasks_with_their_events(self):
        task_store.create("t-old", "chat", None)
        task_store.append_events("t-old", [(1, frame(1))])
        task_store.finish("t-old", "completed")
        db.execute("UPDATE agent_tasks SET created_at = ? WHERE id = 't-old'", (db.now_iso(-10 * 86400),))
        task_store.create("t-new", "chat", None)
        self.assertEqual(task_store.purge_older_than(7), 1)
        self.assertIsNone(task_store.get("t-old"))
        self.assertEqual(db.scalar("SELECT count(*) FROM agent_events"), 0)
        self.assertIsNotNone(task_store.get("t-new"))  # yang masih berjalan tidak dibuang


class EndpointTests(RunManagerTestCase):
    async def asyncSetUp(self):
        await super().asyncSetUp()
        patcher = mock.patch.object(tasks_router, "manager", self.manager)
        patcher.start()
        self.addCleanup(patcher.stop)

    async def test_status_list_stop_and_unknown(self):
        gate = Gate(3)
        run = await self.started(gate, conversation_id="c1")
        info = await tasks_router.get_task(run.id)
        self.assertEqual((info["id"], info["status"]), (run.id, "running"))
        listing = await tasks_router.list_tasks(conversation_id="c1", limit=10)
        self.assertEqual([t["id"] for t in listing["tasks"]], [run.id])
        self.assertEqual(await tasks_router.stop_task(run.id), {"id": run.id, "stopping": True})
        await self.wait_done(run)
        with self.assertRaises(HTTPException) as conflict:
            await tasks_router.stop_task(run.id)
        self.assertEqual(conflict.exception.status_code, 409)
        with self.assertRaises(HTTPException) as missing:
            await tasks_router.stop_task("tidak-ada")
        self.assertEqual(missing.exception.status_code, 404)
        with self.assertRaises(HTTPException):
            await tasks_router.get_task("tidak-ada")

    async def test_events_endpoint_honours_last_event_id_header_and_after_query(self):
        gate = Gate(3)
        run = await self.started(gate)
        gate.release(3)
        await self.wait_done(run)
        response = await tasks_router.task_events(run.id, last_event_id="2", after=0)
        self.assertEqual(response.headers["x-task-id"], run.id)
        self.assertEqual(parse(await collect(response.body_iterator)), [(3, 3)])
        response = await tasks_router.task_events(run.id, last_event_id=None, after=1)
        self.assertEqual([i for i, _ in parse(await collect(response.body_iterator))], [2, 3])
        response = await tasks_router.task_events(run.id, last_event_id="bukan-angka", after=2)
        self.assertEqual([i for i, _ in parse(await collect(response.body_iterator))], [3])
        with self.assertRaises(HTTPException):
            await tasks_router.task_events("tidak-ada", last_event_id=None, after=0)


class ChannelLayerTests(RunManagerTestCase):
    def test_principal_validates_channel(self):
        self.assertEqual(Principal("telegram", "12345").channel, "telegram")
        with self.assertRaises(ValueError):
            Principal("fax")

    async def test_start_chat_uses_principal_channel_and_skips_persistence_for_incognito(self):
        layer = ChannelLayer(self.manager)

        async def fake_stream(**kwargs):
            yield frame(1)

        with mock.patch("chat_pipeline.stream_response._stream_chat_response", fake_stream):
            normal = await layer.start_chat(Principal("telegram", "42"), {"conversation": {"id": "c9"}})
            hidden = await layer.start_chat(channels.DESKTOP, {"conversation": {"id": None}, "incognito": True})
        await self.wait_done(normal)
        await self.wait_done(hidden)
        self.assertEqual((normal.channel, normal.persistent, normal.conversation_id), ("telegram", True, "c9"))
        self.assertEqual(task_store.get(normal.id)["channel"], "telegram")
        self.assertFalse(hidden.persistent)
        self.assertIsNone(task_store.get(hidden.id))

    async def test_receive_message_prepares_then_runs_without_http(self):
        layer = ChannelLayer(self.manager)
        seen = {}

        def fake_prepare(**kwargs):
            seen.update(kwargs)
            return {"conversation": {"id": "c5"}, "message": kwargs["message"]}

        async def fake_stream(**kwargs):
            yield frame(kwargs["message"])

        with mock.patch("chat_pipeline.stream_response._prepare_chat_stream", fake_prepare), mock.patch("chat_pipeline.stream_response._stream_chat_response", fake_stream):
            run = await layer.receive_message(Principal("telegram", "42"), "halo dari HP", user_name="Rafi")
        await self.wait_done(run)
        self.assertEqual((seen["message"], seen["incognito"], seen["user_name"], seen["x_response_protocol"]), ("halo dari HP", "false", "Rafi", "2"))
        chunks = await collect(layer.subscribe(run.id))
        self.assertEqual(parse(chunks), [(1, "halo dari HP")])
        self.assertFalse(layer.stop(run.id))


class SseHelperTests(unittest.TestCase):
    def test_event_has_id_line_then_frame(self):
        self.assertEqual(sse_event(7, "data: {}\n\n"), "id: 7\ndata: {}\n\n")

    def test_budget_env_helpers(self):
        with mock.patch.dict("os.environ", {"AGENT_TASK_MAX_SECONDS": "30", "AGENT_RUN_KEEP_SECONDS": "bukan", "AGENT_TASK_RETENTION_DAYS": "3"}):
            self.assertEqual(run_manager.max_seconds(), 30.0)
            self.assertEqual(run_manager.keep_seconds(), run_manager.DEFAULT_KEEP_SECONDS)
            self.assertEqual(run_manager.task_retention_days(), 3)

    def test_step_budget_env(self):
        import gemini_client

        with mock.patch.dict("os.environ", {"AGENT_MAX_TOOL_STEPS": "9"}):
            self.assertEqual(gemini_client.max_tool_iterations(), 9)
        with mock.patch.dict("os.environ", {"AGENT_MAX_TOOL_STEPS": "999"}):
            self.assertEqual(gemini_client.max_tool_iterations(), 50)
        with mock.patch.dict("os.environ", {"AGENT_MAX_TOOL_STEPS": ""}):
            self.assertEqual(gemini_client.max_tool_iterations(), gemini_client.MAX_TOOL_ITERATIONS)


if __name__ == "__main__":
    unittest.main()
