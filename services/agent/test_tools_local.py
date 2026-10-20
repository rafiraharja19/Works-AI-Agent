"""Fase 4: tool lokal (baca/tulis/shell) dengan izin folder, persetujuan lewat jeda, audit, dan data tidak tepercaya."""

import os
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from google.genai import types

import executor
import gemini_client
import run_context
import tools_local as tl
import untrusted
from ask_user_args import validate_ask_args
from resume_guard import validate_resumable_state
from store import audit, db

MODEL = "gemini-3.1-flash-lite"


def python_command(code: str) -> str:
    exe = sys.executable
    return f'& "{exe}" -c "{code}"' if sys.platform == "win32" else f"'{exe}' -c \"{code}\""


class LocalToolCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.work = self.root / "kerja"
        self.work.mkdir()
        self.outside = self.root / "luar"
        self.outside.mkdir()
        audit.add_folder(str(self.work), "readwrite")

    def audit_rows(self, tool=None):
        return [(r["tool"], r["decision"]) for r in reversed(audit.recent(50, tool))]


class ReadToolTests(LocalToolCase):
    def test_list_and_read_inside_allowed_folder_are_automatic_and_marked_untrusted(self):
        (self.work / "a.txt").write_text("halo dunia", encoding="utf-8")
        (self.work / "sub").mkdir()
        listing, _ = tl.dispatch_local_tool_call("list_dir", {"path": str(self.work)})
        self.assertEqual([(e["name"], e["type"]) for e in listing["entries"]], [("sub", "dir"), ("a.txt", "file")])
        self.assertTrue(untrusted.is_marked(listing))
        read, _ = tl.dispatch_local_tool_call("read_file", {"path": str(self.work / "a.txt")})
        self.assertEqual(read["content"], "halo dunia")
        self.assertTrue(untrusted.is_marked(read))
        self.assertEqual(self.audit_rows(), [("list_dir", "allowed"), ("read_file", "allowed")])

    def test_outside_paths_are_blocked_and_audited(self):
        (self.outside / "rahasia.txt").write_text("x")
        for path in (str(self.outside / "rahasia.txt"), str(self.work / ".." / "luar" / "rahasia.txt")):
            response, _ = tl.dispatch_local_tool_call("read_file", {"path": path})
            self.assertEqual(response["error"], "permission_denied")
        self.assertEqual(self.audit_rows("read_file"), [("read_file", "blocked")] * 2)

    def test_read_limits_and_binary(self):
        (self.work / "besar.txt").write_text("a" * 100, encoding="utf-8")
        response, _ = tl.dispatch_local_tool_call("read_file", {"path": str(self.work / "besar.txt"), "max_chars": 10})
        self.assertEqual((len(response["content"]), response["truncated"], response["total_chars"]), (10, True, 100))
        (self.work / "bin.dat").write_bytes(b"\x00\x01\x02")
        self.assertEqual(tl.dispatch_local_tool_call("read_file", {"path": str(self.work / "bin.dat")})[0]["error"], "binary_file")
        self.assertEqual(tl.dispatch_local_tool_call("read_file", {"path": str(self.work)})[0]["error"], "not_a_file")


