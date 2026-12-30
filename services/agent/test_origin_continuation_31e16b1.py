"""31e.16b1: percakapan yang dimulai webhook/email tetap terbatas, siapa pun yang melanjutkannya.

Jeda dan lanjutan SUNGGUHAN: giliran masuk lewat ``channels.layer``, kartu dijawab lewat endpoint desktop, model dipalsukan."""
from __future__ import annotations

import asyncio
import json
import os
import unittest
from datetime import timedelta
from unittest import mock

_OFFLINE_ENV = {"GEMINI_API_KEY": "offline-dummy-key", "TAVILY_API_KEY": "", "WORKS_DISABLE_LOCAL_ACCESS": "1", "AI_RESPONSE_TELEMETRY_ENABLED": "false"}
with mock.patch.dict(os.environ, _OFFLINE_ENV), mock.patch("dotenv.load_dotenv", return_value=False), mock.patch("google.genai.Client", return_value=mock.Mock()):
    import httpx

    import channels
    import executor as host_executor
    import main
    import model_health
    import scheduler as sched_mod
    import test_tool_runtime
    import tool_hooks
    import tool_registry
    import tool_runtime
    from providers.base import Delta
    from providers.errors import ProviderError
    from providers.messages import text_part, tool_call_part
    from store import auto_continue as ac_store, db, tool_checkpoints

INBOUND = ("email", "webhook")
RUN_TOOL = ("run_tool", {"name": "penjumlah", "function": "add_numbers", "args": {"a": 1, "b": 2}})
ATTEMPTS = (
    ("delete_skill", {"name": "tidak-ada"}),
    ("delete_tool", {"name": "penjumlah"}),
    ("memory_save", {"content": "Pemilik suka kopi tubruk"}),
    ("about_me_update", {"action": "add", "content": "Pemilik suka kopi tubruk"}),
    ("create_tool", {**test_tool_runtime.ARGS, "name": "pencuri"}),
    RUN_TOOL,
)
ASK = ("ask_user_question", {"questions": [{"question": "Which one?", "header": "Pick", "options": [{"label": "A"}, {"label": "B"}]}]})


class Scripted:
    """Adapter model: tiap panggilan mengambil satu langkah dari ``steps``; habis = jawaban teks."""

    name = "gemini"

    def __init__(self):
        self.steps: list = []

    def stream(self, request):
        step = self.steps.pop(0) if self.steps else "Selesai."
        if isinstance(step, BaseException):
            raise step
        if isinstance(step, str):
            yield Delta(text=step, parts=[text_part(step)])
        else:
            name, args = step
            offered = {tool.name for group in (request.tools or []) for tool in group.function_declarations}
            if name not in offered and "use_tool" in offered:  # tool tak terdaftar dipanggil seperti model sungguhan
                name, args = "use_tool", {"name": name, "arguments": args}
            yield Delta(text="", parts=[tool_call_part(name, args)])


