"""Paket B (keputusan pemilik 24 Des 2026): kartu akses berkas di luar folder izin hanya bisa disetujui sesudah dialog Windows di komputer."""

from __future__ import annotations

import unittest
from pathlib import Path
from unittest import mock

from fastapi import HTTPException

import approval_policy
import bot_policy
import folder_gate
import job_envelope
import model_registry
import pending_tool_calls
import permissions
import run_context
import test_folder_confirm as folder_base
import test_subagent_bot_policy
import tools_local
import work_mode
from chat_pipeline.resume_response import _prepare_ask_user_response
from schemas import AskUserQuestionResponseRequest
from store import app_settings, audit, db


class Base(folder_base.Base):
    def setUp(self):
        super().setUp()
        app_settings.set_outside_access(True)
        audit.add_folder(str(self.work), "readwrite")
        self.outside = self.root / "other"
        self.target = self.outside / "a.txt"
        self.target.write_text("isi", encoding="utf-8")
        row = db.insert("conversations", {"origin_channel": "desktop"})
        self.cid = row["id"]
        self.set_context()
        self.addCleanup(permissions.clear_session_grants)
        self.addCleanup(approval_policy.clear_session)
        self.addCleanup(folder_gate._confirmed.clear)

    def set_context(self, **extra):
        values = {"channel": "desktop", "task_id": "t1", "conversation_id": self.cid, **extra}
        token = run_context.set_current(run_context.RunContext(**values))
        self.addCleanup(run_context._current.reset, token)

    def call(self, name, args):
        return tools_local.dispatch_local_tool_call(name, args)[0]

    def card(self, name="write_file", args=None):
        args = args or {"path": str(self.outside / "baru.txt"), "content": "x", "overwrite": False}
        return self.call(name, args)["__approval__"]

    def move_card(self):
        return self.card("move_files", {"moves": [{"from": str(self.target), "to": str(self.work / "a.txt")}]})

    def save(self, approval) -> str:
        approval = dict(approval)
        question = approval.pop("question")
        state = {"contents": [{"role": "user", "parts": [{"text": "x"}]}], "system_instruction": "s", "model": next(iter(model_registry.MODELS)), "tool_name": "ask_user_question", "approval": {**approval, "slot": 0, "results": [None], "image_parts": []}}
        return pending_tool_calls.save_pending_tool_call(self.cid, "ask_user_question", state, questions=question["questions"])

    def confirm(self, pending_id, scope="once", **overrides):
        info = self.client.get(f"/api/permissions/cards/{pending_id}").json()
        proof = self.proof_for(info, pending_id, scope, **overrides)
        return self.client.post(f"/api/permissions/cards/{pending_id}/confirm", json={"scope": scope, "proof": proof})

    def proof_for(self, info, pending_id, scope="once", *, access=None, kind=None, subject=None, **kwargs):
        # ``proof`` milik tes dasar menormalkan jalur; di sini subjeknya sidik, jadi ditandatangani langsung.
        return folder_base_sign(kind or f"card:{scope}", access or info["access"], subject or info["subject"], pending_id, **kwargs)

    def answer(self, pending_id, choice="approve"):
        body = AskUserQuestionResponseRequest(pending_id=pending_id, answers=[{"question": "q", "selected": [choice]}])
        return _prepare_ask_user_response(body)

    def run_card(self, approval, pending_id, **kwargs):
        return tools_local.run_approval({**approval, "pending_id": pending_id}, True, **kwargs)


def folder_base_sign(kind, access, subject, pending_id, *, secret=folder_base.SECRET, ttl=60):
    import hashlib
    import hmac
    import time
    import uuid

    nonce, exp = uuid.uuid4().hex, int(time.time()) + ttl
    message = "\n".join([kind, access, subject, pending_id, str(exp), nonce])
    return {"nonce": nonce, "exp": exp, "mac": hmac.new(secret.encode(), message.encode(), hashlib.sha256).hexdigest()}


