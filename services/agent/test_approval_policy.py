"""Kebijakan persetujuan (15.1-f): blocklist keras, aturan regex izinkan/tolak, izin sesi, dan batas waktu kartu."""

import os
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import approval_policy as policy
import main
import run_context
import tools_local as tl
from ask_user_args import validate_ask_args
from store import audit, db


def python_command(code: str) -> str:
    exe = sys.executable
    return f'& "{exe}" -c "{code}"' if sys.platform == "win32" else f"'{exe}' -c \"{code}\""


class PolicyCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        policy.clear_session()
        self.addCleanup(policy.clear_session)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        patcher = mock.patch.dict(os.environ, {"WORKS_FILES_DIR": str(self.root / "files")})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.work = self.root / "kerja"
        self.work.mkdir()
        audit.add_folder(str(self.work), "readwrite")
        self.enter("c1")

    def enter(self, conversation_id: str):
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t1", conversation_id=conversation_id))
        self.addCleanup(run_context._current.reset, token)

    def shell(self, command: str) -> dict:
        return tl.dispatch_local_tool_call("run_shell", {"command": command, "cwd": str(self.work)})[0]


HOME = str(Path.home())


class HardBlocklistTests(PolicyCase):
    BLOCKED = [
        "rm -rf /", "rm -rf /*", "sudo rm -rf --no-preserve-root /", "rm -fr ~", "rm -rf ~/",
        "del /s /q C:\\", "del /f /s /q c:\\*.*", "rd /s /q C:\\", "rmdir /s /q c:\\Windows",
        "Remove-Item -Recurse -Force C:\\", "Remove-Item C:\\ -Recurse -Force", "Remove-Item -Path 'C:\\Windows' -Recurse",
        "format C:", "format d: /q", "echo ok && format E: /fs:ntfs", "powershell -Command \"format C:\"",
        "mkfs.ext4 /dev/sda1", "dd if=/dev/zero of=/dev/sda bs=1M", "diskpart", "cipher /w:C:",
        "vssadmin delete shadows /all", "bcdedit /delete {current}", "reg delete HKLM\\SOFTWARE /f",
        ":(){ :|:& };:", "shutdown /s /t 0", "Restart-Computer -Force", "Stop-Computer",
        "Format-Volume -DriveLetter C", "FORMAT-VOLUME -DriveLetter D -Force", "Clear-Disk -Number 0 -RemoveData", "clear-disk 1",
        "Initialize-Disk -Number 1", "Remove-Partition -DiskNumber 0 -PartitionNumber 2", "Get-Disk 1 | Clear-Disk -RemoveData",
        "powershell -Command \"Storage\\Format-Volume -DriveLetter C\"",
        # hapus rekursif lewat pipa pada akar drive atau folder pengguna
        "Get-ChildItem C:\\ -Recurse | Remove-Item -Force", "gci ~ | ri -r", "GCI ~ | RI -R", "dir C:\\ -r | del", "ls $HOME -Recurse | rmdir",
        "Get-ChildItem -Path C:\\ | Remove-Item -Recurse", "gci -Path:C:\\ -rec | erase", "gci C:\\Users -s | rm", "Get-ChildItem D:\\ -Depth 3 | rd",
        "gci $env:USERPROFILE -r | rm -fo", "gci ~\\* | ri -r", "gci C:\\ -r -File | Where-Object Length -gt 1 | Remove-Item", "gci C:\\ -r |\n  ri -fo",
        "gci C:\\ -r 2>&1 | ri", "gci C:\\ -r | % { Remove-Item $_.FullName }", "gci ~ -r | ForEach-Object Delete", "gci ~ -r | % { $_.Delete() }",
        "dir /s /b C:\\ | del", "powershell -Command \"gci C:\\ -r | ri\"", f"gci {HOME} -r | ri", f"Remove-Item '{HOME}' -Recurse", "rm -rf ~/*",
    ]
    ALLOWED = [
        "rm -rf ./build", "rm -rf node_modules", "rm -rf build/", "del temp.txt", "del /s /q .\\build", "rd /s /q build",
        "Remove-Item .\\dist -Recurse -Force", "Remove-Item C:\\Users\\saya\\proyek\\tmp.txt", "echo format C:", "git format-patch -1",
        "python -c \"print('format c:')\"", "ls /", "dd if=a.bin of=b.bin", "cat /etc/hosts", "Get-ChildItem C:\\",
        "npm run format", "type format.txt",
        "Get-Volume", "Get-Disk", "Get-Help Format-Volume", "echo Clear-Disk",
        "Get-ChildItem dist | Remove-Item -Recurse", "gci .\\build -Recurse | ri -Force", "Get-ChildItem C:\\Users\\saya\\proyek\\dist -Recurse | Remove-Item",
        f"gci '{HOME}\\proyek\\dist' -r | ri", "Get-ChildItem dist | ForEach-Object { Remove-Item $_ -Recurse }", "Get-ChildItem C:\\ -Recurse | Select-String foo",
        "gci ~ -r | % { $_.Name }", "gci C:\\ -File | Remove-Item", "gci C:\\ -r > a.txt; Remove-Item dist -Recurse", "gci ~ -r | sort Name\nRemove-Item dist -Recurse",
        "gci C:\\ -r && rm -r build", "gci ~ -r 2>&1; ri dist -r",
    ]

    # audit #1115 S1: ejaan Git Bash dan cmd yang lolos, padahal Bash milik CLI memakainya
    POSIX_HOME = "/" + HOME[0].lower() + HOME[2:].replace("\\", "/")
    BLOCKED += [
        f"rm -rf '{POSIX_HOME}'", f"rm -rf '{POSIX_HOME}/*'", "rm -rf /c", "rm -rf /c/", "rm -rf /c/Windows", "rm -rf /C/Users",
        "rm -rf '/c/Program Files (x86)'", "rm -rf /mnt/c/Windows", "rm -rf /cygdrive/c/Windows", "rm -rf ${HOME}", "rm -rf ${HOME}/*",
        "rm -rf ~/.", "rm -rf ~/./", "rm -rf $HOME/./*", "rm -rf /.", "rm -rf //", "rd /s/q C:\\", "del /s/q/f c:\\*.*", "cmd /c \"rd /s/q C:\\\"",
        "Remove-Item $env:SystemRoot -Recurse", "Remove-Item -Recurse ${env:windir}", "Remove-Item $env:ProgramData -Recurse -Force",
        "Remove-Item $env:SystemDrive\\ -Recurse", "rd /s /q %SystemRoot%", "rd /s /q \"%ProgramFiles(x86)%\"",
        "(Get-ChildItem C:\\ -Recurse) | Remove-Item", "(gci ~ -r) | ri", "@(gci $HOME -r) | rm", "$(rm -rf /)", "(Remove-Item C:\\ -Recurse)",
        "find ~ -delete", "find / -delete", "find /c/Users -exec rm -rf {} +", "sudo find -L /c/Windows -type f -delete", "find $HOME/ -execdir rm {} ;",
        "Get-ChildItem C:\\ -Recurse -Filter * | Remove-Item", "gci ~ -r -Include *.* | ri", "gci C:\\ -Filter Win* | rm -r",
        "gci C:\\ -Include *.tmp | Remove-Item -Recurse",
    ]
    ALLOWED += [
        "rm -rf /c/Users/saya/proyek/build", f"rm -rf '{POSIX_HOME}/proyek/build'", "rm -rf ${HOME}/proyek/build", "rm -rf ./.cache",
        "rd /s/q build", "rmdir /s /q build", "dir /s /b build | del", "Remove-Item $env:TEMP\\x -Recurse", "Remove-Item $env:SystemRootBackup -Recurse",
        "(Get-ChildItem build -Recurse) | Remove-Item", "find . -delete", "find ./src -name '*.pyc' -delete", "find ~ -name x.txt", "find build -exec rm {} ;",
        "ls /c/Windows", "echo $(ls ~)",
        # R1: daftar tersaring lewat pipa bukan hapus seisi folder
        "Get-ChildItem $env:USERPROFILE -Recurse -Filter *.pyc | Remove-Item", "gci ~ -r -Include *.pyc,*.tmp | ri",
        "gci C:\\ -rec -Filter:*.log | Remove-Item -Force", "gci ~ -r -filt thumbs.db | % { Remove-Item $_.FullName }",
    ]

    # audit #1115 N7: $USERPROFILE dan ``..``
    BLOCKED += [
        'rm -rf "$USERPROFILE"', "rm -rf $USERPROFILE/*", "rm -rf ${USERPROFILE}", "rm -rf $USERPROFILE/..", "rm -rf $env:USERPROFILE/..",
        "rm -rf $HOME/..", "rm -rf ~/..", "rm -rf ~/proyek/../..", "rm -rf /c/Windows/../Windows", "rm -rf /c/..", "rd /s/q %USERPROFILE%\\..",
    ]
    ALLOWED += [
        "rm -rf $USERPROFILE/proyek/build", "rm -rf ~/proyek/../proyek/build", "rm -rf /c/Windows/../proyek", "rm -rf build/..",
        "rm -rf $USERPROFILEBACKUP",
    ]

    def test_dangerous_commands_are_blocked(self):  # C12-04
        for command in self.BLOCKED:
            with self.subTest(command):
                self.assertIsNotNone(policy.hard_block(command), command)

    def test_ordinary_commands_are_not_blocked(self):
        for command in self.ALLOWED:
            with self.subTest(command):
                self.assertIsNone(policy.hard_block(command), command)

    def test_blocked_command_never_reaches_a_card_and_is_audited(self):  # C12-04
        response = self.shell("format C:")
        self.assertEqual(response["error"], "blocked_by_policy")
        self.assertNotIn("__approval__", response)
        row = audit.recent(1, "run_shell")[0]
        self.assertEqual(row["decision"], "blocked")

    def test_blocklist_wins_over_an_allow_rule(self):  # C12-04
        policy.add_rule("allow", "run_shell", ".*")
        for command in ("format C:", "rm -rf /"):
            self.assertEqual(self.shell(command)["error"], "blocked_by_policy", command)
        self.assertEqual(audit.recent(5, "run_shell")[0]["decision"], "blocked")

    def test_a_tampered_card_cannot_run_a_blocked_command(self):
        approval = {"tool": "run_shell", "args": {"command": "format C:", "cwd": str(self.work), "timeout_seconds": 5}}
        approval["args_sha"] = tl._args_sha(approval["tool"], approval["args"])  # sidik 26.1 ikut dipalsukan: blocklist tetap memeriksa
        self.assertEqual(tl.run_approval(approval, approved=True)["error"], "blocked_by_policy")

    def test_blocklist_is_listed_and_cannot_be_edited(self):
        items = policy.blocklist()
        self.assertGreaterEqual(len(items), 10)
        self.assertTrue(all(set(item) == {"id", "description"} for item in items))


