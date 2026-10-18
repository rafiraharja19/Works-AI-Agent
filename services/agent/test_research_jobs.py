"""Kontrak offline worker riset: lease fenced, restart, cancel, dan anggaran."""

import asyncio
import unittest
from unittest import mock

from research.budget import ResearchBudget, ResearchBudgetLimits
from research.jobs import ResearchJobsRepository
from research.worker import ResearchWorker
from research.stages import STAGES
from store import db, rpc


class _Repo:
    def __init__(self, job, *, heartbeat=True, checkpoint=True):
        self.job = job
        self.heartbeat_result = heartbeat
        self.checkpoint_result = checkpoint
        self.finished = []
        self.checkpoints = []

    def heartbeat(self, *_args):
        return self.heartbeat_result

    def get(self, _job_id):
        return self.job

    def checkpoint(self, _id, _fence, status, checkpoint, progress, budget):
        self.checkpoints.append((status, checkpoint, progress, budget))
        self.job.update({"checkpoint": checkpoint, "budget": budget, "status": status})
        return self.checkpoint_result

    def finish(self, _id, _fence, status, result_message_id=None, error=None):
        self.finished.append((status, result_message_id, error))
        return True


class _Stages:
    def __init__(self):
        self.ran = []

    def run(self, stage, _job, _budget, *, checkpoint=None):
        self.ran.append(stage)
        return {"material": {stage: "ok"}}


def _job(**overrides):
    return {
        "id": "job-1", "fence": 7, "status": "queued", "checkpoint": {},
        "budget": {}, "cancel_requested": False,
        **overrides,
    }


class ResearchWorkerTests(unittest.TestCase):
    def test_lost_fence_stops_before_any_stage(self):
        repo, stages = _Repo(_job(), heartbeat=False), _Stages()
        result = asyncio.run(ResearchWorker(repo, stages, lease_seconds=3).run_claimed(repo.job))
        self.assertFalse(result)
        self.assertEqual(stages.ran, [])

    def test_checkpoint_false_stops_without_finishing(self):
        repo, stages = _Repo(_job(), checkpoint=False), _Stages()
        result = asyncio.run(ResearchWorker(repo, stages, lease_seconds=3).run_claimed(repo.job))
        self.assertFalse(result)
        self.assertEqual(stages.ran, ["planning"])
        self.assertEqual(repo.finished, [])

    def test_restart_continues_from_committed_checkpoint(self):
        repo, stages = _Repo(_job(checkpoint={"completed_stages": ["planning"]})), _Stages()
        self.assertTrue(asyncio.run(ResearchWorker(repo, stages, lease_seconds=3).run_claimed(repo.job)))
        self.assertEqual(stages.ran, list(STAGES[1:]))
        checkpoint_statuses = [status for status, *_ in repo.checkpoints]
        self.assertEqual(checkpoint_statuses[-1], "persisting")
        self.assertNotIn("done", checkpoint_statuses)
        self.assertEqual(repo.finished[-1][0], "done")

    def test_cancel_is_terminal_without_stage(self):
        repo, stages = _Repo(_job(cancel_requested=True), heartbeat=False), _Stages()
        self.assertTrue(asyncio.run(ResearchWorker(repo, stages, lease_seconds=3).run_claimed(repo.job)))
        self.assertEqual(stages.ran, [])
        self.assertEqual(repo.finished, [("cancelled", None, None)])

    def test_two_workers_receive_only_one_claimed_job(self):
        class OneClaim(_Repo):
            def __init__(self):
                super().__init__(_job())
                self.claims = 0

            def claim(self, _owner, _lease):
                self.claims += 1
                return self.job if self.claims == 1 else None

        repo, stages = OneClaim(), _Stages()
        async def run_both():
            return await asyncio.gather(
                ResearchWorker(repo, stages, owner="a", lease_seconds=3).run_once(),
                ResearchWorker(repo, stages, owner="b", lease_seconds=3).run_once(),
            )

        first, second = asyncio.run(run_both())
        self.assertEqual((first, second).count(True), 1)
        self.assertEqual(stages.ran, list(STAGES))