class ApprovalFlowTests(LocalToolCase):
    def test_write_is_not_executed_until_approved(self):
        target = self.work / "baru.txt"
        response, _ = tl.dispatch_local_tool_call("write_file", {"path": str(target), "content": "isi rahasia"})
        approval = response["__approval__"]
        self.assertFalse(target.exists())
        self.assertEqual((approval["tool"], approval["tier"]), ("write_file", "write"))
        self.assertIsNone(validate_ask_args(approval["question"]))  # kartu persetujuan lolos validasi ask_user_question
        self.assertEqual(self.audit_rows("write_file"), [("write_file", "asked")])
        self.assertNotIn("isi rahasia", str(audit.recent(5)))  # isi file tidak masuk audit
        approval.pop("question")
        result = tl.run_approval(approval, approved=True)
        self.assertEqual(target.read_text(encoding="utf-8"), "isi rahasia")
        self.assertTrue(result["ok"])
        self.assertEqual(self.audit_rows("write_file"), [("write_file", "asked"), ("write_file", "approved"), ("write_file", "executed")])

    def test_denied_write_does_nothing_and_tells_the_model(self):
        target = self.work / "tolak.txt"
        approval = tl.dispatch_local_tool_call("write_file", {"path": str(target), "content": "x"})[0]["__approval__"]
        result = tl.run_approval(approval, approved=False)
        self.assertEqual(result["error"], "denied_by_user")
        self.assertFalse(target.exists())
        self.assertEqual(self.audit_rows("write_file")[-1], ("write_file", "denied"))

    def test_write_validations(self):
        existing = self.work / "ada.txt"
        existing.write_text("lama")
        self.assertEqual(tl.dispatch_local_tool_call("write_file", {"path": str(existing), "content": "baru"})[0]["error"], "exists")
        self.assertIn("__approval__", tl.dispatch_local_tool_call("write_file", {"path": str(existing), "content": "baru", "overwrite": True})[0])
        self.assertEqual(tl.dispatch_local_tool_call("write_file", {"path": str(self.work / "x"), "content": 5})[0]["error"], "invalid_arguments")
        self.assertEqual(tl.dispatch_local_tool_call("write_file", {"path": str(self.outside / "x.txt"), "content": "x"})[0]["error"], "permission_denied")
        self.assertEqual(tl.dispatch_local_tool_call("write_file", {"path": str(self.work / "x"), "content": "a" * (tl.MAX_WRITE_CHARS + 1)})[0]["error"], "too_large")
        self.assertEqual(existing.read_text(), "lama")

    def test_read_only_folder_cannot_be_written(self):
        ro = self.root / "baca"
        ro.mkdir()
        audit.add_folder(str(ro), "read")
        self.assertEqual(tl.dispatch_local_tool_call("write_file", {"path": str(ro / "x.txt"), "content": "x"})[0]["error"], "permission_denied")
        self.assertEqual(tl.dispatch_local_tool_call("run_shell", {"command": "echo", "cwd": str(ro)})[0]["error"], "permission_denied")

    def test_permission_is_rechecked_at_execution_time(self):
        target = self.work / "telat.txt"
        approval = tl.dispatch_local_tool_call("write_file", {"path": str(target), "content": "x"})[0]["__approval__"]
        audit.remove_folder(str(self.work))  # izin dicabut antara permintaan dan persetujuan
        self.assertEqual(tl.run_approval(approval, approved=True)["error"], "permission_denied")
        self.assertFalse(target.exists())

    def test_tampered_approval_cannot_run_other_tools(self):
        self.assertEqual(tl.run_approval({"tool": "read_file", "args": {}}, True)["error"], "invalid_approval")
        self.assertEqual(tl.run_approval({"tool": "os_system", "args": {}}, True)["error"], "invalid_approval")

    def test_shell_runs_only_after_approval_and_output_is_untrusted(self):
        response, _ = tl.dispatch_local_tool_call("run_shell", {"command": python_command("print(40+2)"), "cwd": str(self.work)})
        approval = response["__approval__"]
        self.assertEqual(approval["tier"], "exec")
        self.assertEqual(self.audit_rows("run_shell"), [("run_shell", "asked")])
        result = tl.run_approval(approval, approved=True)
        self.assertEqual(result["stdout"].strip(), "42")
        self.assertTrue(untrusted.is_marked(result))
        self.assertEqual(self.audit_rows("run_shell")[-2:], [("run_shell", "approved"), ("run_shell", "executed")])

    def test_shell_in_telegram_is_denied_by_policy(self):
        token = run_context.set_current(run_context.RunContext(channel="telegram", task_id="t9"))
        self.addCleanup(run_context._current.reset, token)
        response, _ = tl.dispatch_local_tool_call("run_shell", {"command": "echo hi", "cwd": str(self.work)})
        self.assertEqual(response["error"], "denied_by_policy")
        row = audit.recent(1)[0]
        self.assertEqual((row["decision"], row["channel"]), ("blocked", "telegram"))

    def test_unavailable_docker_does_not_fall_back_to_host(self):
        approval = tl.dispatch_local_tool_call("run_shell", {"command": "echo hi", "cwd": str(self.work)})[0]["__approval__"]
        with mock.patch.dict(os.environ, {"WORKS_EXEC_BACKEND": "docker"}), mock.patch("executor._default_runner", side_effect=FileNotFoundError):
            result = tl.run_approval(approval, approved=True)
        self.assertEqual(result["error"], "executor_unavailable")

    def test_audit_uses_run_context(self):
        token = run_context.set_current(run_context.RunContext(channel="web-remote", task_id="t1", conversation_id="c1"))
        self.addCleanup(run_context._current.reset, token)
        tl.dispatch_local_tool_call("list_dir", {"path": str(self.work)})
        row = audit.recent(1)[0]
        self.assertEqual((row["channel"], row["task_id"], row["conversation_id"]), ("web-remote", "t1", "c1"))

    def test_is_approved_is_strict(self):
        yes = [{"question": "q", "selected": [tl.APPROVE_LABEL]}]
        self.assertTrue(tl.is_approved(yes))
        for bad in (None, [], "ya", [{"selected": []}], [{"selected": [tl.DENY_LABEL]}], [{"selected": [tl.APPROVE_LABEL, tl.DENY_LABEL]}], [{"selected": ["setujui"]}], yes + yes, [{"selected": [tl.APPROVE_LABEL], "other_text": "x"}] * 2):
            with self.subTest(bad=bad):
                self.assertFalse(tl.is_approved(bad))

    def test_local_tools_are_offered_only_with_a_granted_folder(self):
        self.assertTrue(tl.local_tools_available())
        audit.remove_folder(str(self.work))
        self.assertFalse(tl.local_tools_available())


