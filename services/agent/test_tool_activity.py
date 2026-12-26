"""14b.B4a: frame tool_activity dari loop agen, penyimpanan bersama pesan, redaksi."""

import unittest
from unittest import mock

import conversations
from chat_pipeline.finalize import ResponseFinalizer
from response_telemetry import ResponseTelemetry
from store import db
from tool_activity import ActivityTracker, kind_for, summary_for


def finalizer(v2=False):
    return ResponseFinalizer(protocol_version=2 if v2 else 1, telemetry=ResponseTelemetry(), web_search_tool_names={"web_search"})


class TrackerTests(unittest.TestCase):
    def test_kinds_and_summaries(self):
        self.assertEqual([kind_for(n) for n in ("run_shell", "read_file", "edit", "write_file", "web_search", "web_extract", "mcp_call", "memory_save", "nope")],
                         ["shell", "read", "edit", "write", "search", "fetch", "mcp", "memory", "other"])
        self.assertEqual(summary_for("run_shell", "shell", {"command": "npm  test"}), "Run command npm test")
        self.assertLessEqual(len(summary_for("read_file", "read", {"path": "x" * 500})), 160)

    def test_shell_failure_gets_exit_code_stats_and_redaction(self):
        tracker = ActivityTracker()
        running = tracker.call("run_shell", {"command": "curl -H 'Authorization: Bearer sk-abcdefghijklmnopqrstuvwxyz123456' x"}, "c1")
        self.assertEqual((running["status"], running["kind"]), ("running", "shell"))
        self.assertNotIn("sk-abcdefghijklmnop", running["target"] + running["input_summary"])
        done = tracker.result("c1", {"exit_code": 1, "summary": "boom", "output_id": "o1"}, 1234)
        self.assertEqual((done["status"], done["exit_code"], done["error_code"], done["duration_ms"], done["shell_output_id"]), ("error", 1, "exit_nonzero", 1234, "o1"))
        self.assertEqual(done["result_preview"], "boom")

    def test_edit_stats_error_code_and_preview_limit(self):
        tracker = ActivityTracker()
        tracker.call("edit", {"path": "a.py"}, "e1")
        done = tracker.result("e1", {"diff": "--- a\n+++ b\n-old\n+new\n+more\n"}, 5)
        self.assertEqual(done["stats"], {"lines_added": 2, "lines_removed": 1})
        tracker.call("read_file", {"path": "b"}, "r1")
        failed = tracker.result("r1", {"error": "not_found", "message": "x" * 5000}, 1)
        self.assertEqual((failed["status"], failed["error_code"]), ("error", "not_found"))
        self.assertLessEqual(len(failed["result_preview"]), 2048)

    def test_mcp_server_waiting_and_open_calls_closed(self):
        tracker = ActivityTracker()
        frame = tracker.call("mcp_call", {"server": "github", "tool": "list"}, "m1")
        self.assertEqual((frame["server"], frame["target"]), ("github", "github · list"))
        self.assertEqual(tracker.waiting("m1")["status"], "waiting_approval")
        self.assertEqual([f["status"] for f in tracker.finish_open()], ["cancelled"])
        self.assertIsNone(tracker.result("unknown", {}, 1))


class DelegatePreviewTests(unittest.TestCase):
    def preview(self, results):
        tracker = ActivityTracker()
        tracker.call("delegate", {}, "c1")
        return tracker.result("c1", {"results": results})["result_preview"]

    def test_delegate_preview_shows_the_owner_view(self):
        text = "RESULT: Friday.\nDONE: read\nFOUND: none\nREMAINING: none\nEVIDENCE: none"
        self.assertEqual(self.preview([{"task": "a", "status": "completed", "result": text}]), "Friday.")
        two = self.preview([{"task": "a", "status": "completed", "result": text}, {"task": "b", "status": "failed", "error": "RuntimeError"}])
        self.assertEqual(two, "1. a\nFriday.\n\n2. b\n(failed: RuntimeError)")