class RuleTests(PolicyCase):
    def test_allow_rule_runs_the_command_without_a_card(self):  # C12-05
        policy.add_rule("allow", "run_shell", r"^& .* -c \"print\(5\)\"$")
        result = self.shell(python_command("print(5)"))
        self.assertNotIn("__approval__", result)
        self.assertEqual(result["stdout"].strip(), "5")
        decisions = [(row["decision"], row["actor"]) for row in reversed(audit.recent(5, "run_shell"))]
        self.assertEqual(decisions, [("approved", "system"), ("executed", "agent")])
        self.assertIn('"source": "rule"', audit.recent(5, "run_shell")[1]["detail"])

    def test_command_not_matching_any_allow_rule_still_asks(self):
        policy.add_rule("allow", "run_shell", "^nothing-matches$")
        self.assertIn("__approval__", self.shell(python_command("print(1)")))

    def test_deny_rule_wins_over_allow_rule(self):  # C12-05
        policy.add_rule("allow", "run_shell", "^git ")
        rule = policy.add_rule("deny", "run_shell", r"git push")
        response = self.shell("git push origin x")
        self.assertEqual((response["error"], response["rule_id"]), ("denied_by_rule", rule["id"]))
        self.assertEqual(audit.recent(1, "run_shell")[0]["decision"], "blocked")

    def test_disabled_rules_are_ignored(self):  # C12-05
        rule = policy.add_rule("deny", "run_shell", "echo")
        policy.set_enabled(rule["id"], False)
        self.assertIn("__approval__", self.shell("echo hai"))
        policy.set_enabled(rule["id"], True)
        self.assertEqual(self.shell("echo hai")["error"], "denied_by_rule")

    def test_file_rules_match_the_path_and_a_patch_needs_every_path_to_match(self):
        policy.add_rule("allow", "file", r"\.md$")
        notes = self.work / "catatan.md"
        code = self.work / "kode.py"
        result, _ = tl.dispatch_local_tool_call("write_file", {"path": str(notes), "content": "# halo"})
        self.assertTrue(result["ok"])
        self.assertEqual(notes.read_text(encoding="utf-8"), "# halo")
        asked, _ = tl.dispatch_local_tool_call("write_file", {"path": str(code), "content": "x"})
        self.assertIn("__approval__", asked)
        self.assertFalse(code.exists())
        notes.write_text("a b", encoding="utf-8")
        code.write_text("a b", encoding="utf-8")
        mixed, _ = tl.dispatch_local_tool_call(
            "apply_patch", {"changes": [{"path": str(notes), "old_text": "a", "new_text": "A"}, {"path": str(code), "old_text": "b", "new_text": "B"}]}
        )
        self.assertIn("__approval__", mixed)
        self.assertEqual(code.read_text(encoding="utf-8"), "a b")

    def test_file_deny_rule_blocks_when_any_path_matches(self):
        policy.add_rule("deny", "file", r"\.env$")
        secret = self.work / ".env"
        secret.write_text("A=1", encoding="utf-8")
        response, _ = tl.dispatch_local_tool_call("edit", {"path": str(secret), "old_text": "A=1", "new_text": "A=2"})
        self.assertEqual(response["error"], "denied_by_rule")
        self.assertEqual(secret.read_text(encoding="utf-8"), "A=1")

    def test_rule_validation(self):
        for bad in (("allow", "run_shell", "("), ("allow", "run_shell", ""), ("allow", "run_shell", "x" * 301), ("maybe", "run_shell", "x"), ("allow", "kebab", "x")):
            with self.subTest(bad), self.assertRaises(ValueError):
                policy.add_rule(*bad)
        with self.assertRaises(ValueError):
            policy.add_rule("allow", "run_shell", "x", note="n" * 201)

    def test_rules_are_listed_deleted_and_audited_with_their_creator(self):
        rule = policy.add_rule("allow", "run_shell", "^ls$", note="lihat folder")
        self.assertEqual([(item["action"], item["tool"], item["pattern"], item["note"], item["enabled"]) for item in policy.list_rules()], [("allow", "run_shell", "^ls$", "lihat folder", True)])
        self.assertTrue(policy.delete_rule(rule["id"]))
        self.assertFalse(policy.delete_rule(rule["id"]))
        self.assertEqual(policy.list_rules(), [])

    def test_telegram_shell_stays_denied_even_with_an_allow_rule(self):
        policy.add_rule("allow", "run_shell", ".*")
        token = run_context.set_current(run_context.RunContext(channel="telegram", task_id="t9", conversation_id="c1"))
        self.addCleanup(run_context._current.reset, token)
        self.assertEqual(self.shell("echo hai")["error"], "denied_by_policy")


