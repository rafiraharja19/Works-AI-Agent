"""20.3: audit_ekosistem.py --from-export: laporan dari berkas Export capabilities tanpa database, nama tool MCP persis, dan pengunci profil draf."""

import json
import tempfile
import unittest
from pathlib import Path

from test_audit_ekosistem import SCRIPT, load_script

DRAFT = Path(__file__).resolve().parents[2] / "docs" / "design" / "profil-subagen-draf.json"


def export(**sections):
    base = {
        "skills": {"skills": [{"name": "sp-systematic-debugging", "enabled": True, "tampered": False, "source": "git", "use_count": 2, "description": "Use when debugging a failing test.", "requirements_status": {"unmet": []}}, {"name": "acme-systematic-debugging", "enabled": True, "tampered": False, "source": "git", "description": "Dup."}, {"name": "hermes-pdf", "enabled": False, "tampered": False, "source": "git", "description": "Pdf."}, {"name": "writing-plans", "enabled": True, "tampered": False, "source": "git", "description": "Plans."}]},
        "mcp_servers": {"servers": [{"id": "ref-time", "status": "approved", "trust": "read", "runtime": {"connected": True, "tools": [{"name": "get_current_time", "needs_approval": False}, {"name": "convert.time", "needs_approval": False}]}}, {"id": "ref-git", "status": "approved", "trust": "ask", "runtime": {"connected": False, "tools": []}}]},
        "plugins": {"installed": [{"name": "anthropic-code-review", "version": "1.0.0"}], "proposals": []},
        "catalog": {"items": [{"id": "a"}]},
        "subagent_tools": {"tools": [{"name": "read_file", "selectable": True}, {"name": "web_search", "selectable": True}, {"name": "ref_time__get_current_time", "selectable": True}, {"name": "delegate", "selectable": False}]},
        "subagent_profiles": {"profiles": [{"id": "peneliti", "tools": ["web_search"], "skills": []}]},
    }
    base.update(sections)
    return {"format": "works-capabilities", "version": 1, "exported_at": "2026-10-31T08:00:00.000Z", "sections": base, "errors": {}}


class ReportTests(unittest.TestCase):
    def setUp(self):
        self.audit = load_script()

    def test_names_match_how_the_model_sees_mcp_tools(self):
        names = self.audit.declared_names(export()["sections"]["mcp_servers"]["servers"])
        self.assertEqual([t["declared"] for t in names["ref-time"]], ["ref_time__get_current_time", "ref_time__convert_time"])  # '-' dan '.' jadi '_'
        self.assertEqual(names["ref-git"], [])

    def test_a_long_or_clashing_name_is_cut_and_numbered_like_the_app(self):
        servers = [{"id": "a-b", "runtime": {"tools": [{"name": "x"}]}}, {"id": "a_b", "runtime": {"tools": [{"name": "x"}]}}, {"id": "s", "runtime": {"tools": [{"name": "t" * 80}]}}]
        names = self.audit.declared_names(servers)
        self.assertEqual(names["a-b"][0]["declared"], "a_b__x")
        self.assertEqual(names["a_b"][0]["declared"], "a_b__x_2")
        self.assertEqual(len(names["s"][0]["declared"]), 60)

    def test_report_counts_connection_and_approval_without_a_database(self):
        report = self.audit.report_from_export(export())
        self.assertEqual(report["counts"], {"skills": 4, "mcp_servers": 2, "plugins": 1, "catalog_items": 1, "profiles": 1, "subagent_tools": 4})
        ref_time = next(m for m in report["mcp"] if m["id"] == "ref-time")
        self.assertEqual((ref_time["connected"], ref_time["tools"], ref_time["tools_needing_approval"]), (True, 2, 0))
        self.assertEqual(report["subagent_selectable"], ["read_file", "ref_time__get_current_time", "web_search"])

    def test_a_foreign_file_is_refused(self):
        with self.assertRaises(SystemExit):
            self.audit.report_from_export({"format": "other", "version": 1})
        with self.assertRaises(SystemExit):
            self.audit.report_from_export({"format": "works-capabilities", "version": 2})


