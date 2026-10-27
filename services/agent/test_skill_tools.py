"""Fase 7: tool skill (use/propose/report), kemampuan dinamis, API skill, dan loop agent yang memakai skill."""

import asyncio
import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from fastapi import HTTPException
from google.genai import types

import capabilities
import gemini_client
import skills_store as ss
import tools_skills as ts
from routers import skills as router
from routers import supervisor as sup_router
from store import skill_requests, app_settings
from store import audit, db
from test_skills import VALID, write_skill


class SkillToolCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        app_settings.set_outside_access(False)  # kasus lama menguji mode tertutup (Fase 16b menambah akses luar folder lewat kartu)
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.src = self.root / "sumber"
        self.src.mkdir()
        patcher = mock.patch.dict(os.environ, {"WORKS_SKILLS_DIR": str(self.root / "skills")})
        patcher.start()
        self.addCleanup(patcher.stop)
        ts._proposals.clear()

    def install(self, **kwargs):
        folder = write_skill(self.src, **kwargs)
        result = ss.stage(folder, source="folder")
        if result.get("proposal"):
            ss.approve(folder.name)
        return folder


class UseSkillTests(SkillToolCase):
    def test_use_skill_returns_instructions_and_files(self):
        self.install(files={"references/REF.md": "isi rujukan"})
        result, _ = ts.dispatch_skill_tool_call("use_skill", {"name": "pdf-tools"})
        self.assertIn("Lakukan hal pertama", result["instructions"])
        self.assertEqual(result["files"], ["references/REF.md"])
        self.assertTrue(result["approved_by_user"])
        ref, _ = ts.dispatch_skill_tool_call("use_skill", {"name": "pdf-tools", "file": "references/REF.md"})
        self.assertEqual(ref["content"], "isi rujukan")
        self.assertEqual(audit.recent(1)[0]["tool"], "use_skill")

    def test_unknown_disabled_or_tampered_skill_is_soft_error(self):
        self.assertEqual(ts.dispatch_skill_tool_call("use_skill", {"name": "tidak-ada"})[0]["error"], "skill_unavailable")
        self.install()
        (ss.skills_dir() / "pdf-tools" / "SKILL.md").write_text(VALID.format(name="pdf-tools", description="ok", extra="") + "disusupi", encoding="utf-8")
        self.assertEqual(ts.dispatch_skill_tool_call("use_skill", {"name": "pdf-tools"})[0]["error"], "skill_unavailable")

    def test_report_outcome(self):
        self.install()
        self.assertEqual(ts.dispatch_skill_tool_call("report_skill_outcome", {"name": "pdf-tools", "success": True})[0], {"ok": True})
        self.assertEqual(ss.get("pdf-tools")["success_count"], 1)
        self.assertEqual(ts.dispatch_skill_tool_call("report_skill_outcome", {"name": "x", "success": True})[0]["error"], "not_found")

    def test_agent_has_no_tool_to_approve_install_or_enable(self):
        self.assertEqual(ts.SKILL_TOOL_NAMES, {"use_skill", "propose_skill", "create_skill", "update_skill", "delete_skill", "skill_requests", "report_skill_outcome", "run_skill_script", "find_skill", "create_tool", "update_tool", "delete_tool", "list_tools", "run_tool"})  # run_skill_script (15.9-d) menjalankan skrip skill yang SUDAH disetujui di sandbox; bukan alat persetujuan
        self.assertEqual(ts.dispatch_skill_tool_call("approve_skill", {"name": "x"})[0]["error"], "unknown_tool")