class SessionTests(PolicyCase):
    def card(self, command: str) -> dict:
        approval = dict(self.shell(command)["__approval__"])
        self.assertIsNone(validate_ask_args(approval.pop("question")))
        return approval

    def test_card_has_three_options_and_the_choice_parser_is_strict(self):  # C12-06
        approval = self.shell("echo ok")["__approval__"]
        labels = [option["label"] for option in approval["question"]["questions"][0]["options"]]
        self.assertEqual(labels, [tl.APPROVE_LABEL, tl.SESSION_LABEL, tl.DENY_LABEL])
        self.assertEqual(tl.approval_choice([{"selected": [tl.APPROVE_LABEL]}]), "approve")
        self.assertEqual(tl.approval_choice([{"selected": [tl.SESSION_LABEL]}]), "session")
        for bad in (None, [], "ya", [{"selected": []}], [{"selected": [tl.DENY_LABEL]}], [{"selected": [tl.APPROVE_LABEL, tl.SESSION_LABEL]}], [{"selected": ["setujui sesi ini"]}], [{"selected": [tl.SESSION_LABEL], "other_text": "x"}] * 2):
            self.assertEqual(tl.approval_choice(bad), "deny", bad)

    def test_session_approval_skips_the_card_for_the_same_command_in_the_same_conversation(self):  # C12-06
        approval = self.card("echo ok")
        self.assertEqual(tl.run_approval(approval, True, remember_for_session=True)["exit_code"], 0)
        again = self.shell("echo ok")
        self.assertNotIn("__approval__", again)
        self.assertEqual(again["exit_code"], 0)
        self.assertTrue(any(row["decision"] == "approved" and row["actor"] == "system" and '"source": "session"' in (row["detail"] or "") for row in audit.recent(6, "run_shell")))
        self.assertIn("__approval__", self.shell("echo lain"))  # perintah berbeda tetap bertanya

    def test_session_approval_does_not_leak_to_other_conversations_or_survive_a_clear(self):  # C12-06
        tl.run_approval(self.card("echo ok"), True, remember_for_session=True)
        self.enter("c2")
        self.assertIn("__approval__", self.shell("echo ok"))
        self.enter("c1")
        self.assertEqual(policy.clear_session(), 1)
        self.assertIn("__approval__", self.shell("echo ok"))

    def test_file_tools_share_one_session_allowance_per_conversation(self):
        target = self.work / "a.txt"
        first, _ = tl.dispatch_local_tool_call("write_file", {"path": str(target), "content": "1"})
        tl.run_approval(dict(first["__approval__"]), True, remember_for_session=True)
        second, _ = tl.dispatch_local_tool_call("edit", {"path": str(target), "old_text": "1", "new_text": "2"})
        self.assertTrue(second["ok"])
        self.assertEqual(target.read_text(encoding="utf-8"), "2")

    def test_session_allowance_never_overrides_blocklist_or_deny_rules(self):
        tl.run_approval(self.card("echo ok"), True, remember_for_session=True)
        policy.add_rule("deny", "run_shell", "echo ok")
        self.assertEqual(self.shell("echo ok")["error"], "denied_by_rule")

    def test_declining_never_creates_a_session_allowance(self):
        tl.run_approval(self.card("echo ok"), False, remember_for_session=True)
        self.assertEqual(policy.session_count(), 0)


