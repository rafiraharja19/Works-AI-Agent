"""31e.3: satu tabel tool (``tool_registry``). Menjaga kontrak konteks agen aturan 7.

1. Setiap tool yang bisa dipanggil punya baris; tanpa baris = tes gagal dan ditolak saat berjalan.
2. Kumpulan nama deklarasi per modul sama dengan kolom ``handler``.
3. Tidak ada modul lain yang menulis sendiri daftar nama tool untuk keputusan izin (pemindaian AST; pengecualian per nama di ``EXCEPTIONS`` beralasan).
"""

from __future__ import annotations

import ast
import pathlib
import unittest
from collections import Counter

import tool_registry

ROOT = pathlib.Path(__file__).resolve().parent

# handler -> (modul, atribut) kumpulan nama deklarasinya.
HANDLER_SETS = {
    "calculator": ("tools_calculator", "CALCULATOR_TOOL_NAMES"),
    "open_file": ("chat_file_memory", "OPEN_FILE_TOOL_NAMES"),
    "skills": ("tools_skills", "SKILL_TOOL_NAMES"),
    "memory": ("tools_memory", "MEMORY_TOOL_NAMES"),
    "todo": ("tools_todo", "TODO_TOOL_NAMES"),
    "schedule": ("tools_schedule", "SCHEDULE_TOOL_NAMES"),
    "send": ("tools_send", "SEND_TOOL_NAMES"),
    "coding_agent": ("tools_coding_agent", "CODING_AGENT_TOOL_NAMES"),
    "vault": ("tools_vault", "VAULT_TOOL_NAMES"),
    "execute_code": ("tools_execute_code", "EXECUTE_CODE_TOOL_NAMES"),
    "plugins": ("tools_plugins", "PLUGINS_TOOL_NAMES"),
    "subagent_profile": ("tools_subagent_profiles", "PROPOSE_SUBAGENT_PROFILE_TOOL_NAMES"),
    "bot_item": ("tools_bot_items", "TOOL_NAMES"),
    "bot_config": ("bot_kickoff", "TOOL_NAMES"),
    "capabilities": ("tools_capabilities", "CAPABILITIES_TOOL_NAMES"),
    "browser": ("tools_browser", "BROWSER_TOOL_NAMES"),
    "plan": ("tools_plan", "PLAN_TOOL_NAMES"),
    "side": ("tools_side_chat", "SIDE_TOOL_NAMES"),
    "secret": ("tools_secret", "SECRET_TOOL_NAMES"),
    "connect": ("tools_connect", "CONNECT_TOOL_NAMES"),
}

# (berkas, nama daftar/fungsi): (jumlah literal, alasan). Per nama, supaya daftar lain di berkas yang sama tetap terpindai.
# Baris bertanda [izin] ikut menentukan izin tetapi tidak punya kolom tabel yang semakna (aturan 7: belum penuh).
EXCEPTIONS = {
    ("approval_policy.py", "RULE_TOOLS"): (1, "[izin] keluarga aturan ('file' bukan tool), bukan daftar tool"),
    ("routers/approvals.py", "RuleBody.tool"): (1, "[izin] tipe Literal API untuk keluarga aturan yang sama"),
    ("learning.py", "detect_trigger"): (1, "pemicu belajar skill"),
    ("learning.py", "OWNER_SAFE_TOOLS"): (1, "tool yang hasilnya bukan isi luar (asal ingatan 31e.9b); bukan izin menjalankan tool"),
    ("tools_skills.py", "dispatch_skill_tool_call"): (1, "cabang aksi create/update"),
    ("bot_policy.py", "check_tool_dispatch"): (1, "[izin] cabang untuk dua dari tiga tool meta MCP (dispatch_action diperiksa terpisah)"),
    ("cli_engine/live_cards.py", "_shown_whole"): (1, "[izin] argumen mana yang harus tampil utuh di kartu jarak jauh, per tool"),
    ("tools_local.py", "_secret_refusal"): (1, "cabang logika edit/apply_patch"),
    ("tools_local.py", "_execute_approved"): (1, "cabang penangan edit/apply_patch"),
    ("subagents.py", "READ_LOCAL_TOOLS"): (1, "teks peringatan checklist, tidak memblokir"),
    ("store/subagents.py", "BUILTIN_PROFILES"): (2, "isi profil bawaan yang bisa diubah pengguna; dibatasi effective_tools"),
    ("store/subagents.py", "_LEGACY_RESEARCHER"): (1, "isi profil lama untuk migrasi"),
    ("store/tool_checkpoints.py", "RETRYABLE"): (1, "[izin] sama dengan handler 'local'; diperiksa test_local_and_retry_and_render_sets"),
    ("chat_pipeline/resume_response.py", "_local_approval_result"): (1, "memilih kartu tertunda yang digambar ulang"),
    ("chat_pipeline/helpers.py", "_HANDLERS"): (1, "peta kunci handler ke fungsi"),
    ("bot_look_around.py", "_HANDLERS"): (1, "peta nama ke fungsi; yang ditawarkan READ_TOOLS dari tabel"),
    ("bot_look_around.py", "_DECLARATIONS"): (1, "deklarasi tool"),
    ("artifact_tools.py", "RENDER_TOOL_TYPES"): (1, "peta deklarasi render_*"),
    ("mcp_manager.py", "META_TOOL_NAMES"): (1, "deklarasi tool meta MCP; diperiksa matriks"),
    ("tools_memory.py", "MEMORY_TOOL_NAMES"): (1, "kumpulan deklarasi; dicocokkan dengan tabel"),
    ("tools_skills.py", "SKILL_TOOL_NAMES"): (1, "kumpulan deklarasi; dicocokkan dengan tabel"),
    ("tools_vault.py", "VAULT_TOOL_NAMES"): (1, "kumpulan deklarasi; dicocokkan dengan tabel"),
    ("tools_reminders.py", "TOOL_EXECUTORS"): (1, "peta penangan"),
    ("quality_gate.py", "ACTION_TOOLS"): (1, "pemeriksaan mutu jawaban"),
    ("tool_compress.py", "COMPRESSIBLE_TOOLS"): (1, "pemadatan keluaran"),
    ("tool_activity.py", "KINDS"): (1, "jenis aktivitas UI"),
    ("tool_activity.py", "_KIND_BY_NAME"): (1, "label UI"),
    ("tool_activity.py", "_SUMMARY_VERB"): (1, "kata ringkasan UI"),
    ("cli_engine/events.py", "TOOL_KINDS"): (1, "jenis event mesin CLI"),
    ("cli_engine/permissions.py", "_map.verb"): (1, "kata kerja kartu"),
    ("plugin_extras.py", "TOOL_MAP"): (3, "peta nama tool asing"),
    ("skill_format.py", "TOOL_ALIASES"): (1, "alias nama di skill impor"),
    ("skill_format.py", "WORKS_TOOLS"): (1, "nama yang diterima di skill impor; tidak memberi izin"),
    ("bot_templates/catalog.py", "READ"): (1, "isi templat Bot"),
    ("bot_templates/catalog.py", "WRITE"): (1, "isi templat Bot"),
    ("bot_templates/catalog.py", "WEB"): (1, "isi templat Bot"),
    ("bot_templates/catalog.py", "MEMORY"): (1, "isi templat Bot"),
    ("bot_templates/catalog.py", "REMINDERS"): (1, "isi templat Bot"),
}


