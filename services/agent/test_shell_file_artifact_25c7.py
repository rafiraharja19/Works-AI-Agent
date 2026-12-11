"""25c.7: run_shell memancarkan kartu berkas (``__artifact__``) untuk berkas baru di folder kerja; kegagalan dicatat; batas keamanan."""

import os
import stat
import subprocess
import sys
import tempfile
import types as module_types
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

config_module = module_types.ModuleType("config")
config_module.GEMINI_API_KEY = "test-gemini-key"

from google.genai import types  # noqa: E402

with mock.patch.dict(sys.modules, {"config": config_module}):
    import gemini_client  # noqa: E402

sys.modules["gemini_client"] = gemini_client

import executor as executor_module  # noqa: E402
import permissions  # noqa: E402
import run_context  # noqa: E402
import tools_local as tl  # noqa: E402
import upload_limits  # noqa: E402
from artifact_tools import build_tool_artifacts  # noqa: E402
from fastapi import HTTPException  # noqa: E402
from schemas import FileArtifact  # noqa: E402
from store import app_settings, audit, db  # noqa: E402


class FakeExecutor:
    name = "host"

    def __init__(self, action, exit_code=0):
        self.action = action
        self.exit_code = exit_code

    def run(self, command, cwd, timeout=None, env=None, **_):
        self.action(Path(cwd))
        return executor_module.ExecResult(exit_code=self.exit_code, stdout="", stderr="")


class ShellArtifactCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        app_settings.set_outside_access(False)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.work = self.root / "kerja"
        self.work.mkdir()
        audit.add_folder(str(self.work), "readwrite")
        patcher = mock.patch.dict(os.environ, {"WORKS_FILES_DIR": str(self.root / "files")})
        patcher.start()
        self.addCleanup(patcher.stop)
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t1", conversation_id="c1"))
        self.addCleanup(run_context._current.reset, token)

    def run_shell(self, action, exit_code=0, **extra):
        with mock.patch.object(executor_module, "get_executor", return_value=FakeExecutor(action, exit_code)):
            return tl._do_shell({"cwd": str(self.work), "command": "x", **extra})

    def cards(self, result):
        return result.get("__artifact__") or []