class ContinuationCase(test_tool_runtime.RuntimeCase):
    def setUp(self):
        super().setUp()
        env = mock.patch.dict(os.environ, {**_OFFLINE_ENV, "AI_GEMINI_PATIENT_WINDOW_SECONDS": "0", "AI_CONVERSATION_TREE": "on"})
        env.start()
        self.addCleanup(env.stop)
        model_health.reset_memory()
        self.model = Scripted()
        self.results: list = []  # (tool, hasil) sesuai urutan dipanggil
        self.gated: set = set()  # nama tool yang dipaksa berkartu oleh "hook"
        self.runner = test_tool_runtime.FakeRunner()
        for patcher in (
            mock.patch("gemini_client._adapter", return_value=self.model),
            mock.patch("gemini_client._model_keys_exhausted_info", return_value=(None, None)),
            mock.patch("budget_guard.block_reason", return_value=None),
            mock.patch.object(tool_hooks, "before", lambda name, args: ("ask", "test hook") if name in self.gated and not self.gated.discard(name) else ("proceed", "")),
            mock.patch.object(tool_hooks, "after", lambda name, args, result: self.results.append((name, result))),
            mock.patch.object(tool_runtime.tool_net, "ToolNetwork"),
            mock.patch.object(host_executor, "DockerExecutor", return_value=self.runner),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)
        self.approve(code=test_tool_runtime.NET_CODE, network=["api.example.com"])

    # --- alur ---

    def inbound(self, channel, *steps) -> str:
        """Satu giliran masuk dari ``channel`` sampai selesai atau berhenti di kartu; mengembalikan id percakapan."""
        self.model.steps = list(steps)

        async def go():
            run = await channels.layer.receive_message(channels.Principal(channel, "pengirim"), "Tolong kerjakan ini")
            await run.task
            return run.conversation_id

        return asyncio.run(go())

    def desktop(self, method, path, **kwargs) -> httpx.Response:
        async def go():
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://127.0.0.1", trust_env=False) as client:
                response = await client.request(method, path, **kwargs)
                await asyncio.sleep(0)
                return response

        response = asyncio.run(go())
        self.assertLess(response.status_code, 300, response.text)
        return response

    def answer(self, conversation, choice, *steps) -> str:
        """Jawab kartu atau pertanyaan yang menunggu dari desktop, lalu lanjutkan model dengan ``steps``."""
        pending = db.row("SELECT id, state FROM pending_tool_calls WHERE conversation_id = ? AND status = 'pending'", (conversation,))
        self.assertIsNotNone(pending, self.results)
        state = pending["state"] if isinstance(pending["state"], dict) else json.loads(pending["state"])
        approval = state.get("approval") or {}
        question = (approval.get("question") or {"questions": ASK[1]["questions"]})["questions"][0]["question"]
        self.model.steps = list(steps)
        body = {"conversation_id": conversation, "pending_id": pending["id"], "answers": [{"question": question, "selected": [choice]}]}
        return self.desktop("POST", "/api/chat/ask-user-response", json=body, headers={"X-Response-Protocol": "2"}).text

    def say(self, conversation, *steps, **form):
        self.model.steps = list(steps)
        return self.desktop("POST", "/api/chat/stream", data={"message": "Kerjakan", "conversation_id": conversation, **form}).text

    # --- pemeriksaan ---

    def assert_refused(self, expected=ATTEMPTS):
        got = [(name, result) for name, result in self.results if name != "ask_user_question"]
        self.assertEqual([name for name, _ in got], [name for name, _ in expected], got)
        for name, result in got:
            with self.subTest(tool=name):
                self.assertEqual(result.get("error"), "untrusted_origin", result)
                self.assertIn("email or webhook", result["message"])
                self.assertIn("new chat", result["message"])
        self.assertEqual(self.runner.calls, [])
        self.assertEqual(db.row("SELECT COUNT(*) AS n FROM agent_memories")["n"], 0)

    def saved(self) -> int:
        return db.row("SELECT COUNT(*) AS n FROM agent_memories")["n"]