class FinalizerTests(unittest.TestCase):
    def test_frames_in_order_and_old_tuples_still_work(self):
        fin = finalizer()
        frames = fin.accept_item(("__tool_call__", "web_search", {"query": "kucing"}, "w1"))
        self.assertEqual([f["type"] for f in frames], ["status", "tool_activity"])
        frames = fin.accept_item(("__tool_result__", "web_search", {"results": [], "images": []}, "w1", 40))
        self.assertEqual((frames[0]["status"], frames[0]["duration_ms"]), ("ok", 40))
        self.assertEqual(fin.accept_item(("__tool_call__", "read_file")), [])  # bentuk lama: tanpa argumen/id
        self.assertEqual(fin.accept_item(("__tool_result__", "read_file", {"content": "x"})), [])
        self.assertEqual(len(fin.activity.items), 1)

    def test_auto_run_marks_frame(self):
        fin = finalizer()
        fin.accept_item(("__tool_call__", "run_shell", {"command": "ls"}, "a1"))
        frames = fin.accept_item(("__tool_result__", "run_shell", {"exit_code": 0, "auto_source": "rule"}, "a1", 3))
        self.assertTrue(frames[0]["auto"])
        self.assertEqual(frames[1], {"type": "status", "stage": "auto_run"})

    def test_waiting_item_is_not_treated_as_text(self):
        fin = finalizer()
        fin.accept_item(("__tool_call__", "write_file", {"path": "a"}, "p1"))
        frames = fin.accept_item(("__tool_waiting__", "write_file", "p1"))
        self.assertEqual(frames[0]["status"], "waiting_approval")
        self.assertEqual(fin.accumulated, "")


class StateFrameTests(unittest.TestCase):
    def test_todo_and_background_results_emit_state_frames(self):
        fin = finalizer()
        fin.accept_item(("__tool_call__", "todo", {}, "d1"))
        frames = fin.accept_item(("__tool_result__", "todo", {"ok": True, "items": [{"content": "a", "status": "pending"}], "completed": 0, "total": 1}, "d1", 2))
        self.assertEqual(frames[0], {"type": "todo_update", "items": [{"content": "a", "status": "pending"}]})
        fin.accept_item(("__tool_call__", "delegate", {}, "d2"))
        frames = fin.accept_item(("__tool_result__", "delegate", {"status": "started", "background_id": "b1", "tasks": 2}, "d2", 2))
        self.assertEqual(frames[0], {"type": "background_update", "id": "b1", "title": "2 subagent task(s)", "status": "running"})
        fin.accept_item(("__tool_call__", "todo", {}, "d3"))
        self.assertEqual([f["type"] for f in fin.accept_item(("__tool_result__", "todo", {"error": "invalid_arguments"}, "d3", 1))], ["tool_activity"])


class GoalFrameTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)

    def test_goal_frame_reflects_the_row(self):
        import goal

        cid = db.insert("conversations", {})["id"]
        self.assertIsNone(goal.frame(cid))
        goal.set_goal(cid, "Selesaikan laporan")
        goal.turn_started(cid)
        self.assertEqual(goal.frame(cid), {"type": "goal_update", "phase": "working", "step": 0, "max_steps": 30, "reason": ""})


class PersistTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)

    def test_activity_is_stored_and_reloaded_identically(self):
        tracker = ActivityTracker()
        tracker.call("run_shell", {"command": "ls"}, "c1")
        tracker.result("c1", {"exit_code": 0, "summary": "ok"}, 12)
        cid = db.insert("conversations", {})["id"]
        saved = conversations.insert_message(cid, "assistant", "selesai", tool_activity=tracker.items)
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (saved["id"], cid))
        path = db.rows("SELECT id FROM messages WHERE conversation_id = ?", (cid,))
        from store import chat_data

        loaded = chat_data.active_path(cid)[0]["tool_activity"]
        self.assertEqual(loaded, tracker.items)
        self.assertIsNone(conversations.insert_message(cid, "assistant", "tanpa tool").get("tool_activity"))


if __name__ == "__main__":
    unittest.main()