class EmitTests(ShellArtifactCase):
    def test_new_file_gives_a_validated_card_with_a_stored_copy(self):
        result = self.run_shell(lambda cwd: (cwd / "laporan.pdf").write_bytes(b"%PDF-1.4 isi"))
        cards = self.cards(result)
        self.assertEqual(len(cards), 1)
        model = FileArtifact.model_validate(cards[0])
        self.assertEqual((model.name, model.size, model.mime_type), ("laporan.pdf", 12, "application/pdf"))
        self.assertRegex(model.storage_path, r"^ai-generated/c1/[0-9a-f-]+\.pdf$")
        self.assertEqual((self.root / "files" / model.storage_path).read_bytes(), b"%PDF-1.4 isi")

    def test_no_new_file_gives_no_card(self):
        (self.work / "lama.pdf").write_bytes(b"x")
        result = self.run_shell(lambda cwd: (cwd / "lama.pdf").write_bytes(b"y"))  # diubah, bukan baru
        self.assertNotIn("__artifact__", result)
        self.assertNotIn("__artifact__", self.run_shell(lambda cwd: None))

    def test_failed_command_gives_no_card(self):
        result = self.run_shell(lambda cwd: (cwd / "setengah.pdf").write_bytes(b"x"), exit_code=1)
        self.assertNotIn("__artifact__", result)

    def test_secrets_run_gives_no_card(self):
        with mock.patch.object(tl, "_secret_values", return_value={"TOKEN": "s3cret"}):
            result = self.run_shell(lambda cwd: (cwd / "keluar.txt").write_text("x"), secrets=["TOKEN"])
        self.assertNotIn("__artifact__", result)

    def test_only_safe_document_types_get_a_card(self):
        def action(cwd):
            for name in ("x.exe", "x.ps1", "x.hta", "x.reg", "x.jar", "x.js", "x.html", "x.svg", "x.pem", "x.sqlite", "x.log", "Makefile", "ok.txt"):
                (cwd / name).write_text("x")
        self.assertEqual([c["name"] for c in self.cards(self.run_shell(action))], ["ok.txt"])

    def test_sensitive_names_get_no_card(self):
        def action(cwd):
            for name in ("credentials.json", "API_TOKEN.txt", "passwords.csv", "private-notes.md", "laporan.json"):
                (cwd / name).write_text("x")
        self.assertEqual([c["name"] for c in self.cards(self.run_shell(action))], ["laporan.json"])

    def test_write_file_keeps_its_card_for_any_extension(self):  # allowlist hanya untuk run_shell; write_file disetujui pengguna dan tidak berubah
        target = self.work / "setup.bat"
        target.write_text("echo hi")
        self.assertEqual(tl._file_artifact(target)["name"], "setup.bat")

    def test_card_count_is_capped_at_literal_5(self):  # angka dikunci: tidak ikut MAX_FILES_PER_MESSAGE
        self.assertEqual(tl.MAX_SHELL_ARTIFACTS, 5)
        self.assertEqual(tl.MAX_SHELL_ARTIFACT_TOTAL_BYTES, 50 * 1024 * 1024)
        for count, expected in ((5, 5), (6, 5)):
            with self.subTest(count=count):
                def action(cwd):
                    for index in range(count):
                        (cwd / f"f{count}_{index}.txt").write_text("x")
                self.assertEqual(len(self.cards(self.run_shell(action))), expected)

    def test_total_bytes_cap_skips_files_over_budget_without_reading_them(self):
        def action(cwd):
            (cwd / "a.txt").write_bytes(b"x" * 6)
            (cwd / "b.txt").write_bytes(b"x" * 6)  # 6 + 6 > 10: dilewati
            (cwd / "c.txt").write_bytes(b"x" * 4)  # 6 + 4 = 10: masih muat
        with mock.patch.object(tl, "MAX_SHELL_ARTIFACT_TOTAL_BYTES", 10):
            with mock.patch.object(tl, "_file_artifact", wraps=tl._file_artifact) as spy:
                result = self.run_shell(action)
        self.assertEqual([c["name"] for c in self.cards(result)], ["a.txt", "c.txt"])
        self.assertEqual([call.args[0].name for call in spy.call_args_list], ["a.txt", "c.txt"])

    def test_big_file_is_skipped_but_run_succeeds(self):
        with mock.patch.object(upload_limits, "MAX_UPLOAD_FILE_BYTES", 10):
            with self.assertLogs("tools_local", "WARNING"):
                result = self.run_shell(lambda cwd: ((cwd / "besar.txt").write_bytes(b"x" * 11), (cwd / "kecil.txt").write_bytes(b"x" * 10)))
        self.assertEqual(result["exit_code"], 0)
        self.assertEqual([c["name"] for c in self.cards(result)], ["kecil.txt"])