class SkillResolveTests(unittest.TestCase):
    def setUp(self):
        self.audit = load_script()

    def test_exact_unprefixed_and_owner_prefixed_names_resolve_and_ambiguity_does_not(self):
        installed = {"sp-systematic-debugging", "writing-plans", "acme-systematic-debugging", "pdf"}
        r = self.audit.resolve_skill
        self.assertEqual(r("sp-systematic-debugging", installed), "sp-systematic-debugging")
        self.assertEqual(r("sp-writing-plans", installed), "writing-plans")  # awalan sumber dibuang
        self.assertEqual(r("hermes-pdf", installed), "pdf")
        self.assertIsNone(r("hermes-systematic-debugging", installed))  # dua kandidat berakhiran sama: tidak ditebak
        self.assertIsNone(r("ao-code-review", installed))


class LockTests(unittest.TestCase):
    def setUp(self):
        self.audit = load_script()

    def test_unavailable_tools_and_skills_are_dropped_and_listed_never_invented(self):
        draft = {"profiles": [{"id": "peneliti", "name": "R", "tools": ["web_search", "ref_time__get_current_time", "ref_context7__query_docs"], "skills": ["hermes-pdf", "sp-writing-plans", "mp-research"], "instruction": "x"}]}
        report = self.audit.report_from_export(export())
        locked = self.audit.lock_profiles(report, draft)
        profile = locked["profiles"][0]
        self.assertEqual(profile["tools"], ["web_search", "ref_time__get_current_time"])
        self.assertEqual(profile["skills"], ["writing-plans"])  # hermes-pdf nonaktif, mp-research tidak terpasang
        note = locked["notes"][0]
        self.assertEqual(note["missing_tools"], ["ref_context7__query_docs"])
        self.assertEqual(sorted(note["missing_skills"]), ["hermes-pdf", "mp-research"])
        self.assertEqual(note["renamed_skills"], ["sp-writing-plans -> writing-plans"])
        self.assertEqual(draft["profiles"][0]["tools"][2], "ref_context7__query_docs")  # draf asli tidak diubah

    def test_the_real_draft_locks_without_errors_against_a_minimal_export(self):
        draft = json.loads(DRAFT.read_text(encoding="utf-8"))
        locked = self.audit.lock_profiles(self.audit.report_from_export(export()), draft)
        self.assertEqual(len(locked["profiles"]), len(draft["profiles"]))
        self.assertTrue(all(set(p["tools"]) <= {"read_file", "web_search", "ref_time__get_current_time"} for p in locked["profiles"]))

    def test_the_markdown_has_a_row_per_profile(self):
        report = self.audit.report_from_export(export())
        locked = self.audit.lock_profiles(report, json.loads(DRAFT.read_text(encoding="utf-8")))
        text = self.audit.render_export_markdown(report, locked)
        for profile in locked["profiles"]:
            self.assertIn(f"| {profile['id']} |", text)