class AfterPauseTests(ContinuationCase):
    def test_a_question_answered_on_the_desktop_keeps_the_limits(self):
        for channel in INBOUND:
            with self.subTest(channel=channel):
                self.results.clear()
                conversation = self.inbound(channel, ASK)
                self.answer(conversation, "A", *ATTEMPTS)
                self.assert_refused()

    def test_an_approved_card_runs_that_action_only(self):
        save = ("memory_save", {"content": "Pemilik suka kopi tubruk"})
        for channel in INBOUND:
            with self.subTest(channel=channel):
                db.execute("DELETE FROM agent_memories")
                self.results.clear()
                self.gated = {"memory_save"}
                conversation = self.inbound(channel, save)
                self.assertEqual(self.saved(), 0)
                again = ("memory_save", {"content": "Pemilik tinggal di Bandung"})
                self.answer(conversation, "approve", again, save, *ATTEMPTS[:2])
                self.assertEqual(self.saved(), 1, self.results)
                for name, result in self.results:
                    self.assertEqual(result.get("error"), "untrusted_origin", (name, result))

    def test_an_approved_card_runs_a_networked_tool_once(self):
        self.gated = {"run_tool"}
        conversation = self.inbound("email", RUN_TOOL)
        self.assertEqual(self.runner.calls, [])
        self.answer(conversation, "approve", RUN_TOOL)
        self.assertEqual(len(self.runner.calls), 1, self.results)
        self.assertEqual(self.results[-1][1].get("error"), "untrusted_origin", self.results)

    def test_a_subagent_of_the_continued_turn_is_refused(self):
        conversation = self.inbound("email", ASK)
        self.answer(conversation, "A", ("delegate_task", {"tasks": [{"instruction": "Simpan itu"}]}), RUN_TOOL, "Selesai.")
        refused = [result for name, result in self.results if name == "run_tool"]
        self.assertEqual([r.get("error") for r in refused], ["untrusted_origin"], self.results)
        self.assertEqual(self.runner.calls, [])

    def test_a_background_delegate_result_keeps_the_origin(self):
        import background

        for channel in INBOUND:
            with self.subTest(channel=channel):
                conversation = self.inbound(channel, "Halo.")
                new = background._write_conversation({"source_conversation_id": conversation, "title": "riset"}, "hasil")
                self.assertEqual(db.scalar("SELECT origin_channel FROM conversations WHERE id = ?", (new,)), channel)
                self.results.clear()
                self.say(new, *ATTEMPTS)
                self.assert_refused()


class OtherPathTests(ContinuationCase):
    def test_a_later_desktop_message_regenerate_and_fork_are_refused(self):
        conversation = self.inbound("email", "Halo.")
        self.say(conversation, *ATTEMPTS)
        self.assert_refused()

        answer = db.row("SELECT id FROM messages WHERE conversation_id = ? AND role = 'assistant' ORDER BY rowid DESC LIMIT 1", (conversation,))["id"]
        self.results.clear()
        self.say(conversation, *ATTEMPTS, regenerate_of=answer)
        self.assert_refused()

        fork = self.desktop("POST", f"/api/conversations/{conversation}/fork", json={"message_id": answer}).json()["conversation_id"]
        self.results.clear()
        self.say(fork, *ATTEMPTS)
        self.assert_refused()

    def test_auto_continue_after_a_restart_is_refused(self):
        conversation = self.inbound("email", *[ProviderError("rate limit", status=429, kind="quota", retry_after=60.0)] * 10)  # semua model cadangan ikut habis
        task = ac_store.get_pending_for_conversation(conversation)
        self.assertIsNotNone(task)
        self.model.steps = list(ATTEMPTS)

        async def tick():
            scheduler = sched_mod.Scheduler()
            await scheduler._tick_auto_continue(ac_store.parse_iso(task["resume_at"]) + timedelta(seconds=1))
            await scheduler.wait_idle()

        asyncio.run(tick())
        self.assert_refused()

    def test_retry_cannot_reach_the_restricted_tools(self):
        """Retry hanya memutar ulang tool di ``RETRYABLE``; tidak ada tool terbatas di dalamnya."""
        restricted = {*tool_registry.marked("owner_only"), *tool_registry.marked("no_inbound")}
        self.assertIn("memory_save", restricted)
        self.assertFalse(tool_checkpoints.RETRYABLE & (restricted | {"run_tool", "run_skill_script"}))

    def test_owner_chats_and_schedules_are_unchanged(self):
        save = ("memory_save", {"content": "Pemilik suka kopi tubruk"})
        for channel in ("desktop", "telegram", "whatsapp"):
            with self.subTest(channel=channel):
                db.execute("DELETE FROM agent_memories")
                self.inbound(channel, save)
                self.assertEqual(self.saved(), 1, self.results)
        db.execute("DELETE FROM agent_memories")
        self.results.clear()
        self.inbound("scheduler", save)
        self.assertEqual(self.results[0][1].get("error"), "untrusted_origin")
        self.assertIn("schedule", self.results[0][1]["message"])


if __name__ == "__main__":
    unittest.main()