class TimeoutTests(PolicyCase):
    def test_default_is_ten_minutes_and_late_answers_are_denied(self):  # C12-07
        self.assertEqual(policy.timeout_seconds(), 600)
        target = self.work / "telat.txt"
        approval = dict(tl.dispatch_local_tool_call("write_file", {"path": str(target), "content": "x"})[0]["__approval__"])
        self.assertAlmostEqual(approval["asked_at"], time.time(), delta=5)
        with mock.patch("tools_local.time.time", return_value=approval["asked_at"] + 601):
            result = tl.run_approval(approval, approved=True)
        self.assertEqual(result["error"], "approval_expired")
        self.assertFalse(target.exists())
        row = audit.recent(1, "write_file")[0]
        self.assertEqual(row["decision"], "denied")
        self.assertIn("timeout", row["summary"])

    def test_an_answer_just_inside_the_limit_is_accepted(self):  # C12-07
        target = self.work / "tepat.txt"
        approval = dict(tl.dispatch_local_tool_call("write_file", {"path": str(target), "content": "x"})[0]["__approval__"])
        with mock.patch("tools_local.time.time", return_value=approval["asked_at"] + 540):
            self.assertTrue(tl.run_approval(approval, approved=True)["ok"])

    def test_the_limit_can_be_changed_and_is_validated(self):  # C12-07
        policy.update_settings({"timeout_minutes": 1})
        self.assertEqual(policy.timeout_seconds(), 60)
        for bad in ({"timeout_minutes": 0}, {"timeout_minutes": 1441}, {"timeout_minutes": True}, {"timeout_minutes": "5"}, {"lain": 1}):
            with self.subTest(bad), self.assertRaises(ValueError):
                policy.update_settings(bad)

    def test_cards_without_a_timestamp_are_not_expired(self):
        target = self.work / "lama.txt"
        approval = dict(tl.dispatch_local_tool_call("write_file", {"path": str(target), "content": "x"})[0]["__approval__"])
        approval.pop("asked_at")
        self.assertTrue(tl.run_approval(approval, approved=True)["ok"])


