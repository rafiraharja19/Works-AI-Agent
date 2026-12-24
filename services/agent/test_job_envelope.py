"""Fase 18.5b: jadwal dengan izin di depan (amplop izin)."""

import asyncio
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from fastapi.testclient import TestClient

import approval_policy
import folder_gate
import job_envelope
import main
import remote_access
import run_context
import scheduler
from routers import admin
import tools_local as tl
from store import audit, checkpoints, db
from store import jobs as job_store

SPEC = {"time": "03:00"}


class EnvelopeCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.dl = self.root / "Downloads"
        self.sorted = self.root / "Terurut"
        self.elsewhere = self.root / "Lain"
        for folder in (self.dl, self.sorted, self.elsewhere):
            folder.mkdir()
        (self.dl / "a.pdf").write_text("a", encoding="utf-8")
        (self.dl / "b.jpg").write_text("b", encoding="utf-8")
        (self.elsewhere / "rahasia.txt").write_text("jangan", encoding="utf-8")
        # Aturan "folder amplop harus diizinkan" diuji di AllowedFolderRuleTests; sisanya menguji mekanika amplop di luar folder izin.
        self.covered = mock.patch.object(folder_gate, "covered", return_value=True)
        self.covered.start()
        self.addCleanup(mock.patch.stopall)
        self.job = job_store.create_job("sortir", "Sortir Downloads", "daily", SPEC)
        self.envelope = {
            "read_folders": [str(self.dl)],
            "write_folders": [str(self.dl), str(self.sorted)],
            "tools": ["list_dir", "read_file", "move_files", "run_shell", "write_file"],
            "shell_patterns": ["^mkdir "],
            "max_actions": 50,
        }

    def approve(self):
        status = job_envelope.set_envelope(self.job["id"], self.envelope)
        job_envelope.approve(self.job["id"], status["hash"])
        return job_envelope.load_for_run(job_store.get_job(self.job["id"]))

    def run_as_job(self, envelope):
        token = run_context.set_current(run_context.RunContext(conversation_id=None, task_id="t1", channel="scheduler", envelope=envelope))
        self.addCleanup(run_context._current.reset, token)

    def call(self, name, args):
        return tl.dispatch_local_tool_call(name, args)[0]

    def envelope_rows(self):
        return [row for row in audit.recent(80) if "envelope" in (row["detail"] or "")]


class ValidationTests(EnvelopeCase):
    def bad(self, **change):
        with self.assertRaises(job_envelope.EnvelopeError):
            job_envelope.validate({**self.envelope, **change})

    def test_a_good_envelope_is_normalised(self):
        clean = job_envelope.validate(self.envelope)
        self.assertEqual(clean["max_actions"], 50)
        self.assertEqual(clean["tools"], sorted(self.envelope["tools"]))

    def test_whole_drives_missing_folders_and_forbidden_paths_are_rejected(self):
        import os

        drive = os.path.splitdrive(str(self.root))[0] + "\\"
        self.bad(write_folders=[drive])
        self.bad(write_folders=[str(self.root / "tidak-ada")])
        self.bad(write_folders=[os.environ.get("SystemRoot", "C:/Windows")])
        self.bad(write_folders=[str(Path.home() / ".ssh")])
        self.bad(read_folders=[], write_folders=[])

    def test_tools_patterns_and_limits_are_checked(self):
        self.bad(tools=[])
        self.bad(tools=["mcp_call"])
        self.bad(tools=["run_shell"], shell_patterns=[])
        self.bad(shell_patterns=["("])
        self.bad(shell_patterns=["x" * 300])
        self.bad(max_actions=0)
        self.bad(max_actions=5000)
        self.bad(max_actions=True)
        with self.assertRaises(job_envelope.EnvelopeError):
            job_envelope.validate({**self.envelope, "tambahan": 1})
        with self.assertRaises(job_envelope.EnvelopeError):
            job_envelope.validate({**self.envelope, "tools": ["write_file"], "write_folders": [], "read_folders": [str(self.dl)]})