class ProposeSkillTests(SkillToolCase):
    """Sejak 9.5 agent hanya menulis PERMINTAAN; supervisor yang memeriksa dan mengajukan ke pengguna (lihat test_skill_authoring)."""

    ARGS = {"name": "rekap-rapat", "description": "Membuat rekap rapat. Gunakan saat pengguna menempelkan catatan rapat.", "instructions": "# Langkah\n1. Ringkas keputusan.\n2. Daftar tindak lanjut."}

    def test_request_is_recorded_not_staged_or_activated(self):
        result, _ = ts.dispatch_skill_tool_call("propose_skill", {**self.ARGS, "references": {"contoh.md": "contoh keluaran"}})
        self.assertEqual((result["ok"], result["status"], result["kind"]), (True, "diterima_supervisor", "create"))
        self.assertIsNone(ss.get("rekap-rapat"))
        self.assertEqual(ss.list_proposals(), [])  # belum ada usulan untuk pengguna: supervisor dulu
        request = skill_requests.get(result["request_id"])
        self.assertEqual((request["name"], request["kind"], request["status"]), ("rekap-rapat", "create", "baru"))
        folder = Path(request["folder"])
        self.assertIn("proposed-by: agent", (folder / "SKILL.md").read_text(encoding="utf-8"))
        self.assertEqual((folder / "references" / "contoh.md").read_text(), "contoh keluaran")
        self.assertEqual([(r["tool"], r["decision"]) for r in audit.recent(2)][0], ("create_skill", "asked"))

    def test_malformed_requests_are_rejected_with_reasons(self):
        for bad, code in (
            ({**self.ARGS, "name": "Rekap Rapat"}, "invalid_arguments"),
            ({**self.ARGS, "description": ""}, "invalid_arguments"),
            ({**self.ARGS, "instructions": "  "}, "invalid_arguments"),
            ({**self.ARGS, "instructions": "x" * (ts.MAX_INSTRUCTION_CHARS + 1)}, "too_large"),
            ({**self.ARGS, "references": {"../x.md": "a"}}, "invalid_arguments"),
            ({**self.ARGS, "references": {f"f{i}.md": "a" for i in range(6)}}, "invalid_arguments"),
        ):
            with self.subTest(args=str(bad)[:60]):
                self.assertEqual(ts.dispatch_skill_tool_call("propose_skill", bad)[0]["error"], code)
        self.assertEqual(skill_requests.recent(), [])

    def test_requests_are_capped_per_task(self):
        for index in range(ts.MAX_PROPOSALS_PER_TASK):
            self.assertTrue(ts.dispatch_skill_tool_call("propose_skill", {**self.ARGS, "name": f"skill-{index}", "description": f"Skill nomor {index} tentang topik unik {index * 7919}."})[0]["ok"])
        blocked = ts.dispatch_skill_tool_call("propose_skill", {**self.ARGS, "name": "skill-9", "description": "Skill lain tentang hal berbeda."})[0]
        self.assertEqual(blocked["error"], "limit_reached")
        self.assertEqual(len(skill_requests.recent()), ts.MAX_PROPOSALS_PER_TASK)

    def test_proposing_an_existing_name_becomes_an_update_request(self):
        self.install(name="rekap-rapat", description="Lama.", body=VALID.format(name="rekap-rapat", description="Lama.", extra="") + "\nbaris lama\n")
        result, _ = ts.dispatch_skill_tool_call("propose_skill", self.ARGS)
        self.assertEqual(result["kind"], "update")
        self.assertEqual(ss.get("rekap-rapat")["description"], "Lama.")  # skill aktif tidak berubah


class CapabilitiesTests(SkillToolCase):
    def test_none_when_disabled_and_full_when_enabled(self):
        self.assertIs(capabilities.gather("halo", enabled=False), capabilities.NONE)
        self.install()
        caps = capabilities.gather("tolong olah pdf ini")
        self.assertIn("- pdf-tools:", caps.skills_block)
        self.assertIn("use_skill", caps.skills_block)
        names = {d.name for tool in caps.tools() for d in tool.function_declarations}
        self.assertTrue({"use_skill", "propose_skill", "memory_search", "memory_save"} <= names)
        self.assertNotIn("run_shell", names)  # belum ada folder yang diizinkan
        with mock.patch.dict(os.environ, {"AGENT_SKILLS": "off"}):
            off = capabilities.gather("x")
        self.assertEqual((off.skills_block, off.skill_tools), ("", False))

    def test_local_tools_follow_granted_folders(self):
        folder = self.root / "kerja"
        folder.mkdir()
        audit.add_folder(str(folder), "readwrite")
        names = {d.name for tool in capabilities.gather("x").tools() for d in tool.function_declarations}
        self.assertTrue({"run_shell", "write_file"} <= names)


