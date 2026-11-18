"""14c-6 (AS-42): kanal steer. Penyisipan setelah tool, beberapa catatan berurutan, jeda izin, Stop, giliran selesai sebelum disisipkan."""

import asyncio
import unittest
from unittest import mock

from fastapi import HTTPException
from google.genai import types

import run_context
import steer_inbox
from chat_pipeline import resume_response
from chat_pipeline.finalize import ResponseFinalizer
from gemini_client import STEER_PREFIX, _run_agentic_loop
from routers import chat_steer
from run_manager import RunManager
from test_agentic_loop_parts import _chunk, _function_call_stream, _install_fake_client, _user
from tool_activity import ActivityTracker

CONV = "conv-steer"
TOOL = types.Tool(function_declarations=[types.FunctionDeclaration(name="web_search", description="cari")])


def _texts(content) -> list[str]:
    return [p.text for p in content.parts if p.text]


def _steers(items) -> list:
    return [i for i in items if isinstance(i, tuple) and i[0] == "__steer__"]


class LoopTests(unittest.TestCase):
    def setUp(self):
        steer_inbox.clear(CONV)
        self.token = run_context.set_current(run_context.RunContext(conversation_id=CONV))

    def tearDown(self):
        steer_inbox.clear(CONV)
        run_context._current.reset(self.token)

    def _run(self, dispatcher, streams, messages=None):
        fake = _install_fake_client(streams)
        items = list(_run_agentic_loop(
            messages=messages if messages is not None else [_user("Perbaiki total pajak")], model="m", tools=[TOOL], tool_dispatcher=dispatcher,
            system_instruction=None, temperature=0.7, staged_operations=[],
        ))
        return fake, items

    def test_steer_masuk_setelah_tool_berikutnya_selesai(self):
        def dispatcher(name, args):
            steer_inbox.add(CONV, "Pakai tarif 2026")  # tiba selagi tool berjalan
            return {"results": []}, None

        fake, items = self._run(dispatcher, [_function_call_stream("web_search", {"query": "x"}), [_chunk(types.Part(text="Selesai."), finish=True)]])
        self.assertEqual([i[2] for i in _steers(items)], ["Pakai tarif 2026"])
        first, second = fake.received_contents
        self.assertFalse(any("tarif" in t for c in first for t in _texts(c)))  # belum ada di panggilan model pertama
        last = second[-1]
        self.assertEqual(last.role, "user")
        self.assertEqual(last.parts[0].function_response.name, "web_search")  # hasil tool tetap di depan, catatan menyusul di pesan yang sama
        self.assertEqual(_texts(last), [STEER_PREFIX + "Pakai tarif 2026"])
        self.assertEqual([c.role for c in second], ["user", "model", "user"])

    def test_beberapa_steer_berurutan(self):
        notes = iter(["Satu", "Dua"])

        def dispatcher(name, args):
            steer_inbox.add(CONV, next(notes))
            return {"results": []}, None

        fake, items = self._run(dispatcher, [_function_call_stream("web_search", {"query": "a"}), _function_call_stream("web_search", {"query": "b"}), [_chunk(types.Part(text="ok"), finish=True)]])
        self.assertEqual([i[2] for i in _steers(items)], ["Satu", "Dua"])
        self.assertEqual(_texts(fake.received_contents[1][-1]), [STEER_PREFIX + "Satu"])
        self.assertEqual(_texts(fake.received_contents[2][-1]), [STEER_PREFIX + "Dua"])

    def test_dua_catatan_sekaligus_tetap_urutan_masuk(self):
        def dispatcher(name, args):
            steer_inbox.add(CONV, "A")
            steer_inbox.add(CONV, "B")
            return {}, None

        fake, items = self._run(dispatcher, [_function_call_stream("web_search", {"query": "a"}), [_chunk(types.Part(text="ok"), finish=True)]])
        self.assertEqual(_texts(fake.received_contents[1][-1]), [STEER_PREFIX + "A", STEER_PREFIX + "B"])

    def test_steer_saat_menunggu_izin_disisipkan_di_lanjutan(self):
        def dispatcher(name, args):
            steer_inbox.add(CONV, "Jangan hapus berkas")  # tiba saat kartu izin tampil
            return {"__approval__": {"question": {"questions": []}, "tool": name}}, None

        fake, items = self._run(dispatcher, [_function_call_stream("web_search", {"query": "x"})])
        paused = [i for i in items if isinstance(i, tuple) and i[0] == "__paused__"]
        self.assertEqual(len(paused), 1)
        self.assertEqual(_steers(items), [])  # run berhenti: belum disisipkan
        # Resume: loop baru dari state tersimpan menguras kotak di iterasi pertama.
        resumed = list(paused[0][3]["contents"]) + [{"role": "user", "parts": [{"type": "tool_result", "name": "web_search", "response": {"ok": True}, "id": None}]}]
        fake2, items2 = self._run(lambda *a: ({}, None), [[_chunk(types.Part(text="ok"), finish=True)]], messages=resumed)
        self.assertEqual([i[2] for i in _steers(items2)], ["Jangan hapus berkas"])
        self.assertIn(STEER_PREFIX + "Jangan hapus berkas", _texts(fake2.received_contents[0][-1]))

    def test_giliran_selesai_sebelum_steer_disisipkan_tidak_hilang(self):
        _install_fake_client([_function_call_stream("web_search", {"query": "x"}), [_chunk(types.Part(text="Jawaban."), finish=True)]])
        items = []
        for item in _run_agentic_loop(messages=[_user("hai")], model="m", tools=[TOOL], tool_dispatcher=lambda n, a: ({}, None), system_instruction=None, temperature=0.7, staged_operations=[]):
            items.append(item)
            if item == "Jawaban.":
                steer_inbox.add(CONV, "Terlambat")  # tiba saat jawaban akhir mengalir
        self.assertEqual(_steers(items), [])
        self.assertEqual([n["text"] for n in steer_inbox.clear(CONV)], ["Terlambat"])  # pipeline mengirimnya sebagai steer_unused