class AllowedFolderRuleTests(EnvelopeCase):
    """Folder baru atau yang diperlebar di amplop harus berada di dalam folder izin."""

    def setUp(self):
        super().setUp()
        self.covered.stop()
        for folder in (self.dl, self.sorted):
            audit.add_folder(str(folder), "readwrite")

    def refused(self, **change):
        with self.assertRaises(job_envelope.EnvelopeError):
            job_envelope.set_envelope(self.job["id"], {**self.envelope, **change})

    def test_new_or_wider_folders_must_be_allowed(self):
        self.refused(write_folders=[str(self.elsewhere)])
        self.refused(read_folders=[str(self.elsewhere)])
        audit.add_folder(str(self.elsewhere), "read")
        self.refused(write_folders=[str(self.elsewhere)])
        self.assertIsNotNone(job_envelope.set_envelope(self.job["id"], {**self.envelope, "read_folders": [str(self.elsewhere)]}))

    def test_an_old_envelope_keeps_its_outside_folder_until_it_changes(self):
        old = {**self.envelope, "read_folders": [str(self.elsewhere)]}
        db.execute("UPDATE scheduled_jobs SET envelope = ? WHERE id = ?", (json.dumps(job_envelope.validate(old)), self.job["id"]))
        self.assertIsNotNone(job_envelope.set_envelope(self.job["id"], {**old, "max_actions": 7}))
        self.refused(read_folders=[str(self.elsewhere)], write_folders=[str(self.elsewhere)])

    # --- F4: folder lama dan folder yang dicabut, diuji saat DIJALANKAN ---

    def approve_before_the_gate(self, **change) -> str:
        """Amplop yang disetujui sebelum gerbang folder: hash polos, tanpa tanda."""
        envelope = job_envelope.validate({**self.envelope, **change})
        db.execute("UPDATE scheduled_jobs SET envelope = ?, envelope_hash = NULL WHERE id = ?", (json.dumps(envelope), self.job["id"]))
        db.execute("UPDATE scheduled_jobs SET envelope_hash = ?, envelope_approved_at = ? WHERE id = ?", (job_envelope.status(self.job["id"])["hash"], db.now_iso(), self.job["id"]))
        return audit.normalize(str(self.elsewhere))

    def loaded(self):
        return job_envelope.load_for_run(job_store.get_job(self.job["id"]))

    def notices(self) -> list[dict]:
        return db.rows("SELECT * FROM notifications WHERE job_id = ?", (self.job["id"],))

    def revoke(self, folder) -> None:
        asyncio.run(admin.remove_folder(str(folder)))

    def test_an_old_approval_still_runs_with_its_outside_folder_also_after_an_unrelated_edit(self):
        outside = self.approve_before_the_gate(read_folders=[str(self.elsewhere)])
        self.assertIn(outside, self.loaded().read_folders)
        status = job_envelope.set_envelope(self.job["id"], {**job_envelope.status(self.job["id"])["envelope"], "max_actions": 7})
        job_envelope.approve(self.job["id"], status["hash"])
        self.assertIn(outside, self.loaded().read_folders)
        self.assertEqual(self.notices(), [])

    def test_a_new_approval_never_opens_a_folder_that_is_no_longer_allowed(self):
        self.approve()
        audit.remove_folder(str(self.dl))  # tanpa rute: penyaringan saat dijalankan tetap berlaku
        self.assertNotIn(audit.normalize(str(self.dl)), self.loaded().read_folders + self.loaded().write_folders)

    def test_revoking_a_folder_removes_it_from_old_and_new_envelopes_and_tells_the_owner(self):
        for approve in (self.approve, lambda: self.approve_before_the_gate(read_folders=[str(self.dl)])):
            audit.add_folder(str(self.dl), "readwrite")
            db.execute("DELETE FROM notifications")
            approve()
            self.revoke(self.dl)
            status = job_envelope.status(self.job["id"])
            self.assertFalse(status["approved"])
            self.assertNotIn(audit.normalize(str(self.dl)), status["envelope"]["read_folders"] + status["envelope"]["write_folders"])
            self.assertIsNone(self.loaded())
            self.assertEqual({row["channel"] for row in self.notices()}, {"history", "desktop"})
            self.assertIn("approve", self.notices()[0]["body"])

    def test_revoking_a_parent_drops_the_child_and_narrowing_to_read_drops_write_access(self):
        audit.add_folder(str(self.root), "readwrite")
        audit.remove_folder(str(self.dl))
        audit.remove_folder(str(self.sorted))
        self.approve()
        self.revoke(self.root)
        self.assertEqual(job_envelope.status(self.job["id"])["envelope"]["write_folders"], [])
        audit.add_folder(str(self.sorted), "readwrite")
        self.approve_before_the_gate(read_folders=[], write_folders=[str(self.sorted)])
        asyncio.run(admin.add_folder(admin.FolderRequest(path=str(self.sorted), access="read")))
        self.assertEqual(job_envelope.status(self.job["id"])["envelope"]["write_folders"], [])
        self.assertIsNone(self.loaded())

    def test_revoking_an_unrelated_folder_leaves_an_old_envelope_alone(self):
        outside = self.approve_before_the_gate(read_folders=[str(self.elsewhere)])
        self.revoke(self.sorted)
        self.assertIsNotNone(job_envelope.status(self.job["id"])["envelope"])
        self.assertIn(outside, job_envelope.status(self.job["id"])["envelope"]["read_folders"])

    def test_a_restore_does_not_bring_a_dropped_folder_back_through_a_job(self):
        self.approve_before_the_gate(read_folders=[])
        with db.connection() as conn:
            live = folder_gate.snapshot(conn)
        self.approve_before_the_gate(read_folders=[str(self.elsewhere)])  # isi cadangan: folder yang kini tidak ada di mana pun
        with db.connection() as conn:
            skipped = folder_gate.prune(conn, live)
        self.assertIn(audit.normalize(str(self.elsewhere)), skipped)
        self.assertIsNone(self.loaded())
        self.assertEqual(job_envelope.status(self.job["id"])["envelope"]["read_folders"], [])

    def test_a_suggested_grant_never_names_an_outside_folder(self):
        self.assertIsNone(job_envelope.propose_grant(self.job["id"], "write_file", str(self.elsewhere / "x.txt")))
        self.assertIsNotNone(job_envelope.propose_grant(self.job["id"], "write_file", str(self.sorted / "x.txt")))