class SafetyTests(ShellArtifactCase):
    def make_link(self, link: Path, target: Path) -> None:
        try:
            os.symlink(target, link)
        except (OSError, NotImplementedError):
            self.skipTest("symlink tidak diizinkan di mesin ini")

    def test_symlink_to_outside_is_not_a_card(self):
        secret = self.root / "luar.txt"
        secret.write_text("rahasia")
        link = self.work / "tautan.txt"
        self.make_link(link, secret)
        self.assertIsNone(tl._file_artifact(link, self.work))
        result = self.run_shell(lambda cwd: None)
        self.assertNotIn("__artifact__", result)

    def test_symlink_created_by_the_command_is_not_a_card(self):
        secret = self.root / "luar.txt"
        secret.write_text("rahasia")
        result = self.run_shell(lambda cwd: self.make_link(cwd / "tautan.txt", secret))
        self.assertNotIn("__artifact__", result)

    @unittest.skipUnless(os.name == "nt", "junction hanya di Windows")
    def test_junction_to_outside_folder_is_not_a_card(self):  # junction tidak butuh hak admin, tidak seperti symlink
        outside = self.root / "luar"
        outside.mkdir()
        (outside / "rahasia.pdf").write_bytes(b"x")
        junction = self.work / "sambungan"
        subprocess.run(["cmd", "/c", "mklink", "/J", str(junction), str(outside)], check=True, capture_output=True)
        self.addCleanup(os.rmdir, junction)  # os.rmdir menghapus junction, bukan isi targetnya
        self.assertIsNone(tl._file_artifact(junction / "rahasia.pdf", self.work))
        self.assertEqual(tl._shell_artifacts([junction / "rahasia.pdf"], self.work), [])

    def test_dotdot_escape_is_not_a_card(self):
        outside = self.root / "luar.pdf"
        outside.write_bytes(b"x")
        (self.work / "sub").mkdir()
        self.assertIsNone(tl._file_artifact(self.work / "sub" / ".." / ".." / "luar.pdf", self.work))
        self.assertIsNotNone(tl._file_artifact(self.work / "sub" / ".." / "dalam.txt", self.work) or (self.work / "dalam.txt").write_text("x") and tl._file_artifact(self.work / "sub" / ".." / "dalam.txt", self.work))

    def test_path_outside_cwd_passed_to_shell_artifacts_is_dropped(self):
        outside = self.root / "luar.pdf"
        outside.write_bytes(b"x")
        self.assertEqual(tl._shell_artifacts([outside], self.work), [])

    def test_file_without_read_permission_does_not_fail_run_shell(self):
        with mock.patch.object(tl, "resolve_path", side_effect=permissions.PermissionDenied("tidak boleh")):
            result = self.run_shell(lambda cwd: (cwd / "a.txt").write_text("x"))
        self.assertEqual(result["exit_code"], 0)
        self.assertNotIn("__artifact__", result)

    def test_unreadable_file_does_not_fail_run_shell(self):
        original = open

        def guarded(file, *args, **kwargs):
            if Path(file).name == "a.txt" and "b" in (args[0] if args else "r") and "r" in args[0]:
                raise PermissionError("EACCES")
            return original(file, *args, **kwargs)

        with mock.patch("builtins.open", guarded):
            with self.assertLogs("tools_local", "WARNING"):
                result = self.run_shell(lambda cwd: ((cwd / "a.txt").write_text("x"), (cwd / "b.txt").write_text("y")))
        self.assertEqual(result["exit_code"], 0)
        self.assertEqual([c["name"] for c in self.cards(result)], ["b.txt"])

    @unittest.skipUnless(os.name == "nt", "junction hanya di Windows")
    def test_toctou_parent_swapped_to_outside_junction_before_open_gives_no_card(self):
        sub = self.work / "sub"
        sub.mkdir()
        target = sub / "laporan.pdf"
        target.write_bytes(b"%PDF-asli")
        outside = self.root / "luar"
        outside.mkdir()
        (outside / "laporan.pdf").write_bytes(b"RAHASIA-LUAR")
        original_open = open
        swapped = False

        def swap_before_open(file, *args, **kwargs):
            nonlocal swapped
            mode = args[0] if args else kwargs.get("mode", "r")
            if not swapped and Path(file) == target and "r" in mode and "b" in mode:
                swapped = True
                target.unlink()
                os.rmdir(sub)
                subprocess.run(["cmd", "/c", "mklink", "/J", str(sub), str(outside)], check=True, capture_output=True)
            return original_open(file, *args, **kwargs)

        try:
            with mock.patch("builtins.open", swap_before_open):
                with self.assertLogs("tools_local", "WARNING") as logs:
                    card = tl._file_artifact(target, self.work)
            self.assertTrue(swapped)
            self.assertIsNone(card)
            self.assertFalse((self.root / "files").exists())
            log_text = "\n".join(logs.output)
            self.assertNotIn("RAHASIA-LUAR", log_text)
            self.assertNotIn("laporan.pdf", log_text)
        finally:
            if swapped and os.path.isjunction(sub):
                os.rmdir(sub)

    def test_toctou_file_replaced_between_check_and_open_gives_no_card(self):
        target = self.work / "laporan.txt"
        target.write_text("asli")
        replacement = self.work / "pengganti.txt"
        replacement.write_text("RAHASIA-PENGGANTI")
        original_open = open
        swapped = False

        def replace_before_open(file, *args, **kwargs):
            nonlocal swapped
            mode = args[0] if args else kwargs.get("mode", "r")
            if not swapped and Path(file) == target and "r" in mode and "b" in mode:
                swapped = True
                os.replace(replacement, target)
            return original_open(file, *args, **kwargs)

        with mock.patch("builtins.open", replace_before_open):
            with self.assertLogs("tools_local", "WARNING") as logs:
                card = tl._file_artifact(target, self.work)
        self.assertTrue(swapped)
        self.assertIsNone(card)
        self.assertFalse((self.root / "files").exists())
        self.assertNotIn("RAHASIA-PENGGANTI", "\n".join(logs.output))

    def test_toctou_handle_redirected_outside_with_intact_path_gives_no_card(self):
        target = self.work / "laporan.txt"
        target.write_text("asli")
        outside = self.root / "rahasia.txt"
        outside.write_text("RAHASIA-LUAR")
        original_open = open

        def redirect_open(file, *args, **kwargs):
            mode = args[0] if args else kwargs.get("mode", "r")
            if Path(file) == target and "r" in mode and "b" in mode:
                return original_open(outside, *args, **kwargs)
            return original_open(file, *args, **kwargs)

        with mock.patch("builtins.open", redirect_open):
            with self.assertLogs("tools_local", "WARNING"):
                card = tl._file_artifact(target, self.work)
        self.assertIsNone(card)
        self.assertFalse((self.root / "files").exists())

    def test_toctou_symlink_swapped_before_open_gives_no_card(self):
        secret = self.root / "luar.txt"
        secret.write_text("RAHASIA-SYMLINK")
        probe = self.work / "probe.txt"
        self.make_link(probe, secret)
        probe.unlink()
        target = self.work / "laporan.txt"
        target.write_text("asli")
        original_open = open
        swapped = False

        def swap_to_symlink(file, *args, **kwargs):
            nonlocal swapped
            mode = args[0] if args else kwargs.get("mode", "r")
            if not swapped and Path(file) == target and "r" in mode and "b" in mode:
                swapped = True
                target.unlink()
                os.symlink(secret, target)
            return original_open(file, *args, **kwargs)

        with mock.patch("builtins.open", swap_to_symlink):
            with self.assertLogs("tools_local", "WARNING"):
                card = tl._file_artifact(target, self.work)
        self.assertTrue(swapped)
        self.assertIsNone(card)
        self.assertFalse((self.root / "files").exists())

    def test_non_regular_open_handle_gives_no_card(self):
        target = self.work / "laporan.txt"
        target.write_text("asli")
        real_fstat = os.fstat

        def fake_fstat(fd):
            st = real_fstat(fd)
            fields = list(st)
            fields[0] = stat.S_IFIFO | 0o600
            return os.stat_result(fields)

        with mock.patch("os.fstat", fake_fstat):
            with self.assertLogs("tools_local", "WARNING"):
                card = tl._file_artifact(target, self.work)
        self.assertIsNone(card)
        self.assertFalse((self.root / "files").exists())


