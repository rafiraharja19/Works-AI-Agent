"""Tool todo + kartu progres (15.5-a): satu daftar per percakapan, divalidasi, tidak tersedia untuk subagent dan incognito."""

import unittest

from fastapi.testclient import TestClient

import capabilities
import main
import run_context
import subagents
import tools_todo
from store import audit, db


class TodoCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)

    def call(self, items, *, conversation="c1", subagent=False, task="t1"):
        token = run_context.set_current(run_context.RunContext(task_id=task, conversation_id=conversation, subagent=subagent))
        try:
            return tools_todo.dispatch_todo_tool_call("todo", {"items": items})[0]
        finally:
            run_context._current.reset(token)


def make_conversation() -> str:
    conversation_id = db.new_id()
    db.execute("INSERT INTO conversations (id, title, created_at, updated_at) VALUES (?, 'x', ?, ?)", (conversation_id, db.now_iso(), db.now_iso()))
    return conversation_id


class ToolTests(TodoCase):
    def setUp(self):
        super().setUp()
        self.cid = make_conversation()

    def test_the_whole_list_is_saved_and_replaced_on_each_call(self):  # C12-19
        first = self.call([{"content": "Baca berkas", "status": "in_progress"}, {"content": "Tulis ringkasan", "status": "pending"}], conversation=self.cid)
        self.assertEqual((first["ok"], first["completed"], first["total"]), (True, 0, 2))
        self.call([{"content": "Baca berkas", "status": "completed"}, {"content": "Tulis ringkasan", "status": "in_progress"}], conversation=self.cid)
        items = tools_todo.get(self.cid)["items"]
        self.assertEqual([i["status"] for i in items], ["completed", "in_progress"])

    def test_an_empty_list_clears_it(self):  # C12-19
        self.call([{"content": "Satu", "status": "pending"}], conversation=self.cid)
        self.call([], conversation=self.cid)
        self.assertEqual(tools_todo.get(self.cid), {"items": [], "updated_at": None})

    def test_invalid_lists_are_rejected_and_leave_the_old_list_alone(self):  # C12-19
        self.call([{"content": "Awal", "status": "pending"}], conversation=self.cid)
        bad = [
            "bukan list",
            [{"content": "", "status": "pending"}],
            [{"content": "x" * 201, "status": "pending"}],
            [{"content": "ok", "status": "selesai"}],
            [{"content": "a", "status": "in_progress"}, {"content": "b", "status": "in_progress"}],
            [{"content": f"butir {i}", "status": "pending"} for i in range(21)],
            ["string"],
        ]
        for items in bad:
            self.assertEqual(self.call(items, conversation=self.cid)["error"], "invalid_arguments", items)
        self.assertEqual(tools_todo.get(self.cid)["items"][0]["content"], "Awal")

    def test_secrets_in_items_are_redacted(self):  # C12-19
        self.call([{"content": "Pakai token sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", "status": "pending"}], conversation=self.cid)
        self.assertNotIn("AAAAAAAAAAAAAAAAAAAA", tools_todo.get(self.cid)["items"][0]["content"])

    def test_lists_are_per_conversation_and_follow_its_deletion(self):  # C12-19
        other = make_conversation()
        self.call([{"content": "Punya satu", "status": "pending"}], conversation=self.cid)
        self.assertEqual(tools_todo.get(other)["items"], [])
        db.execute("DELETE FROM conversations WHERE id = ?", (self.cid,))
        self.assertEqual(tools_todo.get(self.cid)["items"], [])

    def test_no_conversation_means_no_list(self):  # C12-19
        self.assertEqual(self.call([{"content": "x", "status": "pending"}], conversation=None)["error"], "no_conversation")

    def test_a_call_is_audited(self):  # C12-19
        self.call([{"content": "Satu", "status": "pending"}], conversation=self.cid)
        self.assertEqual(audit.recent(1, "todo")[0]["decision"], "executed")


class SubagentAndModeTests(TodoCase):
    def test_subagents_cannot_select_or_use_the_tool(self):  # C12-19
        self.assertNotIn("todo", subagents.selectable_tool_names())
        locked = [item for item in subagents.catalog() if item["name"] == "todo"]
        self.assertEqual([(i["selectable"], i["source"]) for i in locked], [(False, "locked")])
        self.assertNotIn("todo", subagents._declaration_index())
        cid = make_conversation()
        self.assertEqual(self.call([{"content": "x", "status": "pending"}], conversation=cid, subagent=True)["error"], "not_available")
        self.assertEqual(tools_todo.get(cid)["items"], [])

    def test_the_main_agent_gets_the_tool_but_incognito_gets_none(self):  # C12-19
        names = [d.name for tool in capabilities.gather("halo", True).tools() for d in tool.function_declarations]
        self.assertIn("todo", names)
        self.assertEqual(capabilities.gather("halo", False).tools(), [])


class ApiTests(TodoCase):
    def setUp(self):
        super().setUp()
        self.client = TestClient(main.app)

    def test_the_progress_card_reads_the_list(self):  # C12-19
        cid = make_conversation()
        self.assertEqual(self.client.get(f"/api/conversations/{cid}/todo").json(), {"items": [], "updated_at": None})
        self.call([{"content": "Satu", "status": "completed"}, {"content": "Dua", "status": "pending"}], conversation=cid)
        body = self.client.get(f"/api/conversations/{cid}/todo").json()
        self.assertEqual([i["content"] for i in body["items"]], ["Satu", "Dua"])
        self.assertTrue(body["updated_at"])

    def test_unknown_conversation_is_404(self):  # C12-19
        self.assertEqual(self.client.get("/api/conversations/nope/todo").status_code, 404)


if __name__ == "__main__":
    unittest.main()