class ApprovalBindingTests(EnvelopeCase):
    def test_not_active_until_the_owner_approves_the_hash_they_saw(self):
        status = job_envelope.set_envelope(self.job["id"], self.envelope)
        self.assertFalse(status["approved"])
        self.assertIsNone(job_envelope.load_for_run(job_store.get_job(self.job["id"])))
        with self.assertRaises(job_envelope.EnvelopeError):
            job_envelope.approve(self.job["id"], "0" * 64)
        approved = job_envelope.approve(self.job["id"], status["hash"])
        self.assertTrue(approved["approved"])
        self.assertIsNotNone(job_envelope.load_for_run(job_store.get_job(self.job["id"])))
        self.assertEqual(audit.recent(1, "job_envelope")[0]["decision"], "approved")

    def test_changing_the_instruction_schedule_mode_or_envelope_revokes_it(self):
        self.approve()
        for change in ({"instruction": "Hapus semuanya"}, {"schedule_kind": "daily", "schedule_spec": {"time": "04:00"}}, {"mode": "auto"}):
            with self.subTest(change=change):
                self.approve()
                job_store.update_job(self.job["id"], change)
                self.assertFalse(job_envelope.status(self.job["id"])["approved"])
                self.assertIsNone(job_envelope.load_for_run(job_store.get_job(self.job["id"])))
                job_store.update_job(self.job["id"], {"instruction": "Sortir Downloads", "mode": "manual", "schedule_kind": "daily", "schedule_spec": SPEC})
        self.approve()
        job_envelope.set_envelope(self.job["id"], {**self.envelope, "max_actions": 99})
        self.assertFalse(job_envelope.status(self.job["id"])["approved"])

    def test_editing_the_database_directly_voids_the_approval(self):
        self.approve()
        tampered = {**self.envelope, "write_folders": [str(self.elsewhere)], "tools": ["write_file"]}
        db.execute("UPDATE scheduled_jobs SET envelope = ? WHERE id = ?", (json.dumps(tampered), self.job["id"]))
        self.assertFalse(job_envelope.status(self.job["id"])["approved"])
        self.assertIsNone(job_envelope.load_for_run(job_store.get_job(self.job["id"])))

    def test_clear_removes_the_envelope(self):
        self.approve()
        self.assertTrue(job_envelope.clear(self.job["id"]))
        self.assertIsNone(job_envelope.load_for_run(job_store.get_job(self.job["id"])))
        self.assertFalse(job_envelope.clear("tidak-ada"))


