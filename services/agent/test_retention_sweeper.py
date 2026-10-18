"""Phase 270: penyapu retensi (pending_tool_calls > 7 hari, visual_events > 90 hari) idempoten, aman gagal, dan terpasang di lifespan."""

import asyncio
import os
import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest import mock

import retention_sweeper

NOW = datetime(2026, 10, 8, 12, 0, tzinfo=timezone.utc)


def iso(days_ago: float) -> str:
    return (NOW - timedelta(days=days_ago)).isoformat()


class FakeQuery:
    """Peniru rantai query builder Supabase di atas daftar dict (cukup untuk select/lt/order/limit/update/delete/eq/in_)."""

    def __init__(self, client: "FakeClient", table: str) -> None:
        self.client, self.table = client, table
        self.op = "select"
        self.payload: dict = {}
        self.filters: list = []
        self.max_rows: int | None = None

    def select(self, *_a):
        self.op = "select"
        return self

    def update(self, payload):
        self.op, self.payload = "update", payload
        return self

    def delete(self):
        self.op = "delete"
        return self

    def lt(self, column, value):
        self.filters.append(lambda row, c=column, v=value: row[c] < v)
        return self

    def eq(self, column, value):
        self.filters.append(lambda row, c=column, v=value: row.get(c) == v)
        return self

    def in_(self, column, values):
        self.filters.append(lambda row, c=column, v=tuple(values): row.get(c) in v)
        return self

    def order(self, *_a, **_k):
        return self

    def limit(self, count):
        self.max_rows = count
        return self

    def execute(self):
        self.client.calls.append((self.table, self.op))
        failure = self.client.failures.get((self.table, self.op))
        if failure:
            raise failure
        rows = self.client.tables.setdefault(self.table, [])
        matched = [row for row in rows if all(f(row) for f in self.filters)]
        if self.max_rows is not None:
            matched = matched[: self.max_rows]
        if self.op == "select":
            return SimpleNamespace(data=[dict(row) for row in matched])
        if self.op == "update":
            for row in matched:
                row.update(self.payload)
            return SimpleNamespace(data=[dict(row) for row in matched])
        for row in matched:
            rows.remove(row)
        return SimpleNamespace(data=[dict(row) for row in matched])


class FakeClient:
    def __init__(self) -> None:
        self.tables: dict[str, list[dict]] = {}
        self.failures: dict[tuple[str, str], Exception] = {}
        self.calls: list[tuple[str, str]] = []

    def table(self, name: str) -> FakeQuery:
        return FakeQuery(self, name)


