"""20.3: audit_ekosistem.py --from-export: laporan dari berkas Export capabilities (bentuk ekspor NYATA 2026-10-30) tanpa database, nama tool MCP persis, dan pengunci profil."""

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from test_audit_ekosistem import SCRIPT, load_script

DESIGN = Path(__file__).resolve().parents[2] / "docs" / "design"
DRAFT = DESIGN / "profil-subagen-draf.json"
FINAL = DESIGN / "profil-subagen-final.json"
CURATED = Path(__file__).resolve().parent / "catalog" / "curated.json"


def tool(name, source="mcp", selectable=True, approval=True, tier="exec"):
    return {"name": name, "source": source, "selectable": selectable, "approval": approval, "tier": tier, "available_to_parent": True, "description": ""}


def export(**sections):
    """Bentuk nyata: ``runtime.tools`` hanya jumlah (int), ``runtime`` bisa None (server belum pernah disambungkan), nama tool MCP ada di ``subagent_tools``."""
    base = {
        "skills": {"skills": [{"name": "systematic-debugging", "enabled": True, "tampered": False, "source": "git", "use_count": 2, "description": "Use when debugging a failing test.", "requirements_status": {"unmet": []}}, {"name": "acme-systematic-debugging", "enabled": True, "tampered": False, "source": "git", "description": "Dup."}, {"name": "pdf", "enabled": False, "tampered": False, "source": "git", "description": "Pdf."}, {"name": "writing-plans", "enabled": True, "tampered": False, "source": "git", "description": "Plans.", "requirements_status": {"unmet": [{"kind": "bin", "name": "gws"}]}}]},
        "mcp_servers": {"servers": [
            {"id": "google-workspace", "status": "approved", "trust": "ask", "runtime": {"id": "google-workspace", "connected": True, "tools": 2, "error": None, "needs_sign_in": False}},
            {"id": "deepwiki", "status": "approved", "trust": "read", "runtime": {"connected": True, "tools": 1}},
            {"id": "notion", "status": "approved", "trust": "ask", "runtime": {"connected": False, "tools": 0, "error": "needs_sign_in", "needs_sign_in": True}},
            {"id": "ref-time", "status": "approved", "trust": "ask", "runtime": None},
        ]},
        "plugins": {"installed": [{"name": "code-review", "version": "1.0.1"}], "proposals": []},
        "catalog": {"items": [{"id": "a"}]},
        "subagent_tools": {"tools": [
            tool("read_file", "builtin", approval=False, tier="read"), tool("web_search", "builtin", approval=False, tier="read"), tool("write_file", "builtin", approval=True, tier="write"),
            tool("delegate", "locked", selectable=False, approval=None, tier=None),
            tool("google_workspace__search_gmail_messages"), tool("google_workspace__send_gmail_message"),
            tool("deepwiki__ask_wiki_question", approval=False, tier="read"),
            tool("tool_search"), tool("tool_describe"), tool("dispatch_action"),  # tool perantara katalog malas: tidak dihitung milik server mana pun
        ]},
        "subagent_profiles": {"profiles": [{"id": "peneliti", "tools": ["web_search"], "skills": []}]},
        "subagent_settings": {"default_profile": "peneliti"},
    }
    base.update(sections)
    return {"format": "works-capabilities", "version": 1, "exported_at": "2026-10-31T08:00:00.000Z", "sections": base, "errors": {}}


