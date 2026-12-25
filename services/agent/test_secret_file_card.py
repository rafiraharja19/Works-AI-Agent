"""Kartu izin berkas rahasia: pencocokan nama dan kartu sekali jalan untuk tool Works."""

import os
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

import permissions
import run_context
import tools_execute_code
import tools_local as tl
import work_mode
from chat_pipeline import helpers
from cli_engine import permissions as cli_permissions
from store import app_settings, audit, db, remote


class NameMatching(unittest.TestCase):
    SECRET = (".env", ".ENV.local", ".env.", ".env ", ".env::$DATA", "server.key:stream", "id_rsa", "credentials.json",
              "secret.txt", "secrets.yaml", "secretKey.json", "secretsauce.txt", "cert.PEM")
    PLAIN = ("environment.ts", "keyboard.md", "secretary.txt", "Secretariat.docx", "notes.txt")

    def test_names(self):
        for name in self.SECRET:
            with self.subTest(name=name):
                self.assertTrue(permissions.is_secret_filename(name))
        for name in self.PLAIN:
            with self.subTest(name=name):
                self.assertFalse(permissions.is_secret_filename(name))

    def test_paths_and_cli_use_the_same_list(self):
        with tempfile.TemporaryDirectory() as tmp:
            for name in self.SECRET:
                path = os.path.join(tmp, name)
                with self.subTest(name=name):
                    self.assertTrue(permissions.is_secret_path(path))
                    self.assertTrue(cli_permissions._is_secret(path))
            for name in self.PLAIN:
                with self.subTest(name=name):
                    self.assertFalse(permissions.is_secret_path(os.path.join(tmp, name)))

    def test_real_target_of_a_link_counts(self):
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp, ".env")
            target.write_text("A=1", encoding="utf-8")
            link = Path(tmp, "notes.txt")
            try:
                os.symlink(target, link)
            except OSError:
                self.skipTest("symlink butuh hak khusus di mesin ini")
            self.assertTrue(permissions.is_secret_path(str(link)))

SECRET_TEXT = "TOKEN=isi-rahasia-123"


class CardCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.addCleanup(permissions.clear_session_grants)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.work = Path(tmp.name).resolve()
        audit.add_folder(str(self.work), "readwrite")
        app_settings.set_outside_access(True)
        self.env = self.work / ".env"
        self.env.write_text(SECRET_TEXT, encoding="utf-8")
        self.cid = db.insert("conversations", {})["id"]
        self.enter()

    def enter(self, **fields):
        fields.setdefault("conversation_id", self.cid)
        token = run_context.set_current(run_context.RunContext(task_id="t1", **fields))
        self.addCleanup(run_context._current.reset, token)

    def ask(self, name, args):
        return tl.dispatch_local_tool_call(name, args)[0]

    def card(self, name, args):
        response = self.ask(name, args)
        self.assertIn("__approval__", response, response)
        self.assertNotIn("isi-rahasia", str(response))
        self.assertEqual(response["__approval__"]["tool"], "secret_file_access")
        return response["__approval__"]


class ReadCardTests(CardCase):
    def test_every_mode_asks_once_and_approval_returns_the_content(self):
        for mode in ("manual", "auto", "plan", "full_access"):
            with self.subTest(mode=mode):
                work_mode.set_mode(self.cid, mode)
                card = self.card("read_file", {"path": str(self.env)})
                self.assertIn(".env", card["summary"])
                self.assertEqual([o["id"] for o in card["question"]["questions"][0]["options"]], ["approve", "deny"])
                self.assertEqual(tl.run_approval(card, True, remember_for_session=True)["content"], SECRET_TEXT)
                self.card("read_file", {"path": str(self.env)})  # tidak ada "selalu izinkan"

    def test_declined_and_expired_cards_return_nothing(self):
        card = self.card("read_file", {"path": str(self.env)})
        self.assertEqual(tl.run_approval(card, False)["error"], "denied_by_user")
        self.assertEqual(tl.run_approval({**card, "asked_at": 0}, True)["error"], "approval_expired")

    def test_windows_spellings_of_the_same_file(self):
        for name in (".ENV", ".env.", ".env ", ".env::$DATA"):
            with self.subTest(name=name):
                self.card("read_file", {"path": f"{self.work}{os.sep}{name}"})

    def test_view_image(self):
        image = self.work / "secret.png"
        image.write_bytes(b"\x89PNG\r\n\x1a\n" + b"0" * 16)
        card = self.card("view_image", {"path": str(image)})
        self.assertIn("__images__", tl.run_approval(card, True))

    def test_plain_names_need_no_card(self):
        for name in ("environment.ts", "keyboard.md", "secretary.txt"):
            (self.work / name).write_text("biasa", encoding="utf-8")
            with self.subTest(name=name):
                self.assertEqual(self.ask("read_file", {"path": str(self.work / name)})["content"], "biasa")

    def test_hook_ask_does_not_add_a_second_card(self):
        self.assertTrue(helpers.tool_has_own_approval("read_file", {"path": str(self.env)}))
        self.assertFalse(helpers.tool_has_own_approval("read_file", {"path": str(self.work / "notes.txt")}))