# --- loop agent: jeda persetujuan lalu lanjut ----------------------------------------------------------------------


def chunk(*parts, finish=False):
    content = types.Content(role="model", parts=list(parts))
    text = "".join(p.text for p in parts if getattr(p, "text", None)) or None
    return SimpleNamespace(text=text, candidates=[SimpleNamespace(content=content, finish_reason="STOP" if finish else None)])


class FakeModels:
    def __init__(self, streams):
        self.streams, self.received = list(streams), []

    def generate_content_stream(self, *, model, contents, config):
        self.received.append(list(contents))
        return iter(self.streams.pop(0))


def call_stream(*calls):
    parts = [types.Part(function_call=types.FunctionCall(name=name, args=args)) for name, args in calls]
    return [chunk(*parts), chunk(types.Part(text=""), finish=True)]


class AgentLoopApprovalTests(LocalToolCase):
    def install(self, streams):
        fake = FakeModels(streams)
        patcher = mock.patch.object(gemini_client, "client", SimpleNamespace(models=fake))
        patcher.start()
        self.addCleanup(patcher.stop)
        return fake

    def run_loop(self, **kwargs):
        return list(gemini_client.generate_agentic_stream(
            contents=[{"role": "user", "text": "tulis file"}], model=MODEL, tool_dispatcher=tl_dispatch, tools=[tl.LOCAL_TOOL], **kwargs))

    def test_tool_call_pauses_with_approval_card_then_resume_executes_and_continues(self):
        target = self.work / "hasil.txt"
        fake = self.install([
            call_stream(("write_file", {"path": str(target), "content": "isi"}), ("list_dir", {"path": str(self.work)})),
            [chunk(types.Part(text="File sudah ditulis."), finish=True)],
        ])
        items = self.run_loop()
        paused = [i for i in items if isinstance(i, tuple) and i[0] == "__paused__"]
        self.assertEqual(len(paused), 1)
        _, tool_name, args, state = paused[0]
        self.assertEqual(tool_name, "ask_user_question")
        self.assertEqual(args["questions"][0]["header"], "Persetujuan")
        self.assertFalse(target.exists())
        approval = state["approval"]
        self.assertEqual((approval["tool"], approval["slot"]), ("write_file", 0))
        self.assertIsNone(approval["results"][0])
        self.assertEqual(approval["results"][1]["response"]["error"], "deferred")  # panggilan lain di giliran yang sama ditunda
        self.assertEqual(state["ask_round"], 0)
        state["system_instruction"] = state["system_instruction"] or ""
        validated = validate_resumable_state(state)  # state persetujuan lolos validasi resume

        answers = {"answers": [{"question": args["questions"][0]["question"], "selected": [tl.APPROVE_LABEL]}]}
        resumed = list(gemini_client.resume_agentic_stream(validated, answers, tl_dispatch, tools=[tl.LOCAL_TOOL]))
        self.assertEqual(target.read_text(encoding="utf-8"), "isi")
        self.assertIn("File sudah ditulis.", [i for i in resumed if isinstance(i, str)])
        # model menerima hasil tool yang benar pada slot yang benar
        last_user = fake.received[1][-1]
        self.assertEqual([p.function_response.name for p in last_user.parts], ["write_file", "list_dir"])
        self.assertTrue(last_user.parts[0].function_response.response["ok"])
        self.assertEqual(last_user.parts[1].function_response.response["error"], "deferred")

    def test_denial_is_reported_to_the_model_and_nothing_is_written(self):
        target = self.work / "tolak.txt"
        fake = self.install([
            call_stream(("write_file", {"path": str(target), "content": "x"})),
            [chunk(types.Part(text="Baik, tidak ditulis."), finish=True)],
        ])
        _, _, args, state = [i for i in self.run_loop() if isinstance(i, tuple) and i[0] == "__paused__"][0]
        state["system_instruction"] = state["system_instruction"] or ""
        answers = {"answers": [{"question": args["questions"][0]["question"], "selected": [tl.DENY_LABEL]}]}
        list(gemini_client.resume_agentic_stream(validate_resumable_state(state), answers, tl_dispatch, tools=[tl.LOCAL_TOOL]))
        self.assertFalse(target.exists())
        self.assertEqual(fake.received[1][-1].parts[0].function_response.response["error"], "denied_by_user")

    def test_read_tool_runs_inline_without_pausing(self):
        (self.work / "a.txt").write_text("data", encoding="utf-8")
        self.install([
            call_stream(("read_file", {"path": str(self.work / "a.txt")})),
            [chunk(types.Part(text="Isinya data."), finish=True)],
        ])
        items = self.run_loop()
        self.assertFalse([i for i in items if isinstance(i, tuple) and i[0] == "__paused__"])
        self.assertIn("Isinya data.", [i for i in items if isinstance(i, str)])

    def test_resume_guard_rejects_forged_approval_state(self):
        base = {"tool_name": "ask_user_question", "contents": [{"role": "user", "parts": []}], "model": MODEL, "system_instruction": "s"}
        good = {"tool": "run_shell", "args": {"command": "x", "cwd": "y"}, "slot": 0, "results": [None]}
        validate_resumable_state({**base, "approval": good})
        for bad in (
            {**good, "tool": "read_file"},
            {**good, "slot": 1},
            {**good, "slot": True},
            {**good, "results": [{"x": 1}]},
            {**good, "args": "rm -rf"},
            "setujui",
        ):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                validate_resumable_state({**base, "approval": bad})


def tl_dispatch(name, args):
    return tl.dispatch_local_tool_call(name, args)


if __name__ == "__main__":
    unittest.main()