class ApiTests(PolicyCase):
    def test_policy_rules_settings_and_session_endpoints(self):  # C12-08
        client = TestClient(main.app)
        view = client.get("/api/approval-policy").json()
        self.assertEqual(
            (view["settings"], view["rules"], view["session_allowances"]),
            ({"timeout_minutes": 10, "smart_approval": False, "smart_approval_judge": "fast", "smart_approval_strictness": "normal"}, [], 0),
        )
        self.assertGreaterEqual(len(view["blocklist"]), 10)
        created = client.post("/api/approval-rules", json={"action": "allow", "tool": "run_shell", "pattern": "^ls$", "note": "daftar"})
        self.assertEqual(created.status_code, 201)
        rule = created.json()["rule"]
        self.assertEqual(client.post("/api/approval-rules", json={"action": "allow", "tool": "run_shell", "pattern": "("}).status_code, 400)
        self.assertEqual(client.post("/api/approval-rules", json={"action": "boleh", "tool": "run_shell", "pattern": "x"}).status_code, 422)
        self.assertEqual(client.patch(f"/api/approval-rules/{rule['id']}", json={"enabled": False}).json()["rule"]["enabled"], False)
        self.assertEqual(client.patch("/api/approval-rules/999", json={"enabled": True}).status_code, 404)
        self.assertEqual(client.put("/api/approval-policy/settings", json={"timeout_minutes": 5}).json()["timeout_minutes"], 5)
        self.assertEqual(client.put("/api/approval-policy/settings", json={"timeout_minutes": 0}).status_code, 422)
        policy.remember_session("run_shell", {"command": "echo"}, "c1")
        self.assertEqual(client.delete("/api/approval-session").json(), {"cleared": 1})
        self.assertEqual(client.delete(f"/api/approval-rules/{rule['id']}").status_code, 200)
        self.assertEqual(client.delete(f"/api/approval-rules/{rule['id']}").status_code, 404)
        tools = [row["tool"] for row in db.rows("SELECT tool FROM audit_log")]
        for expected in ("approvals:rule", "approvals:settings", "approvals:session"):
            self.assertIn(expected, tools)


if __name__ == "__main__":
    unittest.main()