class RetentionSweeperTests(unittest.TestCase):
    def setUp(self) -> None:
        patcher = mock.patch.dict(os.environ, {"RETENTION_SWEEP_ENABLED": "true"})
        patcher.start()
        self.addCleanup(patcher.stop)
        for name in ("PENDING_TOOL_CALL_RETENTION_DAYS", "VISUAL_EVENTS_RETENTION_DAYS", "RETENTION_SWEEP_INTERVAL_HOURS"):
            os.environ.pop(name, None)
        self.client = FakeClient()
        self.client.tables["pending_tool_calls"] = [
            {"id": "old", "conversation_id": "c-old", "updated_at": iso(8)},
            {"id": "edge", "conversation_id": "c-edge", "updated_at": iso(6.9)},
            {"id": "fresh", "conversation_id": "c-fresh", "updated_at": iso(0.1)},
        ]
        self.client.tables["conversations"] = [
            {"id": "c-old", "ai_status": "awaiting_input"},
            {"id": "c-edge", "ai_status": "awaiting_input"},
            {"id": "c-fresh", "ai_status": "awaiting_input"},
        ]
        self.client.tables["visual_events"] = [
            {"id": "v-old", "created_at": iso(91)},
            {"id": "v-edge", "created_at": iso(89)},
            {"id": "v-new", "created_at": iso(1)},
        ]

    def ids(self, table: str) -> set[str]:
        return {row["id"] for row in self.client.tables[table]}

    def test_removes_only_expired_rows_and_resets_status_before_deleting(self) -> None:
        counts = retention_sweeper.sweep_once(self.client, NOW)
        self.assertEqual(counts, {"pending_calls": 1, "status_reset": 1, "visual_events": 1, "failed": 0})
        self.assertEqual(self.ids("pending_tool_calls"), {"edge", "fresh"})
        self.assertEqual(self.ids("visual_events"), {"v-edge", "v-new"})
        status = {row["id"]: row["ai_status"] for row in self.client.tables["conversations"]}
        self.assertEqual(status, {"c-old": "idle", "c-edge": "awaiting_input", "c-fresh": "awaiting_input"})
        order = [call for call in self.client.calls if call[0] in {"conversations", "pending_tool_calls"} and call[1] in {"update", "delete"}]
        self.assertEqual(order, [("conversations", "update"), ("pending_tool_calls", "delete")])

    def test_status_reset_does_not_touch_other_states(self) -> None:
        self.client.tables["conversations"][0]["ai_status"] = "generating"
        retention_sweeper.sweep_once(self.client, NOW)
        self.assertEqual(self.client.tables["conversations"][0]["ai_status"], "generating")

    def test_second_run_is_a_no_op(self) -> None:
        retention_sweeper.sweep_once(self.client, NOW)
        again = retention_sweeper.sweep_once(self.client, NOW)
        self.assertEqual(again, {"pending_calls": 0, "status_reset": 0, "visual_events": 0, "failed": 0})

    def test_failed_status_reset_keeps_the_pending_row_for_retry(self) -> None:
        self.client.failures[("conversations", "update")] = RuntimeError("db down")
        with self.assertLogs("retention_sweeper", "WARNING") as logs:
            counts = retention_sweeper.sweep_once(self.client, NOW)
        self.assertEqual(counts["pending_calls"], 0)
        self.assertEqual(counts["failed"], 1)
        self.assertIn("old", self.ids("pending_tool_calls"))
        self.assertNotIn("db down", "\n".join(logs.output))
        del self.client.failures[("conversations", "update")]
        self.assertEqual(retention_sweeper.sweep_once(self.client, NOW)["pending_calls"], 1)

    def test_missing_visual_events_table_is_reported_without_crashing(self) -> None:
        self.client.failures[("visual_events", "select")] = RuntimeError("relation does not exist")
        with self.assertLogs("retention_sweeper", "WARNING"):
            counts = retention_sweeper.sweep_once(self.client, NOW)
        self.assertEqual(counts["failed"], 1)
        self.assertEqual(counts["pending_calls"], 1)

    def test_visual_events_are_drained_in_bounded_batches(self) -> None:
        self.client.tables["visual_events"] = [{"id": f"v{index}", "created_at": iso(120)} for index in range(450)]
        with mock.patch.object(retention_sweeper, "BATCH", 100), mock.patch.object(retention_sweeper, "MAX_BATCHES_PER_ROUND", 3):
            counts = retention_sweeper.sweep_once(self.client, NOW)
        self.assertEqual(counts["visual_events"], 300)
        self.assertEqual(len(self.client.tables["visual_events"]), 150)

    def test_retention_days_are_configurable_and_zero_disables_a_step(self) -> None:
        with mock.patch.dict(os.environ, {"PENDING_TOOL_CALL_RETENTION_DAYS": "0", "VISUAL_EVENTS_RETENTION_DAYS": "30"}):
            counts = retention_sweeper.sweep_once(self.client, NOW)
        self.assertEqual(counts["pending_calls"], 0)
        self.assertEqual(self.ids("pending_tool_calls"), {"old", "edge", "fresh"})
        self.assertEqual(self.ids("visual_events"), {"v-new"})

    def test_kill_switch_does_nothing(self) -> None:
        with mock.patch.dict(os.environ, {"RETENTION_SWEEP_ENABLED": "false"}):
            counts = retention_sweeper.sweep_once(self.client, NOW)
        self.assertEqual(sum(counts.values()), 0)
        self.assertEqual(self.client.calls, [])

    def test_invalid_environment_values_fall_back_to_defaults(self) -> None:
        with mock.patch.dict(os.environ, {"PENDING_TOOL_CALL_RETENTION_DAYS": "x", "VISUAL_EVENTS_RETENTION_DAYS": "", "RETENTION_SWEEP_INTERVAL_HOURS": "abc"}):
            self.assertEqual(retention_sweeper.pending_retention_days(), 7)
            self.assertEqual(retention_sweeper.visual_events_retention_days(), 90)
            self.assertEqual(retention_sweeper.interval_seconds(), 6 * 3600)

    def test_loop_survives_a_failing_round(self) -> None:
        async def run() -> int:
            calls = 0

            def boom() -> dict:
                nonlocal calls
                calls += 1
                raise RuntimeError("down")

            real_sleep = asyncio.sleep

            async def stop_after_two(_seconds: float) -> None:
                if calls >= 2:
                    raise asyncio.CancelledError
                await real_sleep(0)

            with mock.patch.object(retention_sweeper, "sweep_once", boom), mock.patch.object(retention_sweeper.asyncio, "sleep", stop_after_two):
                with self.assertLogs("retention_sweeper", "WARNING"):
                    with self.assertRaises(asyncio.CancelledError):
                        await retention_sweeper.sweeper_loop()
            return calls

        self.assertEqual(asyncio.run(run()), 2)


class LifespanWiringTests(unittest.TestCase):
    def test_lifespan_starts_and_cancels_the_retention_sweeper_when_enabled(self) -> None:
        import main

        async def run() -> tuple[bool, bool]:
            started = asyncio.Event()

            async def fake_loop() -> None:
                started.set()
                await asyncio.sleep(3600)

            with mock.patch.dict(os.environ, {"RETENTION_SWEEP_ENABLED": "true"}), \
                    mock.patch.object(main.retention_sweeper, "sweeper_loop", fake_loop), \
                    mock.patch.object(main, "sweep_enabled", return_value=False), \
                    mock.patch.object(main, "ai_status_sweep_enabled", return_value=False), \
                    mock.patch("ai_generated_sweeper.sweep_enabled", return_value=False):
                async with main.lifespan(main.app):
                    await asyncio.wait_for(started.wait(), 2)
                    task = main.app.state.retention_sweeper
                    running = not task.done()
                return running, task.cancelled() or task.done()

        running, finished = asyncio.run(run())
        self.assertTrue(running)
        self.assertTrue(finished)

    def test_lifespan_skips_it_when_disabled(self) -> None:
        import main

        async def run() -> object:
            with mock.patch.dict(os.environ, {"RETENTION_SWEEP_ENABLED": "false"}), \
                    mock.patch.object(main, "sweep_enabled", return_value=False), \
                    mock.patch.object(main, "ai_status_sweep_enabled", return_value=False), \
                    mock.patch("ai_generated_sweeper.sweep_enabled", return_value=False):
                async with main.lifespan(main.app):
                    return main.app.state.retention_sweeper

        self.assertIsNone(asyncio.run(run()))


if __name__ == "__main__":
    unittest.main()