class ProofTest(Base):
    def test_without_proof_nothing_runs_and_no_session_grant_is_left(self):
        approval = self.card()
        for remember in (False, True):
            result = self.run_card(approval, "p1", remember_for_session=remember)
            self.assertEqual(result.get("error"), "desktop_confirmation_required", result)
        self.assertFalse((self.outside / "baru.txt").exists())
        self.assertEqual(permissions.session_grants(self.cid), [])

    def test_prepare_lists_action_paths_access_and_scopes(self):
        pending_id = self.save(self.card())
        info = self.client.get(f"/api/permissions/cards/{pending_id}").json()
        self.assertIn("Write the file", info["action"])
        self.assertEqual([p.lower() for p in info["outside"]], [str(self.outside / "baru.txt").lower()])
        self.assertEqual((info["access"], info["scopes"]), ("readwrite", ["once", "session"]))
        self.assertEqual(info["folder"].lower(), str(self.outside).lower())

    def test_confirmation_runs_the_card_once_only(self):
        approval = self.card()
        pending_id = self.save(approval)
        self.assertEqual(self.confirm(pending_id).status_code, 200)
        self.assertNotIn("error", self.run_card(approval, pending_id))
        self.assertTrue((self.outside / "baru.txt").exists())
        self.assertEqual(self.run_card(approval, pending_id).get("error"), "desktop_confirmation_required")

    def test_session_scope_grants_the_folder_and_once_does_not_cover_session(self):
        approval = self.card("read_file", {"path": str(self.target)})
        pending_id = self.save(approval)
        self.assertEqual(self.confirm(pending_id, "once").status_code, 200)
        self.assertEqual(self.run_card(approval, pending_id, remember_for_session=True).get("error"), "desktop_confirmation_required")
        self.assertEqual(self.confirm(pending_id, "session").status_code, 200)
        self.assertEqual(self.run_card(approval, pending_id, remember_for_session=True).get("content"), "isi")
        self.assertEqual(len(permissions.session_grants(self.cid)), 1)

    def test_proof_is_bound_to_card_scope_access_paths_secret_and_time(self):
        pending_id = self.save(self.card())
        url = f"/api/permissions/cards/{pending_id}/confirm"
        info = self.client.get(f"/api/permissions/cards/{pending_id}").json()
        bad = [
            self.proof_for(info, "kartu-lain"),
            self.proof_for(info, pending_id, "session"),
            self.proof_for(info, pending_id, access="read"),
            self.proof_for(info, pending_id, subject="0" * 64),
            self.proof_for(info, pending_id, kind="allowed"),
            self.proof_for(info, pending_id, secret="salah"),
            self.proof_for(info, pending_id, ttl=-1),
            None,
        ]
        for proof in bad:
            res = self.client.post(url, json={"scope": "once", "proof": proof})
            self.assertEqual((res.status_code, res.json()["detail"]["code"]), (403, "desktop_confirmation_required"), proof)
        good = self.proof_for(info, pending_id)
        self.assertEqual(self.client.post(url, json={"scope": "once", "proof": good}).status_code, 200)
        folder_gate._confirmed.clear()
        self.assertEqual(self.client.post(url, json={"scope": "once", "proof": good}).status_code, 403)  # sekali pakai

    def test_confirmation_does_not_survive_a_changed_target(self):
        approval = self.card()
        pending_id = self.save(approval)
        self.assertEqual(self.confirm(pending_id).status_code, 200)
        changed = {**approval, "args": {**approval["args"], "args": {**approval["args"]["args"], "path": str(self.outside / "beda.txt")}}}
        changed["args_sha"] = tools_local._args_sha("outside_access", changed["args"])
        self.assertEqual(self.run_card(changed, pending_id).get("error"), "desktop_confirmation_required")

    def test_move_outside_needs_proof_and_has_no_session_scope(self):
        approval = self.move_card()
        pending_id = self.save(approval)
        self.assertEqual(self.run_card(approval, pending_id).get("error"), "desktop_confirmation_required")
        info = self.client.get(f"/api/permissions/cards/{pending_id}").json()
        self.assertEqual((info["scopes"], len(info["outside"]), info["inside"]), (["once"], 1, 0))
        self.assertIn(" -> ", info["outside"][0])
        self.assertEqual(self.confirm(pending_id, "session").status_code, 400)
        self.assertEqual(self.confirm(pending_id).status_code, 200)
        self.assertNotIn("error", self.run_card(approval, pending_id))
        self.assertFalse(self.target.exists())

    def test_apply_patch_lists_the_one_outside_file_after_five_inside(self):
        changes = []
        for target in [self.work / f"n{index}.txt" for index in range(5)] + [self.outside / "startup.bat"]:
            target.write_text("a", encoding="utf-8")
            changes.append({"path": str(target), "old_text": "a", "new_text": "b"})
        approval = self.card("apply_patch", {"changes": changes})
        pending_id = self.save(approval)
        info = self.client.get(f"/api/permissions/cards/{pending_id}").json()
        self.assertEqual(([Path(p).name for p in info["outside"]], info["inside"]), (["startup.bat"], 5))
        self.assertEqual(self.confirm(pending_id).status_code, 200)
        self.assertNotIn("error", self.run_card(approval, pending_id))
        self.assertEqual((self.outside / "startup.bat").read_text(encoding="utf-8"), "b")

    def six_moves(self, outside_count=1):
        moves = []
        for index in range(5 + outside_count):
            source = self.work / f"m{index}.txt"
            source.write_text("x", encoding="utf-8")
            moves.append({"from": str(source), "to": str((self.work if index < 5 else self.outside) / f"moved{index}.txt")})
        return self.card("move_files", {"moves": moves})

    def test_move_lists_the_sixth_pair_that_leaves_the_folder(self):
        info = self.client.get(f"/api/permissions/cards/{self.save(self.six_moves())}").json()
        self.assertEqual((len(info["outside"]), info["inside"]), (1, 5))
        self.assertIn("moved5.txt", info["outside"][0])

    def test_the_dialog_still_refuses_a_card_with_more_outside_paths_than_it_shows(self):
        approval = self.six_moves(2)
        pending_id = self.save(approval)
        url = f"/api/permissions/cards/{pending_id}"
        with mock.patch.object(folder_gate, "MAX_OUTSIDE_SHOWN", 1):
            for res in (self.client.get(url), self.client.post(f"{url}/confirm", json={"scope": "once", "proof": None})):
                self.assertEqual((res.status_code, res.json()["detail"]["code"]), (400, "too_many_outside_paths"), res.json())
                self.assertIn("Split", res.json()["detail"]["message"])
        self.assertEqual(self.run_card(approval, pending_id).get("error"), "desktop_confirmation_required")

    def outside_call(self, name, count):
        targets = [self.outside / f"o{index}.txt" for index in range(count)]
        for target in targets:
            target.write_text("a", encoding="utf-8")
        if name == "apply_patch":
            return self.call(name, {"changes": [{"path": str(target), "old_text": "a", "new_text": "b"} for target in targets]})
        return self.call(name, {"moves": [{"from": str(target), "to": str(self.outside / f"moved-{target.name}")} for target in targets]})

    def test_more_than_ten_outside_paths_get_no_card_and_ask_to_split(self):
        limit = folder_gate.MAX_OUTSIDE_SHOWN
        for name in ("apply_patch", "move_files"):
            with self.subTest(name):
                self.assertIn("__approval__", self.outside_call(name, limit))
                result = self.outside_call(name, limit + 1)
                self.assertNotIn("__approval__", result)
                self.assertEqual((result["error"], result["message"]), ("too_many_outside_paths", "At most 10 paths outside your allowed folders per action. Split it into smaller actions."))

    def test_inside_allowed_folders_there_is_no_new_limit(self):
        targets = [self.work / f"i{index}.txt" for index in range(folder_gate.MAX_OUTSIDE_SHOWN + 5)]
        for target in targets:
            target.write_text("a", encoding="utf-8")
        self.assertIn("__approval__", self.call("apply_patch", {"changes": [{"path": str(t), "old_text": "a", "new_text": "b"} for t in targets]}))
        self.assertIn("__approval__", self.call("move_files", {"moves": [{"from": str(t), "to": str(self.work / f"m-{t.name}")} for t in targets]}))

    def test_every_outside_path_is_on_the_card(self):
        moves = []
        for index in range(60):
            source = (self.outside if index >= 50 else self.work) / f"f{index}.txt"
            source.write_text("x", encoding="utf-8")
            moves.append({"from": str(source), "to": str(self.work / f"moved{index}.txt")})
        approval = self.card("move_files", {"moves": moves})
        self.assertIn("f59.txt", approval["question"]["questions"][0]["detail"]["text"])

    def test_folder_revoked_after_the_confirmation_stops_the_whole_action(self):
        # N1: jalur "di dalam" hanya dihitung di dialog; bila sekarang di luar, tidak ada yang ditulis.
        extra = self.root / "extra"
        extra.mkdir()
        inner, outer = extra / "in.txt", self.outside / "out.txt"
        for name in ("apply_patch", "move_files"):
            with self.subTest(name):
                audit.add_folder(str(extra), "readwrite")
                self.cid = db.insert("conversations", {"origin_channel": "desktop"})["id"]  # satu kartu tertunda per percakapan
                self.set_context()
                for path in (inner, outer):
                    path.write_text("a", encoding="utf-8")
                if name == "apply_patch":
                    args = {"changes": [{"path": str(path), "old_text": "a", "new_text": "b"} for path in (inner, outer)]}
                else:
                    args = {"moves": [{"from": str(inner), "to": str(extra / "moved.txt")}, {"from": str(outer), "to": str(self.work / "out.txt")}]}
                approval = self.card(name, args)
                pending_id = self.save(approval)
                self.assertEqual(self.confirm(pending_id).status_code, 200)
                self.assertTrue(audit.remove_folder(str(extra)))
                self.assertEqual(self.run_card(approval, pending_id).get("error"), "desktop_confirmation_required")
                self.assertEqual([path.read_text(encoding="utf-8") for path in (inner, outer)], ["a", "a"])

    def test_other_cards_are_unchanged(self):
        approval = self.card("write_file", {"path": str(self.work / "dalam.txt"), "content": "x"})
        self.assertNotIn("desktop_only", approval["question"]["questions"][0])
        pending_id = self.save(approval)
        self.assertEqual(self.client.get(f"/api/permissions/cards/{pending_id}").status_code, 404)
        self.assertIn("conversation_id", self.answer(pending_id))
        self.assertNotIn("error", self.run_card(approval, pending_id))

    def test_outside_cards_are_marked_desktop_only(self):
        self.assertTrue(self.card()["question"]["questions"][0]["desktop_only"])
        self.assertTrue(self.move_card()["question"]["questions"][0]["desktop_only"])