class DraftTests(unittest.TestCase):
    """Berkas profil draf harus sah menurut aturan backend dan hanya memakai tool baca yang ditinjau (prinsip desain 20.3)."""

    @classmethod
    def setUpClass(cls):
        import subagents
        from store import subagents as store

        cls.store, cls.subagents = store, subagents
        cls.draft = json.loads(DRAFT.read_text(encoding="utf-8"))
        curated = json.loads((Path(__file__).resolve().parent / "catalog" / "curated.json").read_text(encoding="utf-8"))["items"]
        cls.read_tools = {}
        for entry in curated:
            if entry.get("kind") == "mcp":
                prefix = entry["id"].replace("-", "_")
                for tool in entry.get("read_tools") or []:
                    cls.read_tools[f"{prefix}__{tool.replace('-', '_')}"] = entry["id"]

    def test_every_profile_passes_the_backend_validation(self):
        selectable = self.subagents.selectable_tool_names() | {name for profile in self.draft["profiles"] for name in profile["tools"] if "__" in name}
        ids = [profile["id"] for profile in self.draft["profiles"]]
        self.assertEqual(len(ids), len(set(ids)))
        for profile in self.draft["profiles"]:
            with self.subTest(profile=profile["id"]):
                fields = {key: value for key, value in profile.items() if key != "id"}
                self.assertIsInstance(profile["enabled"], bool)
                self.store._validated(fields, selectable)
                self.assertTrue(self.store._ID.match(profile["id"]))

    def test_built_in_tools_are_selectable_and_never_include_memory_save(self):
        selectable = self.subagents.selectable_tool_names()
        for profile in self.draft["profiles"]:
            with self.subTest(profile=profile["id"]):
                builtin = [name for name in profile["tools"] if "__" not in name]
                self.assertTrue(set(builtin) <= selectable, set(builtin) - selectable)
                self.assertNotIn("memory_save", builtin)  # tulis tanpa kartu: tidak untuk subagen yang "hanya membaca"

    def test_mcp_tools_in_profiles_are_reviewed_read_tools_of_catalog_servers(self):
        google = {f"google_workspace__{tool}" for tool in next(e for e in json.loads((Path(__file__).resolve().parent / "catalog" / "curated.json").read_text(encoding="utf-8"))["items"] if e["id"] == "google-workspace")["read_tools"]}
        known = set(self.read_tools) | google
        for profile in self.draft["profiles"]:
            for name in profile["tools"]:
                if "__" in name:
                    with self.subTest(profile=profile["id"], tool=name):
                        self.assertIn(name, known)

    def test_the_initial_switch_follows_the_owner_decision_and_google_profiles_start_off(self):
        on = {profile["id"] for profile in self.draft["profiles"] if profile["enabled"]}
        self.assertEqual(on, {"peneliti", "analis-kode", "perencana", "penulis-dokumen", "peringkas", "pemeriksa-fakta", "editor-bahasa", "pemindai-rahasia", "perangkum-rapat", "peneliti-api"})
        for profile in self.draft["profiles"]:
            if any(name.startswith("google_workspace__") for name in profile["tools"]):
                self.assertFalse(profile["enabled"], profile["id"])

    def test_profiles_that_read_outside_content_say_it_is_untrusted_and_none_can_read_local_files_and_the_web(self):
        for profile in self.draft["profiles"]:
            tools = set(profile["tools"])
            reads_outside = bool(tools & {"web_search"}) or any(name.startswith(("google_workspace__", "ref_context7__")) for name in tools)
            with self.subTest(profile=profile["id"]):
                if reads_outside:
                    self.assertIn("untrusted", profile["instruction"].lower())
                local = bool(tools & {"read_file", "list_dir", "search_files"})
                self.assertFalse(local and reads_outside, "baca berkas lokal + keluar (web/MCP jarak jauh) dicampur")


class CliTests(unittest.TestCase):
    def test_cli_writes_only_the_requested_files_and_never_needs_a_database(self):
        import subprocess
        import sys

        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp) / "caps.json"
            source.write_text(json.dumps(export()), encoding="utf-8")
            out, locked = Path(tmp) / "r.md", Path(tmp) / "locked.json"
            done = subprocess.run([sys.executable, "-I", str(SCRIPT), "--from-export", str(source), "--profiles", str(DRAFT), "--locked-out", str(locked), "--out", str(out)], capture_output=True, text=True, env={"APPDATA": tmp, "WORKS_DATA_DIR": str(Path(tmp) / "nodata"), "SYSTEMROOT": __import__("os").environ.get("SYSTEMROOT", "")})
            self.assertEqual(done.returncode, 0, done.stderr)
            self.assertTrue(out.is_file() and locked.is_file())
            self.assertEqual(sorted(p.name for p in Path(tmp).iterdir()), ["caps.json", "locked.json", "r.md"])  # tidak ada works.db yang dibuat


if __name__ == "__main__":
    unittest.main()