class SearchTests(CardCase):
    def test_content_search_skips_secret_files_and_counts_them(self):
        (self.work / "notes.txt").write_text("TOKEN=biasa", encoding="utf-8")
        response = self.ask("search_files", {"path": str(self.work), "query": "TOKEN"})
        self.assertNotIn("isi-rahasia", str(response))
        self.assertIn("TOKEN=biasa", str(response))
        self.assertEqual(response["skipped_secret_files"], 1)


class WriteCardTests(CardCase):
    def calls(self):
        change = {"path": str(self.env), "old_text": "TOKEN", "new_text": "KEY"}
        return (("edit", change), ("apply_patch", {"changes": [change]}),
                ("move_files", {"moves": [{"from": str(self.env), "to": str(self.work / "notes.txt")}]}))

    def test_every_mode_asks_and_nothing_changes_without_approval(self):
        for mode in ("manual", "auto", "full_access"):
            work_mode.set_mode(self.cid, mode)
            for name, args in self.calls():
                with self.subTest(mode=mode, tool=name):
                    card = self.card(name, args)
                    self.assertIn(".env", card["summary"])
                    self.assertEqual(tl.run_approval(card, False)["error"], "denied_by_user")
                    self.assertEqual(self.env.read_text(encoding="utf-8"), SECRET_TEXT)

    def test_approval_runs_the_action(self):
        for name, args in self.calls():
            with self.subTest(tool=name):
                self.env.write_text(SECRET_TEXT, encoding="utf-8")
                (self.work / "notes.txt").unlink(missing_ok=True)
                result = tl.run_approval(self.card(name, args), True)
                self.assertTrue(result.get("ok"), result)
                target = self.work / "notes.txt" if name == "move_files" else self.env
                self.assertIn("isi-rahasia", target.read_text(encoding="utf-8"))

    def test_wrong_old_text_still_gets_the_card_first(self):
        self.card("edit", {"path": str(self.env), "old_text": "tidak ada", "new_text": "x"})

    def test_renaming_into_a_secret_name_asks(self):
        (self.work / "notes.txt").write_text("a", encoding="utf-8")
        self.env.unlink()
        self.card("move_files", {"moves": [{"from": str(self.work / "notes.txt"), "to": str(self.env)}]})

    def test_patch_mixing_outside_paths_and_a_secret_is_refused(self):
        with tempfile.TemporaryDirectory() as other:
            change = {"old_text": "TOKEN", "new_text": "KEY"}
            changes = [{**change, "path": str(self.env)}, {**change, "path": str(Path(other, "a.txt"))}]
            response = self.ask("apply_patch", {"changes": changes})
        self.assertEqual(response.get("error"), "split_required", response)

    def test_move_mixing_outside_paths_and_a_secret_is_refused(self):
        with tempfile.TemporaryDirectory() as other:
            response = self.ask("move_files", {"moves": [{"from": str(self.env), "to": str(Path(other, "a.txt"))}]})
        self.assertEqual(response.get("error"), "split_required", response)


class ShellAndCodeTests(CardCase):
    def shell(self, command):
        return {"command": command, "cwd": str(self.work)}

    def test_command_naming_a_secret_file_asks_in_every_mode_then_runs(self):
        for mode in ("manual", "auto", "full_access"):
            work_mode.set_mode(self.cid, mode)
            for command in ("type .env", 'bash -c "cat ./.env"', "Get-Content -Path:.env"):
                with self.subTest(mode=mode, command=command), mock.patch.object(tl, "_do_shell", return_value={"ok": True}) as run:
                    card = self.card("run_shell", self.shell(command))
                    self.assertIn(".env", card["summary"])
                    self.assertIn(command, card["preview"])
                    run.assert_not_called()
                    self.assertTrue(tl.run_approval(card, True)["ok"])
                    self.assertEqual(run.call_args.args[0]["command"], command)

    def test_plain_command_keeps_the_normal_card(self):
        self.assertEqual(self.ask("run_shell", self.shell("type secretary.txt"))["__approval__"]["tool"], "run_shell")

    def test_code_is_told_why_it_cannot_read(self):
        reply = tools_execute_code._rpc_reply({"nonce": "n", "name": "read_file", "args": {"path": str(self.env)}}, "n", 1)
        self.assertEqual(reply["error"], "secret_file")
        self.assertNotIn("isi-rahasia", str(reply))