class ReportTests(unittest.TestCase):
    def setUp(self):
        self.audit = load_script()

    def test_tools_are_grouped_by_server_from_the_names_the_model_sees(self):
        data = export()["sections"]
        names = self.audit.mcp_tools_by_server(data["subagent_tools"]["tools"], data["mcp_servers"]["servers"])
        self.assertEqual([t["declared"] for t in names["google-workspace"]], ["google_workspace__search_gmail_messages", "google_workspace__send_gmail_message"])
        self.assertEqual([t["declared"] for t in names["deepwiki"]], ["deepwiki__ask_wiki_question"])
        self.assertEqual(names["notion"], [])
        self.assertEqual(sum(len(v) for v in names.values()), 3)  # tool_search/tool_describe/dispatch_action tidak ikut

    def test_the_longest_server_prefix_wins(self):
        servers = [{"id": "ref"}, {"id": "ref-time"}]
        names = self.audit.mcp_tools_by_server([tool("ref_time__get_current_time"), tool("ref__x")], servers)
        self.assertEqual([t["declared"] for t in names["ref-time"]], ["ref_time__get_current_time"])
        self.assertEqual([t["declared"] for t in names["ref"]], ["ref__x"])

    def test_report_tells_connected_never_connected_and_needs_sign_in_apart(self):
        report = self.audit.report_from_export(export())
        by_id = {m["id"]: m for m in report["mcp"]}
        self.assertEqual((by_id["google-workspace"]["connected"], by_id["google-workspace"]["tools"], by_id["google-workspace"]["tools_needing_approval"]), (True, 2, 2))
        self.assertEqual((by_id["deepwiki"]["tools"], by_id["deepwiki"]["tools_needing_approval"]), (1, 0))
        self.assertTrue(by_id["notion"]["needs_sign_in"] and not by_id["notion"]["never_connected"])
        self.assertTrue(by_id["ref-time"]["never_connected"] and not by_id["ref-time"]["connected"])
        self.assertEqual(report["counts"]["mcp_servers"], 4)
        self.assertEqual(report["subagent_default_profile"], "peneliti")
        self.assertNotIn("delegate", report["subagent_selectable"])

    def test_the_markdown_describes_each_server_state(self):
        text = self.audit.render_export_markdown(self.audit.report_from_export(export()))
        self.assertIn("belum pernah disambungkan", text)
        self.assertIn("perlu sign-in", text)

    def test_a_foreign_file_is_refused(self):
        with self.assertRaises(SystemExit):
            self.audit.report_from_export({"format": "other", "version": 1})
        with self.assertRaises(SystemExit):
            self.audit.report_from_export({"format": "works-capabilities", "version": 2})


class SkillResolveTests(unittest.TestCase):
    def setUp(self):
        self.audit = load_script()

    def test_exact_unprefixed_and_owner_prefixed_names_resolve_and_ambiguity_does_not(self):
        installed = {"systematic-debugging", "writing-plans", "acme-systematic-debugging", "pdf"}
        r = self.audit.resolve_skill
        self.assertEqual(r("systematic-debugging", installed), "systematic-debugging")
        self.assertEqual(r("sp-writing-plans", installed), "writing-plans")  # awalan sumber dibuang
        self.assertEqual(r("hermes-pdf", installed), "pdf")
        self.assertIsNone(r("ao-code-review", installed))
        self.assertIsNone(r("mp-systematic-debugging-x", installed))
        self.assertEqual(r("hermes-systematic-debugging", installed), "systematic-debugging")  # nama tanpa awalan ada: dipakai, bukan alias


class LockTests(unittest.TestCase):
    def setUp(self):
        self.audit = load_script()

    def test_unavailable_tools_and_skills_are_dropped_and_listed_never_invented(self):
        draft = {"profiles": [{"id": "peneliti", "name": "R", "tools": ["web_search", "deepwiki__ask_wiki_question", "ref_time__get_current_time", "google_workspace__send_gmail_message"], "skills": ["hermes-pdf", "sp-writing-plans", "mp-research"], "instruction": "x"}]}
        locked = self.audit.lock_profiles(self.audit.report_from_export(export()), draft)
        profile, note = locked["profiles"][0], locked["notes"][0]
        self.assertEqual(profile["tools"], ["web_search", "deepwiki__ask_wiki_question", "google_workspace__send_gmail_message"])
        self.assertEqual(profile["skills"], ["writing-plans"])  # pdf nonaktif; research tidak terpasang
        self.assertEqual(note["missing_tools"], ["ref_time__get_current_time"])
        self.assertEqual(sorted(note["missing_skills"]), ["hermes-pdf", "mp-research"])
        self.assertEqual(note["renamed_skills"], ["sp-writing-plans -> writing-plans"])
        self.assertEqual(note["proposal_only_tools"], ["google_workspace__send_gmail_message"])  # butuh kartu: server belum trust=read atau tool tidak ditinjau
        self.assertEqual(draft["profiles"][0]["tools"][2], "ref_time__get_current_time")  # draf asli tidak diubah