def _tool_names() -> set[str]:
    return set(tool_registry.all_names()) | set(tool_registry.TOOLS)


def _literal_lists(node: ast.AST, names: set[str], scope: str = ""):
    """Nama daftar/fungsi terdekat untuk tiap set/tuple/list/dict literal berisi dua nama tool atau lebih."""
    target = None
    if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
        target = node.name
    elif isinstance(node, (ast.Assign, ast.AnnAssign)):
        first = node.targets[0] if isinstance(node, ast.Assign) else node.target
        target = first.id if isinstance(first, ast.Name) else None
    scope = f"{scope}.{target}".lstrip(".") if target else scope
    items = node.elts if isinstance(node, (ast.Set, ast.Tuple, ast.List)) else node.keys if isinstance(node, ast.Dict) else None
    if items and len([i for i in items if isinstance(i, ast.Constant) and i.value in names]) >= 2:
        yield scope
    for child in ast.iter_child_nodes(node):
        yield from _literal_lists(child, names, scope)


class ToolTableTest(unittest.TestCase):
    def test_every_handler_set_matches_its_rows(self) -> None:
        import importlib

        for handler, (module, attribute) in HANDLER_SETS.items():
            declared = set(getattr(importlib.import_module(module), attribute))
            rows = {name for name, tool in tool_registry.TOOLS.items() if tool.handler == handler}
            self.assertEqual(rows, declared, handler)

    def test_local_and_retry_and_render_sets(self) -> None:
        import artifact_tools
        import tools_local
        from store import tool_checkpoints

        local = {name for name, tool in tool_registry.TOOLS.items() if tool.handler == "local"}
        self.assertEqual(local, tools_local.LOCAL_TOOL_NAMES)
        self.assertEqual(local, set(tool_checkpoints.RETRYABLE))
        self.assertEqual(set(tool_registry.RENDER_TOOL_NAMES), set(artifact_tools.RENDER_TOOL_NAMES))

    def test_reminder_rows_match_the_reminder_dispatcher(self) -> None:
        import tools_reminders

        rows = {name for name, tool in tool_registry.TOOLS.items() if tool.handler == "reminders"}
        self.assertEqual(rows, {d.name for d in tools_reminders.PERSONAL_REMINDERS_TOOL.function_declarations})

    def test_every_handler_has_a_dispatcher(self) -> None:
        from chat_pipeline import helpers

        used = {tool.handler for tool in tool_registry.TOOLS.values() if tool.handler}
        self.assertEqual(used - {"reminders"}, set(helpers._HANDLERS))  # pengingat = jalur cadangan sesudah MCP

    def test_a_name_without_a_row_is_refused(self) -> None:
        from chat_pipeline import helpers

        result, _ = helpers._dispatch_any_tool_call("no_such_tool", {})
        self.assertIn("Unknown tool", result["error"])

    def test_no_other_module_keeps_its_own_permission_list(self) -> None:
        names = _tool_names()
        found: Counter = Counter()
        for path in ROOT.rglob("*.py"):
            relative = path.relative_to(ROOT).as_posix()
            if relative.startswith((".venv", "evaluation", "scripts/")) or path.name.startswith("test_") or "/testing/" in relative or relative == "tool_registry.py":
                continue
            found.update((relative, scope) for scope in _literal_lists(ast.parse(path.read_text(encoding="utf-8")), names))
        # Dua arah: daftar baru gagal, pengecualian basi juga gagal.
        self.assertEqual(dict(found), {key: count for key, (count, _) in EXCEPTIONS.items()}, "daftar nama tool untuk izin harus diturunkan dari tool_registry")

