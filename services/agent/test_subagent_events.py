"""14b.B4b: langkah per run subagen tercatat (frame tool_activity) dan satu run bisa dihentikan tanpa menyentuh yang lain."""

import threading
import unittest

from fastapi.testclient import TestClient

import main
import subagents
from test_subagents import DbCase, PARENT
from store import db
from test_subagents import task
from agent_context import handoff


def stepping_runner(**kwargs):
    instruction = handoff.goal_of(kwargs["contents"][0]["text"])
    yield ("__tool_call__", "web_search", {"query": instruction}, "k1")
    yield ("__tool_result__", "web_search", {"results": []}, "k1", 7)
    yield "selesai " + instruction


class SubagentEventTests(DbCase):
    def test_steps_are_recorded_and_exposed(self):
        response, _ = subagents.dispatch_delegate_tool_call("delegate", {"tasks": [task("kucing")]}, runner=stepping_runner)
        result = response["results"][0]
        self.assertEqual(result["status"], "completed")
        client = TestClient(main.app)
        body = client.get(f"/api/subagents/runs/{result['run_id']}/events").json()
        self.assertEqual(body["status"], "completed")
        self.assertEqual([(e["type"], e["name"], e["status"]) for e in body["events"]], [("tool_activity", "web_search", "running"), ("tool_activity", "web_search", "ok")])
        self.assertEqual(client.get(f"/api/subagents/runs/{result['run_id']}/events?after={body['events'][0]['seq']}").json()["events"][0]["duration_ms"], 7)
        self.assertEqual(client.get("/api/subagents/runs/nope/events").status_code, 404)

    def test_stop_cancels_only_that_run(self):
        started, release = threading.Barrier(3), threading.Event()
        runs = {}

        def runner(**kwargs):
            instruction = handoff.goal_of(kwargs["contents"][0]["text"])
            started.wait(timeout=5)
            if instruction == "a":
                runs["a"] = db.scalar("SELECT id FROM subagent_runs WHERE instruction LIKE 'Goal: a%'")
            release.wait(timeout=5)
            for index in range(50):
                yield ("__tool_call__", "web_search", {"query": str(index)}, f"c{index}")
            yield "tuntas " + instruction

        outcome = {}
        worker = threading.Thread(target=lambda: outcome.update(r=subagents.dispatch_delegate_tool_call("delegate", {"tasks": [task("a"), task("b")]}, runner=runner)[0]))
        worker.start()
        started.wait(timeout=5)
        client = TestClient(main.app)
        run_a = db.scalar("SELECT id FROM subagent_runs WHERE instruction LIKE 'Goal: a%'")
        self.assertEqual(client.post(f"/api/subagents/runs/{run_a}/stop").json(), {"stopping": True})
        release.set()
        worker.join(timeout=10)
        self.assertEqual([r["status"] for r in outcome["r"]["results"]], ["cancelled", "completed"])
        self.assertEqual(client.post(f"/api/subagents/runs/{run_a}/stop").status_code, 409)  # sudah selesai
        self.assertEqual(client.post("/api/subagents/runs/nope/stop").status_code, 404)

    def test_delegate_result_becomes_subagent_activity_frames(self):
        from chat_pipeline.finalize import ResponseFinalizer
        from response_telemetry import ResponseTelemetry

        fin = ResponseFinalizer(protocol_version=1, telemetry=ResponseTelemetry())
        fin.accept_item(("__tool_call__", "delegate", {}, "x"))
        response, _ = subagents.dispatch_delegate_tool_call("delegate", {"tasks": [task("kucing")]}, runner=stepping_runner)
        frames = fin.accept_item(("__tool_result__", "delegate", response, "x", 5))
        self.assertEqual(frames[0]["type"], "subagent_activity")
        self.assertEqual(frames[0]["run_id"], response["results"][0]["run_id"])
        self.assertEqual(frames[0]["task"], "kucing")

    def test_task_title_truncates_and_events_carry_task(self):
        self.assertEqual(len(subagents.task_title("a  b\n" + "x" * 300)), 120)
        self.assertEqual(subagents.task_title("a\n\nb\n\n<subagent_result profile=\"p\">z"), "a b")
        response, _ = subagents.dispatch_delegate_tool_call("delegate", {"tasks": [task("cari kucing")]}, runner=stepping_runner)
        events = subagents.store.list_events(response["results"][0]["run_id"])
        self.assertTrue(events and all(e["task"] == "cari kucing" for e in events))


if __name__ == "__main__":
    unittest.main()