class RunTests(EnvelopeCase):
    def test_sorting_inside_the_envelope_runs_without_any_card(self):
        self.run_as_job(self.approve())
        self.assertIn("a.pdf", [entry["name"] for entry in self.call("list_dir", {"path": str(self.dl)})["entries"]])  # tanpa folder izin biasa dan tanpa kartu
        self.assertEqual(self.call("read_file", {"path": str(self.dl / "a.pdf")})["content"], "a")
        made = self.call("run_shell", {"command": f'mkdir "{self.sorted / "PDF"}"', "cwd": str(self.sorted)})
        self.assertNotIn("__approval__", made)
        moved = self.call("move_files", {"moves": [{"from": str(self.dl / "a.pdf"), "to": str(self.sorted / "PDF" / "a.pdf")}]})
        self.assertTrue(moved.get("ok"), moved)
        self.assertEqual(moved.get("auto_source"), "envelope")
        self.assertTrue((self.sorted / "PDF" / "a.pdf").exists())
        self.assertEqual(self.call("write_file", {"path": str(self.sorted / "ringkasan.txt"), "content": "1 berkas"}).get("ok"), True)
        rows = self.envelope_rows()
        self.assertTrue(rows and all(row["actor"] == "system" and row["decision"] == "approved" for row in rows[:3]))
        self.assertIn('"source": "envelope"', rows[0]["detail"])

    def test_everything_outside_the_envelope_still_asks_or_refuses(self):
        self.run_as_job(self.approve())
        secret = str(self.elsewhere / "rahasia.txt")
        self.assertEqual(self.call("read_file", {"path": secret})["__approval__"]["tool"], "outside_access")  # di luar amplop = kartu (16b)
        self.assertEqual(self.call("write_file", {"path": str(self.elsewhere / "x.txt"), "content": "x"})["__approval__"]["tool"], "outside_access")
        self.assertEqual(self.call("move_files", {"moves": [{"from": str(self.dl / "b.jpg"), "to": str(self.elsewhere / "b.jpg")}]})["__approval__"]["tool"], "move_files")
        self.assertTrue((self.dl / "b.jpg").exists())
        self.assertIn("__approval__", self.call("edit", {"path": str(self.dl / "b.jpg"), "old_text": "b", "new_text": "c"}))  # tool tidak ada di amplop

    def test_a_read_folder_is_not_writable(self):
        self.envelope["write_folders"] = [str(self.sorted)]
        self.run_as_job(self.approve())
        self.assertEqual(self.call("read_file", {"path": str(self.dl / "a.pdf")})["content"], "a")
        self.assertEqual(self.call("write_file", {"path": str(self.dl / "baru.txt"), "content": "x"})["__approval__"]["tool"], "outside_access")

    def test_shell_must_match_the_pattern_in_every_segment_and_stay_in_folders(self):
        self.run_as_job(self.approve())
        for command in (
            "del a.pdf", "mkdir x; del y", "mkdir x && curl https://contoh.id", "mkdir x > hasil.txt", "mkdir $(whoami)", "mkdir `x`", "mkdir ..\\keluar",
            f'mkdir "{self.elsewhere / "z"}"', "mkdir C:\\Windows\\x", "powershell -c mkdir x", "mkdir %TEMP%",
        ):
            with self.subTest(command=command):
                result = self.call("run_shell", {"command": command, "cwd": str(self.sorted)})
                self.assertIn("__approval__", result, result)
        self.assertEqual(self.call("run_shell", {"command": "mkdir ok", "cwd": str(self.elsewhere)}).get("error"), "permission_denied")  # cwd di luar folder tulis: ditolak seperti biasa (shell tidak punya kartu luar folder)

    def test_the_action_limit_stops_the_run_at_the_card(self):
        self.envelope["max_actions"] = 2
        self.run_as_job(self.approve())
        for name in ("a1.txt", "a2.txt"):
            self.assertTrue(self.call("write_file", {"path": str(self.sorted / name), "content": "x"}).get("ok"))
        third = self.call("write_file", {"path": str(self.sorted / "a3.txt"), "content": "x"})
        self.assertIn("__approval__", third)
        self.assertFalse((self.sorted / "a3.txt").exists())

    def test_secrets_hooks_missing_checkpoints_and_missing_approval_ask(self):
        self.run_as_job(self.approve())
        args = {"path": str(self.sorted / "k.txt"), "content": "x"}
        with mock.patch.object(checkpoints, "ready", return_value=False):
            self.assertIn("__approval__", self.call("write_file", args))
        with mock.patch("tool_hooks.forced", return_value=True):
            self.assertIn("__approval__", self.call("write_file", args))
        self.assertEqual(job_envelope.allows("run_shell", {"command": "mkdir x", "cwd": str(self.sorted), "secrets": ["secret:a"]}, job_envelope.load_for_run(job_store.get_job(self.job["id"])))[0], False)
        self.run_as_job(None)  # job tanpa amplop yang disetujui
        self.assertEqual(self.call("write_file", args)["__approval__"]["tool"], "outside_access")

    def test_hard_blocklist_and_user_deny_rules_beat_the_envelope(self):
        self.envelope["shell_patterns"] = [".*"]
        self.run_as_job(self.approve())
        self.assertEqual(self.call("run_shell", {"command": "rm -rf /", "cwd": str(self.sorted)})["error"], "blocked_by_policy")
        approval_policy.add_rule("deny", "file", r"\.keep$")
        denied = self.call("write_file", {"path": str(self.sorted / "x.keep"), "content": "x"})
        self.assertEqual(denied["error"], "denied_by_rule")
        self.assertFalse((self.sorted / "x.keep").exists())

    def test_forbidden_paths_cannot_be_reached_even_if_a_folder_inside_them_were_listed(self):
        envelope = self.approve()
        self.run_as_job(envelope)
        self.assertEqual(self.call("read_file", {"path": str(Path.home() / ".ssh" / "id_rsa")})["error"], "permission_denied")

    def test_the_envelope_does_not_exist_for_a_plan_job(self):
        import plan_mode

        envelope = self.approve()
        token = run_context.set_current(run_context.RunContext(task_id="t1", channel="scheduler", envelope=envelope, work_mode="plan"))
        self.addCleanup(run_context._current.reset, token)
        self.assertEqual(plan_mode.blocked("write_file", {})["error"], "plan_mode_blocked")