class RouterTests(SkillToolCase):
    def run_async(self, coro):
        return asyncio.run(coro)

    def test_install_approve_list_toggle_feedback_rollback_delete(self):
        folder = write_skill(self.src, files={"references/REF.md": "v1\n"})
        queued = self.run_async(router.install_skill(router.InstallRequest(source="folder", location=str(folder))))
        self.assertEqual(queued["proposal"]["kind"], "new")
        self.assertEqual(self.run_async(router.list_skills()), {"skills": []})
        self.assertEqual(len(self.run_async(router.list_skill_proposals())["proposals"]), 1)
        approved = self.run_async(sup_router.approve_skill("pdf-tools"))
        self.assertEqual(approved["revision"], 1)
        with self.assertRaises(HTTPException) as again:
            self.run_async(sup_router.approve_skill("pdf-tools"))
        self.assertEqual(again.exception.status_code, 409)
        detail = self.run_async(router.get_skill("pdf-tools"))
        self.assertIn("Lakukan hal pertama", detail["content"]["instructions"])
        self.assertEqual(ss.get("pdf-tools")["use_count"], 0)  # menampilkan di UI bukan pemakaian agent
        self.assertEqual(self.run_async(router.set_skill_enabled("pdf-tools", router.EnabledRequest(enabled=False))), {"name": "pdf-tools", "enabled": False})
        self.assertEqual(self.run_async(router.get_skill("pdf-tools"))["content"], None)
        self.run_async(router.set_skill_enabled("pdf-tools", router.EnabledRequest(enabled=True)))
        self.run_async(router.skill_feedback("pdf-tools", router.FeedbackRequest(success=True)))
        (folder / "references" / "REF.md").write_text("v2\n")
        self.run_async(router.install_skill(router.InstallRequest(source="folder", location=str(folder))))
        self.run_async(sup_router.approve_skill("pdf-tools"))
        self.assertEqual(self.run_async(router.rollback_skill("pdf-tools"))["revision"], 3)
        self.assertEqual(self.run_async(router.delete_skill("pdf-tools")), {"removed": True})
        for call in (router.delete_skill("pdf-tools"), router.get_skill("pdf-tools"), sup_router.reject_skill("pdf-tools")):
            with self.assertRaises(HTTPException) as missing:
                self.run_async(call)
            self.assertEqual(missing.exception.status_code, 404)

    def test_invalid_source_is_422_or_400(self):
        bad = write_skill(self.src, name="bocor", files={"a.txt": "AIzaSyA1234567890abcdefghijklmnopqrstuv"})
        with self.assertRaises(HTTPException) as invalid:
            self.run_async(router.install_skill(router.InstallRequest(source="folder", location=str(bad))))
        self.assertEqual(invalid.exception.status_code, 422)
        with self.assertRaises(HTTPException) as missing:
            self.run_async(router.install_skill(router.InstallRequest(source="folder", location=str(self.root / "tidak-ada"))))
        self.assertEqual(missing.exception.status_code, 400)
        with self.assertRaises(HTTPException) as git:
            self.run_async(router.install_skill(router.InstallRequest(source="git", location="http://insecure/x")))
        self.assertEqual(git.exception.status_code, 400)

    def test_reject_proposal(self):
        folder = write_skill(self.src)
        self.run_async(router.install_skill(router.InstallRequest(source="folder", location=str(folder))))
        self.assertEqual(self.run_async(sup_router.reject_skill("pdf-tools")), {"rejected": True})
        self.assertEqual(ss.list_proposals(), [])


# --- loop agent --------------------------------------------------------------------------------------------------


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


class AgentLoopSkillTests(SkillToolCase):
    def test_model_loads_a_skill_mid_turn_and_continues_with_its_instructions(self):
        self.install(files={"references/REF.md": "x"})
        fake = FakeModels([
            [chunk(types.Part(function_call=types.FunctionCall(name="use_skill", args={"name": "pdf-tools"}))), chunk(types.Part(text=""), finish=True)],
            [chunk(types.Part(text="Selesai mengikuti skill."), finish=True)],
        ])
        with mock.patch.object(gemini_client, "client", SimpleNamespace(models=fake)):
            items = list(gemini_client.generate_agentic_stream(
                contents=[{"role": "user", "text": "olah pdf"}], model="gemini-3.1-flash-lite",
                tool_dispatcher=lambda name, args: ts.dispatch_skill_tool_call(name, args), tools=[ts.SKILL_TOOL],
            ))
        self.assertIn("Selesai mengikuti skill.", [i for i in items if isinstance(i, str)])
        response = fake.received[1][-1].parts[0].function_response.response
        self.assertIn("Lakukan hal pertama", response["instructions"])
        self.assertEqual(ss.get("pdf-tools")["use_count"], 1)


if __name__ == "__main__":
    unittest.main()