class LoggingTests(ShellArtifactCase):
    def test_storage_failure_is_logged_without_content_or_name(self):
        path = self.work / "rahasia-isi.txt"
        path.write_text("ISI-SANGAT-RAHASIA")
        with mock.patch.object(tl.storage_utils, "upload_ai_generated_file", side_effect=HTTPException(status_code=502, detail="x")):
            with self.assertLogs("tools_local", "WARNING") as logs:
                self.assertIsNone(tl._file_artifact(path))
        text = "\n".join(logs.output)
        self.assertIn("HTTPException", text)
        self.assertNotIn("ISI-SANGAT-RAHASIA", text)
        self.assertNotIn("rahasia-isi", text)

    def test_write_file_failure_is_logged_too(self):
        with mock.patch.object(tl.storage_utils, "upload_ai_generated_file", side_effect=OSError("disk")):
            with self.assertLogs("tools_local", "WARNING") as logs:
                card = tl.dispatch_local_tool_call("write_file", {"path": str(self.work / "a.md"), "content": "x"})[0]["__approval__"]
                result = tl.run_approval(card, True)
        self.assertTrue(result["ok"])
        self.assertNotIn("__artifact__", result)
        self.assertIn("OSError", "\n".join(logs.output))


class LoopTests(ShellArtifactCase):
    """Satu loop tool dipakai semua provider (Gemini, Anthropic, openai_compat hanya adaptor pesan): kartu dari daftar ``__artifact__`` keluar satu per satu."""

    def test_build_tool_artifacts_accepts_dict_list_and_drops_invalid(self):
        good = {"type": "file", "name": "a.md", "size": 1, "storage_path": "ai-generated/c1/0a0b0c0d-0000-4000-8000-000000000000.md"}
        self.assertEqual(len(build_tool_artifacts(good)), 1)
        self.assertEqual(len(build_tool_artifacts([good, {"type": "file"}, "x", good])), 2)
        self.assertEqual(build_tool_artifacts(None), [])

    def test_loop_emits_one_artifact_event_per_card_and_hides_the_internal_key(self):
        cards = tl._shell_artifacts([self.work / "a.txt", self.work / "b.txt"], self.work) or None
        self.assertIsNone(cards)  # berkas belum ada
        (self.work / "a.txt").write_text("a")
        (self.work / "b.pdf").write_bytes(b"b")
        cards = tl._shell_artifacts([self.work / "a.txt", self.work / "b.pdf"], self.work)
        self.assertEqual(len(cards), 2)

        def dispatcher(name, args):
            return {"exit_code": 0, "__artifact__": [dict(card) for card in cards]}, None

        call = types.Part.from_function_call(name="run_shell", args={"command": "x"})
        calls = []

        class Models:
            def generate_content_stream(self, *, model, contents, config):
                calls.append(list(contents))
                if len(calls) == 1:
                    return iter([SimpleNamespace(text=None, candidates=[SimpleNamespace(content=types.Content(role="model", parts=[call]), finish_reason=None)], usage_metadata=None, model_version="m")])
                return iter([SimpleNamespace(text="Selesai.", candidates=[SimpleNamespace(content=None, finish_reason="STOP")], usage_metadata=None, model_version="m")])

        original = gemini_client.client
        self.addCleanup(setattr, gemini_client, "client", original)
        gemini_client.client = SimpleNamespace(models=Models())
        tool = types.Tool(function_declarations=[types.FunctionDeclaration(name="run_shell", description="t", parameters={"type": "OBJECT", "properties": {}})])
        items = list(gemini_client.generate_agentic_stream(contents=[{"role": "user", "text": "buat"}], model="m", tool_dispatcher=dispatcher, system_instruction="sys", tools=[tool]))
        artifacts = [item[1] for item in items if isinstance(item, tuple) and item[0] == "__artifact__"]
        self.assertEqual([(a.type, a.name) for a in artifacts], [("file", "a.txt"), ("file", "b.pdf")])
        self.assertNotIn("__artifact__", str([i[2] for i in items if isinstance(i, tuple) and i[0] == "__tool_result__"]))
        self.assertNotIn("__artifact__", str(calls[1][-1].parts[0].function_response))


if __name__ == "__main__":
    unittest.main()