class ResearchRepositoryTests(unittest.TestCase):
    """Repositori pada SQLite :memory: sungguhan (fungsi lease/fence diuji rinci di test_store)."""

    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.cid = db.insert("conversations", {})["id"]
        self.request = db.insert("messages", {"conversation_id": self.cid, "role": "user", "content": "riset"})["id"]
        self.repo = ResearchJobsRepository()

    def create(self, key="k1", **extra):
        payload = {"conversation_id": self.cid, "request_message_id": self.request, "query": "apa itu x",
                   "idempotency_key": key, "options": {"a": 1}, "budget": {}}
        payload.update(extra)
        return self.repo.create(payload)

    def test_create_is_idempotent_and_get_helpers_return_the_same_row(self):
        job = self.create()
        self.assertEqual(self.create()["id"], job["id"])
        self.assertEqual(self.repo.get(job["id"])["options"], {"a": 1})
        self.assertEqual(self.repo.get_owned(job["id"], "u-1")["id"], job["id"])
        self.assertEqual(self.repo.get_existing("u-1", "k1")["id"], job["id"])
        self.assertIsNone(self.repo.get("tidak-ada"))
        self.assertIsNone(self.repo.get_existing("u-1", "tidak-ada"))

    def test_create_enforces_the_active_job_limit(self):
        self.create("k1")
        self.create("k2")
        with self.assertRaises(PermissionError):
            self.create("k3")

    def test_claim_heartbeat_checkpoint_and_finish_follow_the_fence(self):
        job = self.create()
        claimed = self.repo.claim("worker", 30)
        self.assertEqual((claimed["id"], claimed["fence"]), (job["id"], 1))
        self.assertTrue(self.repo.heartbeat(job["id"], 1, 30))
        self.assertTrue(self.repo.checkpoint(job["id"], 1, "reading", {"step": 1}, {"done": 1}, {"calls": 2}))
        self.assertFalse(self.repo.heartbeat(job["id"], 99, 30))
        self.assertFalse(self.repo.finish(job["id"], 99, "done"))
        self.assertTrue(self.repo.finish(job["id"], 1, "done", None, None))
        self.assertEqual(self.repo.get(job["id"])["status"], "done")
        self.assertIsNone(self.repo.claim("worker", 30))

    def test_request_cancel_marks_job_and_unknown_job_is_false(self):
        job = self.create()
        self.assertTrue(self.repo.request_cancel(job["id"], "u-1"))
        self.assertTrue(self.repo.get(job["id"])["cancel_requested"])
        self.assertFalse(self.repo.request_cancel("tidak-ada", "u-1"))

    def test_discovery_returns_active_and_latest_terminal_newest_first(self):
        other = db.insert("conversations", {})["id"]
        db.insert("research_jobs", {"conversation_id": other, "idempotency_key": "lain", "query": "q"})
        old = db.insert("research_jobs", {"conversation_id": self.cid, "idempotency_key": "old", "query": "q", "status": "failed",
                                          "completed_at": db.now_iso(), "created_at": "2026-10-09T10:00:00.000000+00:00"})
        done = db.insert("research_jobs", {"conversation_id": self.cid, "idempotency_key": "done", "query": "q", "status": "done",
                                           "completed_at": db.now_iso(), "created_at": "2026-10-09T13:00:00.000000+00:00"})
        active = db.insert("research_jobs", {"conversation_id": self.cid, "idempotency_key": "act", "query": "q", "status": "persisting",
                                             "created_at": "2026-10-09T12:00:00.000000+00:00"})
        rows = self.repo.list_owned(self.cid, "u-1")
        self.assertEqual([row["id"] for row in rows], [done["id"], active["id"]])  # hanya 1 terminal terbaru; job percakapan lain tidak ikut
        self.assertNotIn(old["id"], [row["id"] for row in rows])

    def test_discovery_caps_active_jobs_at_four(self):
        for index in range(6):
            db.insert("research_jobs", {"conversation_id": self.cid, "idempotency_key": f"a{index}", "query": "q"})
        self.assertEqual(len(self.repo.list_owned(self.cid, "u-1")), 4)

    def test_database_failure_during_claim_is_fail_closed_but_worker_stays_alive(self):
        self.create()
        with mock.patch.object(rpc, "research_job_claim", side_effect=TimeoutError("offline")):
            self.assertIsNone(self.repo.claim("worker", 30))
        self.assertTrue(self.repo.available())
        with mock.patch.object(rpc, "research_job_heartbeat", side_effect=TimeoutError("offline")):
            self.assertFalse(self.repo.heartbeat("job-1", 1, 30))
        self.assertTrue(self.repo.available())

    def test_missing_table_disables_worker_until_restart(self):
        db.execute("DROP TABLE research_jobs")
        self.assertIsNone(self.repo.claim("worker", 30))
        self.assertFalse(self.repo.available())
        self.assertFalse(self.repo.heartbeat("job-1", 1, 30))


class ResearchBudgetTests(unittest.TestCase):
    def test_never_consumes_over_any_cap(self):
        limits = ResearchBudgetLimits(max_subquestions=1, max_searches=2, max_fetches=1, max_provider_calls=1, time_cap_seconds=60)
        budget = ResearchBudget(limits=limits)
        self.assertTrue(budget.consume("searches", 2))
        self.assertFalse(budget.consume("searches"))
        self.assertEqual(budget.snapshot()["used"]["searches"], 2)
        self.assertEqual(budget.exhausted_reason, "searches_cap")


if __name__ == "__main__":
    unittest.main()