class WiringTests(unittest.IsolatedAsyncioTestCase):
    async def test_scheduler_passes_only_an_approved_envelope(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        folder = Path(tmp.name).resolve()
        job = job_store.create_job("j", "isi", "daily", SPEC)
        captured = {}

        async def fake_receive(principal, text, **kwargs):
            captured.update(kwargs)
            return SimpleNamespace(conversation_id=None)

        with mock.patch("channels.layer", SimpleNamespace(receive_message=fake_receive)):
            await scheduler.default_start_run(job_store.get_job(job["id"]))
            self.assertIsNone(captured["envelope"])
            audit.add_folder(str(folder), "readwrite")
            status = job_envelope.set_envelope(job["id"], {"read_folders": [str(folder)], "write_folders": [str(folder)], "tools": ["write_file"], "shell_patterns": [], "max_actions": 3})
            await scheduler.default_start_run(job_store.get_job(job["id"]))
            self.assertIsNone(captured["envelope"])  # disimpan tetapi belum disetujui
            job_envelope.approve(job["id"], status["hash"])
            await scheduler.default_start_run(job_store.get_job(job["id"]))
            self.assertEqual(captured["envelope"].job_id, job["id"])


class ApiTests(EnvelopeCase):
    def setUp(self):
        super().setUp()
        self.client = TestClient(main.app)
        self.url = f"/api/schedule/jobs/{self.job['id']}/envelope"

    def test_review_approve_change_and_clear_flow(self):
        self.assertEqual(self.client.get(self.url).json()["envelope"], None)
        put = self.client.put(self.url, json=self.envelope)
        self.assertEqual(put.status_code, 200, put.text)
        body = put.json()
        self.assertFalse(body["approved"])
        self.assertIn("at most 50 actions per run", body["summary"])
        self.assertEqual(self.client.post(self.url + "/approve", json={"hash": "0" * 64}).status_code, 409)
        approved = self.client.post(self.url + "/approve", json={"hash": body["hash"]})
        self.assertTrue(approved.json()["approved"])
        self.assertEqual(self.client.patch(f"/api/schedule/jobs/{self.job['id']}", json={"instruction": "Sesuatu yang lain"}).status_code, 200)
        self.assertFalse(self.client.get(self.url).json()["approved"])
        self.assertEqual(self.client.delete(self.url).json(), {"cleared": True})
        self.assertIsNone(self.client.get(self.url).json()["envelope"])

    def test_validation_and_missing_jobs(self):
        self.assertEqual(self.client.put(self.url, json={**self.envelope, "tools": ["mcp_call"]}).status_code, 400)
        self.assertEqual(self.client.put(self.url, json={**self.envelope, "tambahan": 1}).status_code, 422)
        self.assertEqual(self.client.put("/api/schedule/jobs/tidak-ada/envelope", json=self.envelope).status_code, 404)
        self.assertEqual(self.client.get("/api/schedule/jobs/tidak-ada/envelope").status_code, 404)
        self.assertEqual(self.client.post("/api/schedule/jobs/tidak-ada/envelope/approve", json={"hash": "0" * 64}).status_code, 404)

    def test_remote_devices_cannot_touch_envelopes(self):
        for method in ("GET", "PUT", "POST", "DELETE"):
            path = f"/api/schedule/jobs/abc/envelope{'/approve' if method == 'POST' else ''}"
            self.assertFalse(any(method in methods and pattern.match(path) for methods, pattern in remote_access.ALLOWED), (method, path))


if __name__ == "__main__":
    unittest.main()


class GrantTests(EnvelopeCase):
    """8.4b: usulan "Add to job permissions" dari Inbox. Yang ditambahkan hanya yang sempit; bila ragu, tidak ada usulan."""

    def propose(self, tool, target="", command=""):
        return job_envelope.propose_grant(self.job["id"], tool, target, command)

    def apply(self, grant):
        status = job_envelope.set_envelope(self.job["id"], grant["envelope"])
        job_envelope.approve(self.job["id"], status["hash"])
        return job_envelope.load_for_run(job_store.get_job(self.job["id"]))

    def shell(self, envelope, command):
        return job_envelope.allows("run_shell", {"command": command, "cwd": str(self.dl)}, envelope)[0]

    def test_a_file_tool_adds_exactly_the_folder_of_the_file(self):
        self.approve()
        grant = self.propose("write_file", str(self.elsewhere / "new.txt"))
        self.assertEqual(grant["adds"]["write_folders"], [audit.normalize(str(self.elsewhere))])
        self.assertEqual(grant["adds"]["shell_patterns"], [])
        envelope = self.apply(grant)
        self.assertTrue(job_envelope.allows("write_file", {"path": str(self.elsewhere / "x.txt")}, envelope)[0])
        self.assertFalse(job_envelope.allows("write_file", {"path": str(self.root / "x.txt")}, envelope)[0], "tidak melebar ke folder induk")

    def test_a_read_tool_adds_a_read_folder_only(self):
        self.approve()
        grant = self.propose("read_file", str(self.elsewhere / "rahasia.txt"))
        self.assertEqual((grant["adds"]["read_folders"], grant["adds"]["write_folders"]), ([audit.normalize(str(self.elsewhere))], []))

    def test_folder_names_with_spaces_and_quotes_are_kept_exact(self):
        odd = self.root / "Mi Docs 'q' (2)"
        odd.mkdir()
        self.approve()
        grant = self.propose("write_file", str(odd / "a.txt"))
        self.assertEqual(grant["adds"]["write_folders"], [audit.normalize(str(odd))])

    def test_already_covered_request_gives_no_proposal(self):
        self.approve()
        self.assertIsNone(self.propose("write_file", str(self.dl / "x.txt")))

    def test_unsafe_file_targets_give_no_proposal(self):
        self.approve()
        for target in ("relative\\x.txt", str(self.dl / ".." / "Lain" / "x.txt"), str(self.elsewhere / "nope" / "x.txt"), self.root.anchor + "x.txt", "", "a\x00b"):
            self.assertIsNone(self.propose("write_file", target), target)
        self.assertIsNone(self.propose("outside_access", str(self.elsewhere / "x.txt")))
        self.assertIsNone(self.propose("run_shell", "", ""), "perintah kosong")

    def test_shell_adds_one_exact_escaped_pattern_per_segment(self):
        self.approve()
        grant = self.propose("run_shell", command="attrib kecil && attrib besar")
        self.assertEqual(grant["adds"]["shell_patterns"], ["^attrib\\ kecil$", "^attrib\\ besar$"])
        envelope = self.apply(grant)
        self.assertTrue(self.shell(envelope, "attrib kecil"))
        self.assertTrue(self.shell(envelope, "attrib besar && attrib kecil"))
        self.assertFalse(self.shell(envelope, "attrib kecilx"))
        self.assertFalse(self.shell(envelope, "attrib kecil extra"))
        self.assertFalse(self.shell(envelope, "attrib besar && attrib lain"))

    def test_regex_special_characters_in_a_command_match_only_literally(self):
        self.approve()
        grant = self.propose("run_shell", command="echo a.b+c*d(e)[f]{g}")
        self.assertEqual(grant["adds"]["shell_patterns"], ["^echo\\ a\\.b\\+c\\*d\\(e\\)\\[f\\]\\{g\\}$"])
        envelope = self.apply(grant)
        self.assertTrue(self.shell(envelope, "echo a.b+c*d(e)[f]{g}"))
        self.assertFalse(self.shell(envelope, "echo aXb+c*d(e)[f]{g}"), "titik harus literal")
        self.assertFalse(self.shell(envelope, "echo a.bbbc*d(e)[f]{g}"), "+ harus literal")
        self.assertFalse(self.shell(envelope, "echo a.b+c*d(e)[f]{g}x"))

    def test_quotes_and_spaces_follow_the_text_the_runtime_checks(self):
        self.approve()
        grant = self.propose("run_shell", command='attrib "dua kata"')
        self.assertEqual(grant["adds"]["shell_patterns"], ["^attrib\\ dua\\ kata$"])
        envelope = self.apply(grant)
        self.assertTrue(self.shell(envelope, 'attrib "dua kata"'))
        self.assertFalse(self.shell(envelope, 'attrib "dua katax"'))

    def test_shell_commands_that_could_never_pass_give_no_proposal(self):
        self.approve()
        for command in ("curl http://x", "mkdir a > out.txt", "mkdir $HOME", "mkdir `x`", f"mkdir {self.elsewhere}\\x", "mkdir ..\\x", "mkdir " + "a" * 300, ""):
            self.assertIsNone(self.propose("run_shell", command=command), command)

    def test_shell_needs_an_existing_write_folder(self):
        self.assertIsNone(self.propose("run_shell", command="mkdir kecil"), "job tanpa amplop")

    def test_an_unapproved_draft_envelope_is_not_approved_along_the_way(self):
        job_envelope.set_envelope(self.job["id"], self.envelope)
        self.assertIsNone(self.propose("write_file", str(self.elsewhere / "x.txt")))

    def test_a_job_without_envelope_gets_a_minimal_one(self):
        grant = self.propose("write_file", str(self.elsewhere / "x.txt"))
        self.assertIsNone(grant["base_hash"])
        self.assertEqual((grant["envelope"]["tools"], grant["envelope"]["read_folders"]), (["write_file"], []))
        self.assertEqual(grant["envelope"]["write_folders"], [audit.normalize(str(self.elsewhere))])

    def test_base_hash_is_the_hash_of_the_current_envelope(self):
        self.approve()
        self.assertEqual(self.propose("write_file", str(self.elsewhere / "x.txt"))["base_hash"], job_envelope.status(self.job["id"])["hash"])
        self.assertIsNone(job_envelope.propose_grant("no-such-job", "write_file", str(self.elsewhere / "x.txt")))
