"""Fase 21.6-10 (H-18..H-24): event tugas tidak hilang saat simpan gagal, replay penuh, timeout dari dalam stream bukan anggaran waktu, rollback memeriksa izin pada diff, mengaudit dengan aman, tidak menimpa berkas pengguna, dan memverifikasi blob."""

import json
import os
import hashlib
import unittest
from pathlib import Path
from unittest import mock

import rollback
from store import checkpoints, db
from store import tasks as task_store
from test_rollback import RollbackCase
from test_run_manager import Gate, RunManagerTestCase, collect, frame, parse


class EventStoreTests(RunManagerTestCase):
    async def test_a_failed_flush_keeps_the_batch_for_the_next_attempt(self):  # H-18
        gate = Gate(3)
        run = await self.started(gate, conversation_id="c1")
        gate.release(3)
        await self.wait_done(run)
        real = task_store.append_events
        calls = {"n": 0}

        def flaky(task_id, events):
            calls["n"] += 1
            if calls["n"] == 1:
                raise RuntimeError("database sibuk")
            return real(task_id, events)

        db.execute("DELETE FROM agent_events WHERE task_id = ?", (run.id,))
        run.unflushed = [(seq, f) for seq, f in enumerate(run.events, start=1)]
        with mock.patch.object(task_store, "append_events", side_effect=flaky):
            await self.manager._flush(run)
            self.assertEqual(len(run.unflushed), 3)  # dikembalikan, tidak hilang
            await self.manager._flush(run)
        self.assertEqual(db.scalar("SELECT count(*) FROM agent_events WHERE task_id = ?", (run.id,)), 3)

    async def test_replay_from_the_store_returns_more_than_one_page(self):  # H-19
        task_store.create("besar", "chat", None)
        task_store.finish("besar", "completed")
        events = [(n, frame(n)) for n in range(1, 5101)]
        task_store.append_events("besar", events)
        chunks = await collect(self.manager.subscribe("besar", last_event_id=0))
        self.assertEqual(len(parse(chunks)), 5100)


class TimeoutKindTests(RunManagerTestCase):
    async def test_a_timeout_raised_inside_the_stream_is_a_failure_not_a_budget_overrun(self):  # H-20
        async def stream():
            yield frame(1)
            raise TimeoutError("provider timeout")

        run = await self.started(stream())
        await self.wait_done(run)
        self.assertEqual(run.status, "failed")

    async def test_the_real_budget_overrun_is_still_reported(self):
        run = await self.started(Gate(2), seconds=0.05)
        await self.wait_done(run)
        self.assertEqual(run.status, "budget_exceeded")


class RollbackSafetyTests(RollbackCase):
    def test_diff_is_refused_for_a_path_that_is_no_longer_allowed(self):  # H-21
        a, _ = self.a_and_b_turn()
        turn = rollback.list_turns("c1")[0]
        first = turn["files"][0]["id"]
        with mock.patch.object(rollback, "_resolve", side_effect=rollback.PermissionDenied("tidak diizinkan")):
            result = rollback.diff_for(first)
        self.assertEqual(result.get("reason"), "folder_not_allowed")
        self.assertIsNone(result["diff"])

    def test_an_audit_failure_after_writing_does_not_hide_the_restore(self):  # H-22
        a, b = self.a_and_b_turn()
        ids = [item["id"] for item in rollback.list_turns("c1")[0]["files"]]
        with mock.patch.object(rollback.audit, "record", side_effect=RuntimeError("audit rusak")):
            result = rollback.restore(ids)
        self.assertEqual(a.read_bytes(), b"lama")
        self.assertEqual(len(result["restored"]), 2)

    def test_a_user_file_named_like_the_scratch_file_is_never_overwritten(self):  # H-23
        a, _ = self.a_and_b_turn()
        bystander = self.work / "a.txt.works-tmp"
        bystander.write_bytes(b"milik pengguna")
        ids = [item["id"] for item in rollback.list_turns("c1")[0]["files"]]
        rollback.restore(ids)
        self.assertEqual(bystander.read_bytes(), b"milik pengguna")
        self.assertEqual(a.read_bytes(), b"lama")

    def test_a_corrupted_blob_is_never_written_over_the_user_file(self):  # H-24
        a, _ = self.a_and_b_turn()
        row = db.row("SELECT blob_hash FROM checkpoints WHERE path = ? AND existed = 1 ORDER BY id", (str(a),))
        blob = checkpoints._blob_path(row["blob_hash"])
        blob.write_bytes(b"isi rusak")
        with self.assertRaises(ValueError):
            checkpoints.read_blob(row["blob_hash"])
        ids = [item["id"] for item in rollback.list_turns("c1")[0]["files"]]
        result = rollback.restore(ids)
        self.assertEqual(a.read_bytes(), b"lebih baru")  # tidak ditimpa
        self.assertIn("blob_missing", [item.get("reason") for item in result["skipped"]])


if __name__ == "__main__":
    unittest.main()