class PermissionListTest(unittest.TestCase):
    """31e.16a: daftar izin yang diturunkan dari tabel, atau tetap di lapisannya, harus sejalan dengan tabel."""

    def test_every_new_memory_or_skill_writer_is_classified_by_origin(self) -> None:
        rows = tool_registry.TOOLS.values()
        writers = {t.name for t in rows if t.handler in ("memory", "skills") and t.plan is False}
        owner_only = set(tool_registry.marked("owner_only"))
        self.assertLessEqual(owner_only, writers)  # penanda di penangan lain tidak ditegakkan siapa pun
        # Ditinjau: boleh dari asal bukan pemilik (permintaan tetap menunggu pemilik, atau tidak menulis fakta/skill).
        self.assertEqual(writers - owner_only, {"run_skill_script", "report_skill_outcome", "create_tool", "update_tool", "run_tool"})

    def test_an_owner_only_tool_is_refused_from_a_webhook(self) -> None:
        import tools_memory
        import tools_skills
        import run_context

        dispatchers = {"memory": tools_memory.dispatch_memory_tool_call, "skills": tools_skills.dispatch_skill_tool_call}
        self.addCleanup(run_context._current.reset, run_context.set_current(run_context.RunContext(channel="webhook")))
        self.assertNotEqual(run_context.current_origin(), run_context.ORIGIN_OWNER)
        # Hapus diterapkan supervisor tanpa persetujuan pemilik, jadi harus ikut ditolak.
        self.assertLessEqual({"delete_skill", "delete_tool"}, set(tool_registry.marked("owner_only")))
        for name in tool_registry.marked("owner_only"):
            result, _ = dispatchers[tool_registry.TOOLS[name].handler](name, {})
            self.assertEqual(result["error"], "untrusted_origin", name)

    def test_every_web_and_browser_tool_names_its_source(self) -> None:
        import learning

        rows = tool_registry.TOOLS.values()
        self.assertLessEqual({t.name for t in rows if t.group in ("web", "browser")}, set(learning.UNTRUSTED_SOURCE_TOOLS))
        self.assertLessEqual(set(learning.UNTRUSTED_SOURCE_TOOLS.values()), set(learning._SOURCE_ORDER))  # jenis asing = dianggap bersih

    def test_secret_paths_are_carded_unless_checked_elsewhere(self) -> None:
        import tools_local

        skipped = set(tool_registry.marked("secret_elsewhere"))
        self.assertEqual(skipped, {"write_file", "run_shell", "mcp_call"})
        for name in skipped:
            self.assertTrue(tool_registry.TOOLS[name].secret, name)
            self.assertEqual(tools_local.secret_targets(name, {"path": ".env"}), [], name)

    def test_rule_families_match_the_table_and_the_api(self) -> None:
        from typing import get_args

        import approval_policy
        from routers import approvals

        self.assertEqual(approval_policy.RULE_TOOLS, get_args(approvals.RuleBody.model_fields["tool"].annotation))
        self.assertLessEqual(set(approval_policy.RULE_TOOLS) - {"file"}, set(tool_registry.TOOLS))
        # Penulis berkas baru harus masuk keluarga 'file', atau aturan tolak pemilik tidak mengenainya.
        self.assertEqual(set(tool_registry.marked("file_write")) - set(tool_registry.marked("file_rule")), {"move_files"})

    def test_every_local_card_tool_is_classified_for_remote_cards(self) -> None:
        from cli_engine import live_cards

        def shown(name: str) -> bool:
            approval = {"tool": name, "args": {"command": "x", "cwd": "x", "path": "x"}, "question": {"questions": [{"question": "x"}]}}
            return live_cards._shown_whole(approval, "telegram")

        whole = {name for name in tool_registry.TOOLS if shown(name)}
        self.assertEqual(whole, {"run_shell", "write_file", "read_file", "search_files"})
        cards = {t.name for t in tool_registry.TOOLS.values() if t.handler == "local" and t.card}
        self.assertEqual(cards - whole, {"edit", "apply_patch", "move_files", "cleanup_temp_files"})  # hanya bisa ditolak dari jauh


if __name__ == "__main__":
    unittest.main()
