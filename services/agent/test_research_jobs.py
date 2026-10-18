"""Kontrak offline worker riset: lease fenced, restart, cancel, dan anggaran."""

import asyncio
import unittest
from types import SimpleNamespace
from unittest import mock

from research.budget import ResearchBudget, ResearchBudgetLimits
from research.jobs import ResearchJobsRepository
from research.worker import ResearchWorker
from research.stages import STAGES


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
    def test_discovery_filters_owner_conversation_status_and_bounds_terminal_separately(self):
        class Query:
            def __init__(self, rows):
                self.rows = rows
                self.calls = []

            def __getattr__(self, name):
                def call(*args, **kwargs):
                    self.calls.append((name, args, kwargs))
                    return SimpleNamespace(data=self.rows) if name == "execute" else self
                return call

        active = Query([{"id": "active", "created_at": "2026-10-09T12:00:00Z"}])
        terminal = Query([{"id": "done", "created_at": "2026-10-09T13:00:00Z"}])
        client = mock.Mock()
        client.table.side_effect = [active, terminal]
        rows = ResearchJobsRepository(client).list_owned("c-1", "u-1")
        self.assertEqual([row["id"] for row in rows], ["done", "active"])
        for query, limit in ((active, 4), (terminal, 1)):
            self.assertIn(("eq", ("conversation_id", "c-1"), {}), query.calls)
            self.assertIn(("eq", ("user_id", "u-1"), {}), query.calls)
            self.assertIn(("limit", (limit,), {}), query.calls)
            self.assertIn(("order", ("created_at",), {"desc": True}), query.calls)
        self.assertIn(("in_", ("status", ("done", "failed", "cancelled")), {}), terminal.calls)
        active_statuses = next(args[1] for name, args, _ in active.calls if name == "in_")
        self.assertEqual(set(active_statuses), {"queued", *STAGES})

    def test_db_timeout_claim_is_fail_closed(self):
        client = mock.Mock()
        client.table.return_value.select.return_value.limit.return_value.execute.return_value = SimpleNamespace(data=[])
        client.rpc.return_value.execute.side_effect = TimeoutError("offline")
        repo = ResearchJobsRepository(client)
        self.assertIsNone(repo.claim("worker", 30))
        # Galat sementara: klaim ini gagal-tertutup, tetapi worker tetap hidup untuk klaim berikutnya.
        self.assertTrue(repo.available())
        self.assertFalse(repo.heartbeat("job-1", 1, 30))
        self.assertTrue(repo.available())

    def test_discovery_transition_between_queries_keeps_terminal_snapshot_once(self):
        def query_for(row):
            query = mock.Mock()
            query.select.return_value = query
            query.eq.return_value = query
            query.in_.return_value = query
            query.order.return_value = query
            query.limit.return_value = query
            query.execute.return_value = SimpleNamespace(data=[row])
            return query

        client = mock.Mock()
        client.table.side_effect = [query_for({"id": "job", "status": "persisting"}), query_for({"id": "job", "status": "done"})]
        self.assertEqual(ResearchJobsRepository(client).list_owned("c-1", "u-1"), [{"id": "job", "status": "done"}])

    def test_missing_rpc_disables_worker_until_restart(self):
        client = mock.Mock()
        client.table.return_value.select.return_value.limit.return_value.execute.return_value = SimpleNamespace(data=[])
        client.rpc.return_value.execute.side_effect = Exception("PGRST202 Could not find the function research_job_claim")
        repo = ResearchJobsRepository(client)
        self.assertIsNone(repo.claim("worker", 30))
        self.assertFalse(repo.available())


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