class NoOwnerTests(CardCase):
    def refused(self):
        response = self.ask("read_file", {"path": str(self.env)})
        self.assertEqual(response.get("error"), "secret_file_needs_owner", response)
        self.assertNotIn("isi-rahasia", str(response))

    def test_channels_and_runs_without_the_owner(self):
        for fields in ({"channel": "scheduler"}, {"channel": "webhook"}, {"channel": "email"}, {"channel": "slack"}, {"subagent": True}, {"envelope": object()}):
            with self.subTest(**{k: str(v) for k, v in fields.items()}):
                self.enter(**fields)
                self.refused()

    def test_conversation_opened_by_someone_else(self):
        db.execute("UPDATE conversations SET origin_channel = 'email' WHERE id = ?", (self.cid,))
        self.refused()

    def actions(self):
        return (("edit", {"path": str(self.env), "old_text": "TOKEN", "new_text": "KEY"}),
                ("move_files", {"moves": [{"from": str(self.env), "to": str(self.work / "notes.txt")}]}),
                ("run_shell", {"command": "type .env", "cwd": str(self.work)}))

    def test_writes_and_commands_without_the_owner(self):
        for fields in ({"channel": "scheduler"}, {"subagent": True}, {"envelope": object()}):
            self.enter(**fields)
            for name, args in self.actions():
                with self.subTest(tool=name, fields=str(fields)):
                    self.assertEqual(self.ask(name, args)["error"], "secret_file_needs_owner")

    def test_background_task_of_the_owner_gets_a_card(self):
        db.insert("background_runs", {"kind": "bg", "title": "t", "instruction": "t", "status": "running", "task_id": "t1"})
        self.enter(channel="desktop")
        self.card("read_file", {"path": str(self.env)})

    def test_plan_mode_refuses_changes_even_after_the_card(self):
        cards = [self.card(name, args) for name, args in self.actions()]
        work_mode.set_mode(self.cid, "plan")
        for (name, args), card in zip(self.actions(), cards):
            with self.subTest(tool=name):
                self.assertNotIn("__approval__", self.ask(name, args))
                self.assertIn("error", tl.run_approval(card, True))
        self.assertEqual(self.env.read_text(encoding="utf-8"), SECRET_TEXT)

    def test_read_only_folder_gets_no_change_card(self):
        audit.add_folder(str(self.work), "read")
        response = self.ask("edit", {"path": str(self.env), "old_text": "TOKEN", "new_text": "KEY"})
        self.assertEqual(response.get("error"), "permission_denied", response)

    def test_blocklist_wins_over_the_card(self):
        response = self.ask("run_shell", {"command": "type .env && format C:", "cwd": str(self.work)})
        self.assertEqual(response.get("error"), "blocked_by_policy", response)

    def test_view_only_device(self):
        with mock.patch.object(remote, "sent_by_view_only", return_value=True):
            self.refused()

    def test_hard_stop(self):
        stop = threading.Event()
        self.enter(hard_stop=stop)
        card = self.card("read_file", {"path": str(self.env)})
        stop.set()
        self.refused()
        self.assertEqual(tl.run_approval(card, True)["error"], "secret_file_needs_owner")

    def test_bot_policy_wins(self):
        import bot_policy

        policy = mock.Mock(bot_id="b1", team_id=None, work_mode="manual")
        policy.resolve_path.side_effect = lambda path, access: Path(path)
        with mock.patch.object(bot_policy, "active_policy", return_value=policy), mock.patch.object(
            bot_policy, "check_tool_dispatch", side_effect=lambda name, args, p: {"error": "bot_policy_denied"} if name == "read_file" else None
        ):
            self.assertEqual(self.ask("read_file", {"path": str(self.env)})["error"], "bot_policy_denied")


if __name__ == "__main__":
    unittest.main()