class AnswerTest(Base):
    def test_approving_without_confirmation_is_refused_from_every_channel_and_the_card_stays(self):
        pending_id = self.save(self.card())
        for channel in ("desktop", "web_remote", "telegram", "whatsapp", "email", "webhook"):
            for choice in ("approve", "approve_session", "Allow once"):
                with self.assertRaises(HTTPException) as caught:
                    run_context.run_in_channel(channel, self.answer, pending_id, choice)
                self.assertEqual(caught.exception.detail["code"], "desktop_confirmation_required", channel)
        self.assertEqual(pending_tool_calls.load_pending_tool_call(pending_id)["id"], pending_id)
        self.assertEqual(self.confirm(pending_id).status_code, 200)  # kartu masih menunggu dan bisa dikonfirmasi
        self.assertIn("conversation_id", self.answer(pending_id))

    def test_denying_works_from_any_channel(self):
        for channel in ("desktop", "web_remote", "telegram", "whatsapp"):
            self.cid = db.insert("conversations", {"origin_channel": "desktop"})["id"]  # satu kartu tertunda per percakapan
            self.set_context()
            pending_id = self.save(self.card())
            self.assertIn("conversation_id", run_context.run_in_channel(channel, self.answer, pending_id, "deny"))


class NoBypassTest(Base):
    def assert_still_gated(self, result):
        """Panggilan luar folder tidak jalan sendiri: kartu (yang tetap butuh bukti) atau ditolak."""
        approval = result.get("__approval__")
        if approval is not None:
            self.assertEqual(self.run_card(approval, "p1").get("error"), "desktop_confirmation_required")
        else:
            self.assertIn("error", result, result)
        self.assertFalse((self.outside / "baru.txt").exists())
        self.assertTrue(self.target.exists())

    def attempts(self):
        yield "write_file", {"path": str(self.outside / "baru.txt"), "content": "x", "overwrite": False}
        yield "move_files", {"moves": [{"from": str(self.target), "to": str(self.work / "a.txt")}]}

    def check_all(self):
        for name, args in self.attempts():
            with self.subTest(name):
                self.assert_still_gated(self.call(name, args))

    def test_allow_rule(self):
        approval_policy.add_rule("allow", "file", ".*")
        self.check_all()

    def test_allow_for_this_chat_on_another_card(self):
        inside = self.card("write_file", {"path": str(self.work / "dalam.txt"), "content": "x"})
        tools_local.run_approval(inside, True, remember_for_session=True)
        approval_policy.remember_session("write_file", {"path": str(self.outside / "baru.txt")}, self.cid)
        self.check_all()

    def test_auto_mode(self):
        work_mode.set_mode(self.cid, "auto")
        self.set_context(work_mode="auto")
        self.check_all()

    def test_full_access(self):
        work_mode.set_mode(self.cid, "full_access")
        self.set_context(work_mode="full_access")
        self.check_all()

    def test_schedule_envelope(self):
        # Amplop lama yang menyimpan folder di luar folder izin (folder dicabut sesudah disetujui) tidak membuka apa pun.
        self.assertEqual(job_envelope.still_allowed([str(self.work), str(self.outside)], "readwrite"), (str(self.work),))
        envelope = job_envelope.RunEnvelope(job_id="j", read_folders=(), write_folders=job_envelope.still_allowed([str(self.outside)], "readwrite"),
                                            tools=frozenset(job_envelope.ENVELOPE_TOOLS), patterns=(), max_actions=10)
        self.set_context(channel="scheduler", envelope=envelope)
        self.check_all()

    def test_delegated_subagent_and_bot(self):
        approval_policy.add_rule("allow", "file", ".*")
        self.set_context(subagent=True)
        self.check_all()

    def test_delegated_bot(self):
        # Bot penerima delegasi: Tim meminta folder di luar folder izin; potongan global membuangnya, aturan allow dan mode Bot tidak membukanya.
        approval_policy.add_rule("allow", "file", ".*")
        grants, _ = bot_policy._narrow_folders(global_folders=audit.list_folders(), team_folders=[str(self.work), str(self.outside)], bot_override=None)
        self.assertEqual([grant.path for grant in grants], [audit.normalize(str(self.work))])
        for mode in ("auto", "full_access"):
            for subagent in (False, True):
                with self.subTest(mode=mode, subagent=subagent):
                    policy = test_subagent_bot_policy._policy(allowed_tools=frozenset({"write_file", "move_files"}), folder_grants=grants, work_mode=mode)
                    self.set_context(team_id="t1", bot_id="b1", bot_policy=policy, subagent=subagent)
                    inside = self.call("write_file", {"path": str(self.work / "dalam.txt"), "content": "x", "overwrite": True})
                    self.assertNotIn("error", inside)  # kontrol: Bot memang bekerja di folder izin
                    self.check_all()

if __name__ == "__main__":
    unittest.main()