class InboxTests(unittest.TestCase):
    def setUp(self):
        steer_inbox.clear(CONV)

    def test_batas_dan_hapus(self):
        ids = [steer_inbox.add(CONV, f"n{i}")["id"] for i in range(steer_inbox.MAX_PENDING)]
        self.assertIsNone(steer_inbox.add(CONV, "kelebihan"))
        self.assertIsNone(steer_inbox.add("lain", "  "))
        self.assertTrue(steer_inbox.remove(CONV, ids[0]))
        self.assertFalse(steer_inbox.remove(CONV, ids[0]))
        self.assertEqual(len(steer_inbox.drain(CONV)), steer_inbox.MAX_PENDING - 1)
        self.assertEqual(steer_inbox.drain(CONV), [])

    def test_stop_membuang_yang_belum_disisipkan(self):
        async def scenario():
            manager = RunManager()
            started = asyncio.Event()

            async def stream():
                steer_inbox.add(CONV, "Belum sempat")
                started.set()
                await asyncio.sleep(30)
                yield "x"

            run = await manager.start("chat", stream(), conversation_id=CONV, persistent=False)
            await started.wait()
            self.assertTrue(manager.stop(run.id))
            await run.task
            return run.status

        self.assertEqual(asyncio.run(scenario()), "cancelled")
        self.assertEqual(steer_inbox.drain(CONV), [])


class RouteTests(unittest.TestCase):
    def setUp(self):
        steer_inbox.clear(CONV)

    def test_tanpa_run_hidup_409(self):
        with mock.patch.object(chat_steer.layer.runs, "active_for", return_value=False):
            with self.assertRaises(HTTPException) as caught:
                asyncio.run(chat_steer.add_steer(CONV, chat_steer.SteerRequest(text="hai")))
        self.assertEqual(caught.exception.status_code, 409)
        self.assertEqual(caught.exception.detail["code"], "no_active_run")

    def test_tambah_lalu_hapus(self):
        with mock.patch.object(chat_steer.layer.runs, "active_for", return_value=True):
            item = asyncio.run(chat_steer.add_steer(CONV, chat_steer.SteerRequest(text="hai")))
        self.assertEqual(item["text"], "hai")
        self.assertEqual(asyncio.run(chat_steer.remove_steer(CONV, item["id"])), {"removed": True})
        with self.assertRaises(HTTPException) as caught:
            asyncio.run(chat_steer.remove_steer(CONV, item["id"]))
        self.assertEqual(caught.exception.status_code, 404)


class FinalizerTests(unittest.TestCase):
    def test_item_steer_menjadi_aktivitas_tersimpan(self):
        finalizer = ResponseFinalizer.__new__(ResponseFinalizer)
        finalizer.activity = ActivityTracker(position=lambda: 7)
        frames = finalizer._accept_nonprogress_item(("__steer__", "s1", "Pakai tarif 2026", "m1"))
        self.assertEqual(frames[0]["type"], "tool_activity")
        self.assertEqual(frames[0]["kind"], "steer")
        self.assertEqual(finalizer.activity.items[0]["text"], "Pakai tarif 2026")
        self.assertEqual(finalizer.activity.items[0]["message_id"], "m1")
        self.assertEqual(finalizer.activity.items[0]["text_offset"], 7)


class StoppedResumeTests(unittest.TestCase):
    def test_stop_pada_giliran_lanjutan_menutup_checkpoint_bukan_mengembalikan_kartu(self):
        finalizer = ResponseFinalizer.__new__(ResponseFinalizer)
        finalizer.accumulated = "sebagian"
        finalizer.activity = ActivityTracker()
        finalizer.activity.call("run_shell", {"command": "ping -t x"}, "c1")  # masih berjalan saat Stop
        state = {"model": "m", "partial_text": "awal", "tool_activity": [{"id": "c0", "name": "list_dir", "kind": "read", "summary": "x", "status": "ok"}], "tree_parent_id": "p1", "tree_expected_leaf_id": "l1"}
        with mock.patch.object(resume_response, "finalize_pending_tool_call") as finalize:
            resume_response._schedule_stopped_finalize("conv", "pend", "att", state, finalizer, ["saving"], False)
        args, kwargs = finalize.call_args
        self.assertEqual(args[:4], ("conv", "pend", "att", "l1"))
        message = args[4]
        self.assertEqual(message["content"], "awal\n\nsebagian")
        self.assertEqual(message["final_status"], "stopped")
        self.assertEqual([item["status"] for item in message["tool_activity"]], ["ok", "cancelled"])
        self.assertEqual(message["parent_id"], "p1")
        self.assertIs(kwargs["unread"], False)


if __name__ == "__main__":
    unittest.main()