class DraftAndFinalTests(unittest.TestCase):
    """Draf dan berkas final harus sah menurut aturan backend dan hanya memakai tool baca yang ditinjau (prinsip desain 20.3)."""

    @classmethod
    def setUpClass(cls):
        import subagents
        from store import subagents as store

        cls.store, cls.subagents = store, subagents
        cls.files = {"draf": json.loads(DRAFT.read_text(encoding="utf-8")), "final": json.loads(FINAL.read_text(encoding="utf-8"))}
        items = json.loads(CURATED.read_text(encoding="utf-8"))["items"]
        folder = Path(r"C:\Users\user\Works\catalog")
        cls.reviewed = set()
        for entry in items + [e for p in (DESIGN.parent / "manifes-gelombang").glob("*.json") for e in json.loads(p.read_text(encoding="utf-8-sig"))["items"]]:
            if entry.get("kind") == "mcp":
                prefix = "".join(c if c.isalnum() or c == "_" else "_" for c in entry["id"])
                for name in entry.get("read_tools") or []:
                    cls.reviewed.add(f"{prefix}__{''.join(c if c.isalnum() or c == '_' else '_' for c in name)}")
        _ = folder

    def each(self):
        for label, doc in self.files.items():
            for profile in doc["profiles"]:
                yield label, profile

    def test_every_profile_passes_the_backend_validation(self):
        for label, profile in self.each():
            selectable = self.subagents.selectable_tool_names() | {name for name in profile["tools"] if "__" in name}
            with self.subTest(file=label, profile=profile["id"]):
                self.store._validated({k: v for k, v in profile.items() if k != "id"}, selectable)
                self.assertTrue(self.store._ID.match(profile["id"]))
                self.assertIsInstance(profile["enabled"], bool)
        for label, doc in self.files.items():
            ids = [p["id"] for p in doc["profiles"]]
            self.assertEqual(len(ids), len(set(ids)), label)

    def test_built_in_tools_are_selectable_and_never_include_memory_save(self):
        selectable = self.subagents.selectable_tool_names()
        for label, profile in self.each():
            builtin = [name for name in profile["tools"] if "__" not in name]
            with self.subTest(file=label, profile=profile["id"]):
                self.assertTrue(set(builtin) <= selectable, set(builtin) - selectable)
                self.assertNotIn("memory_save", builtin)

    def test_mcp_tools_are_reviewed_read_tools_of_catalog_servers(self):
        for label, profile in self.each():
            for name in profile["tools"]:
                if "__" in name:
                    with self.subTest(file=label, profile=profile["id"], tool=name):
                        self.assertIn(name, self.reviewed)

    def test_the_initial_switch_follows_the_owner_decision_and_google_profiles_start_off(self):
        for label, doc in self.files.items():
            on = {p["id"] for p in doc["profiles"] if p["enabled"]}
            self.assertEqual(on, {"peneliti", "analis-kode", "perencana", "penulis-dokumen", "peringkas", "pemeriksa-fakta", "editor-bahasa", "pemindai-rahasia", "perangkum-rapat", "peneliti-api"}, label)
        for label, profile in self.each():
            if any(name.startswith("google_workspace__") for name in profile["tools"]):
                self.assertFalse(profile["enabled"], f"{label}:{profile['id']}")

    def test_outside_content_is_marked_untrusted_and_local_files_never_mix_with_the_web(self):
        for label, profile in self.each():
            tools = set(profile["tools"])
            outside = "web_search" in tools or any(name.startswith(("google_workspace__", "ref_context7__", "deepwiki__", "microsoft_learn__", "aws_knowledge__")) for name in tools)
            with self.subTest(file=label, profile=profile["id"]):
                if outside:
                    self.assertIn("untrusted", profile["instruction"].lower())
                self.assertFalse(bool(tools & {"read_file", "list_dir", "search_files"}) and outside, "baca berkas lokal + keluar (web/MCP jarak jauh) dicampur")

    def test_the_final_file_is_the_draft_minus_what_is_not_installed(self):
        draft, final = ({p["id"]: p for p in self.files[k]["profiles"]} for k in ("draf", "final"))
        self.assertEqual(set(draft), set(final))
        for pid, profile in final.items():
            self.assertTrue(set(profile["tools"]) <= set(draft[pid]["tools"]), pid)
            self.assertEqual(profile["enabled"], draft[pid]["enabled"])
        self.assertFalse([t for p in final.values() for t in p["tools"] if t.startswith(("ref_time__", "ref_context7__", "ref_memory__"))], "server ref-* belum tersambung pada ekspor")


class CliTests(unittest.TestCase):
    def test_cli_writes_only_the_requested_files_and_never_needs_a_database(self):
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp) / "caps.json"
            source.write_text(json.dumps(export()), encoding="utf-8")
            out, locked = Path(tmp) / "r.md", Path(tmp) / "locked.json"
            done = subprocess.run([sys.executable, "-I", str(SCRIPT), "--from-export", str(source), "--profiles", str(DRAFT), "--locked-out", str(locked), "--out", str(out)], capture_output=True, text=True, env={"APPDATA": tmp, "WORKS_DATA_DIR": str(Path(tmp) / "nodata"), "SYSTEMROOT": __import__("os").environ.get("SYSTEMROOT", "")})
            self.assertEqual(done.returncode, 0, done.stderr)
            self.assertEqual(sorted(p.name for p in Path(tmp).iterdir()), ["caps.json", "locked.json", "r.md"])


if __name__ == "__main__":
    unittest.main()
