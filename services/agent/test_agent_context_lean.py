"""31e.6: profil ``lean`` (aturan ringkas berbahasa Inggris). ``classic`` dijaga rekaman 31e.4 dan 31e.5.

Rekaman ``lean`` memakai skenario yang sama dengan rekaman 31e.4 (semua peran, mode, dan kanal, subagen, cabang build_prompt)
dengan ``AI_CONTEXT_PROFILE=lean``. Ganti hanya bila teks ``lean`` SENGAJA berubah, dengan alasan di commit:
    python test_agent_context_lean.py --record
"""

from __future__ import annotations

import difflib
import gzip
import json
import os
import re
import sys
import unittest
from pathlib import Path
from unittest import mock

import account_memory
import prompt_builder
import test_agent_context_prompts as recording
from agent_context import assembler, documents, loader
from providers.common import CACHE_BOUNDARY
from schemas import ContextResult, FileContext, RouteResult

HERE = Path(__file__).resolve().parent
RECORDING = HERE / "evaluation" / "prompt_recording_lean_31e6.json.gz"
LEAN = {"AI_CONTEXT_PROFILE": "lean"}
LIMITS = {"roles/": 150, "styles/": 80, "modes/": 80, "language/": 80, "guides/": 500}
RULE_FILES = (
    "core/entry", "core/answer", "core/act", "core/find",
    "styles/short", "styles/balanced", "styles/detailed",
    "modes/plan", "modes/side-chat", "modes/first-chat",
    "guides/artifact",
    "language/fixed", "roles/bot",
)
BOT = {
    "bot_id": "bot-x", "bot_name": "Peneliti", "team_name": "Tim Uji", "team_id": "tim-x", "bot_role": "analis",
    "bot_soul": "SOUL-TEXT", "team_notes": "TEAM-NOTES", "bot_memory": "BOT-MEMORY",
}


def build(message: str = "halo", *, summary=None, history=(), **kwargs):
    with mock.patch.dict(os.environ, LEAN):
        return prompt_builder.build_prompt(
            message,
            RouteResult(intent="chat", complexity="simple", model="model-uji"),
            ContextResult(recent_history=list(history), summary=summary),
            **kwargs,
        )


def stable(result) -> str:
    return result.system_instruction.split(CACHE_BOUNDARY)[0]


def changing(result) -> str:
    return result.system_instruction.split(CACHE_BOUNDARY)[1]


class RuleSizeTests(unittest.TestCase):
    def test_every_lean_rule_file_exists(self):
        for name in RULE_FILES:
            self.assertIn(name, loader.RULES)

    def test_core_fits_the_limit_including_find(self):
        sizes = {name: documents.estimate_tokens(rule.body) for name, rule in loader.RULES.items() if name.startswith("core/")}
        self.assertEqual(assembler.CORE_MAX_TOKENS, 600)  # pemilik, 2026-12-29
        self.assertLessEqual(sum(sizes.values()), assembler.CORE_MAX_TOKENS, sizes)

    def test_each_rule_fits_the_limit_of_its_kind(self):
        for name, rule in loader.RULES.items():
            for prefix, limit in LIMITS.items():
                if name.startswith(prefix):
                    self.assertEqual(rule.max_tokens, limit, name)
                    self.assertLessEqual(documents.estimate_tokens(rule.body), limit, name)


class ProfileTests(unittest.TestCase):
    def test_classic_is_the_default_and_unknown_values_fall_back(self):
        for value, expected in (("", "classic"), ("classic", "classic"), ("ringkas", "classic"), (" Lean ", "lean")):
            with mock.patch.dict(os.environ, {"AI_CONTEXT_PROFILE": value}):
                self.assertEqual(assembler.context_profile(), expected, value)

    def test_response_language_reads_the_account_preference(self):
        for values, expected in (({}, ""), ({"response_language": "id"}, "Indonesian"), ({"response_language": "en"}, "English")):
            with mock.patch.object(account_memory.AccountMemory, "active_values", return_value=values):
                self.assertEqual(account_memory.response_language(), expected)
        with mock.patch.object(account_memory.AccountMemory, "active_values", side_effect=RuntimeError("rusak")):
            self.assertEqual(account_memory.response_language(), "")


class AssemblyTests(unittest.TestCase):
    def test_core_opens_every_prompt_and_the_feature_list_waits_for_open(self):
        for message in ("halo", "dosis obat ini untuk anak berapa?", "hitung 12% dari 850000"):
            result = build(message)
            self.assertTrue(result.system_instruction.startswith(assembler.core_text()), message)
            self.assertIn("health, safety, law, or money", stable(result))
            self.assertNotIn("`open`", result.system_instruction)
            self.assertEqual(result.prompt_version, "lean-1")

    def test_the_feature_list_is_in_the_fixed_part_when_open_is_offered(self):
        result = build("halo", tool_names=["open", "create_personal_reminder"])
        self.assertIn(loader.text("core/find") + "\n- reminder: ", stable(result))
        self.assertIn("\n- chart: ", stable(result))
        self.assertNotIn("\n- send_message: ", stable(result))

    def test_nothing_before_the_cache_boundary_changes_with_the_message(self):
        preferences = account_memory.render_preferences_block({"response_length": "short", "response_language": "en"})
        messages = ("halo", "dosis obat ini untuk anak berapa?", "hitung 12% dari 850000", "apa berita terbaru hari ini?", "jelaskan secara rinci")
        prefixes = {
            stable(build(message, account_preferences_text=preferences, answer_style="short", bot_context=BOT, terse_text="TERSE",
                         response_language="English"))
            for message in messages
        }
        self.assertEqual(len(prefixes), 1)
        only = prefixes.pop()
        self.assertEqual(build("halo", account_preferences_text=preferences).stable_prefix_chars, len(stable(build("halo", account_preferences_text=preferences))))
        self.assertNotIn("TERSE", only)

    def test_fixed_sections_come_first_then_changing_ones_and_the_date_is_last(self):
        result = build(
            "halo", bot_context=BOT, persona_text="PERSONA", project_text="PROJECT", about_text="ABOUT", user_name="Uji",
            answer_style="balanced", summary="SUMMARY", global_memory_text="GLOBAL", stored_files_text="STORED", coding_rules_text="CODING",
            blocks={"environment": "ENVIRONMENT", "plan": "x", "goal": "GOAL", "work_folder": "WORKFOLDER", "skills": "SKILLS",
                    "discipline": "DISCIPLINE", "repair": "REPAIR", "git": "GITLINE", "learning": "LEARNING"},
        )
        fixed = ["You are Works", "You are Peneliti, a Bot", "Style: balanced.", "SOUL-TEXT", "PERSONA", "PROJECT", "ENVIRONMENT"]
        moving = ["Mode: plan.", "GOAL", "GLOBAL", "TEAM-NOTES", "BOT-MEMORY", "SKILLS", "CODING", "SUMMARY", "STORED", "GITLINE",
                  "WORKFOLDER", "REPAIR", "Current date/time"]
        for text, markers in ((stable(result), fixed), (changing(result), moving)):
            positions = [text.index(marker) for marker in markers]
            self.assertEqual(positions, sorted(positions), markers)
        self.assertIn("Ask the owner only when", stable(result))
        self.assertTrue(stable(result).endswith("\n\n"))  # penyedia membuang penanda: kedua bagian tidak boleh menempel
        self.assertTrue(result.system_instruction.splitlines()[-1].startswith("Current date/time"))
        self.assertNotIn("DISCIPLINE", result.system_instruction)  # isinya ada di core/act.md

    def test_one_style_is_sent_and_balanced_is_the_default(self):
        for setting, expected in (("", "balanced"), ("short", "short"), ("balanced", "balanced"), ("detailed", "detailed")):
            text = stable(build("jelaskan vaksin", answer_style=setting))
            for name in ("short", "balanced", "detailed"):
                self.assertEqual(loader.text(f"styles/{name}") in text, name == expected, (setting, name))

    def test_response_language(self):
        preferences = account_memory.render_preferences_block({"response_language": "id", "default_currency": "IDR"})
        same = stable(build(account_preferences_text=preferences))
        self.assertIn("Reply in the language of the user's message", same)
        self.assertNotIn("Answer language setting", same)
        fixed = stable(build(account_preferences_text=preferences, response_language="Indonesian"))
        self.assertIn(loader.render("language/fixed", language="Indonesian"), fixed)
        self.assertIn("unless the user asks for another", fixed)  # permintaan di pesan tetap menang
        self.assertNotIn("- bahasa jawaban", fixed)
        self.assertIn("- default currency: IDR", fixed)

    def test_classic_sends_the_language_preference_once(self):
        preferences = account_memory.render_preferences_block({"response_language": "en"})
        with mock.patch.dict(os.environ, {"AI_CONTEXT_PROFILE": "classic"}):
            prompt = prompt_builder.build_prompt(
                "halo", RouteResult(intent="chat", complexity="simple", model="model-uji"), ContextResult(recent_history=[], summary=None),
                account_preferences_text=preferences,
            ).system_instruction
        self.assertEqual(prompt.count("bahasa jawaban: English"), 1)
        self.assertNotIn("Answer language setting", prompt)

    def test_modes_use_the_english_rule_in_the_changing_part(self):
        for name, rule in (("interview", "modes/first-chat"), ("plan", "modes/plan"), ("side_chat", "modes/side-chat")):
            result = build(blocks={name: "TEKS LAMA"})
            self.assertIn(loader.text(rule), changing(result))
            self.assertNotIn(loader.text(rule), stable(result))
            self.assertNotIn("TEKS LAMA", result.system_instruction)
        self.assertNotIn("Mode:", build().system_instruction)

    def test_side_chat_keeps_the_calculator_but_drops_its_formula_guide(self):
        message = "hitung cicilan pinjaman 50 juta bunga 1% per bulan selama 24 bulan"
        main, side = build(message), build(message, blocks={"side_chat": "x"})
        self.assertEqual(main.prompt_modules, ("calc.interactive",))
        self.assertEqual(side.prompt_modules, ("calc.interactive",))
        self.assertGreater(len(changing(main)), len(changing(side)))

    def test_tools_are_still_chosen_from_a_plan_but_rich_shape_checks_stay_off(self):
        plan = build("jelaskan cara kerja vaksin").response_plan
        self.assertIsNotNone(plan)
        self.assertNotEqual(plan.depth_policy, "rich")

    def test_no_search_is_said_only_when_the_message_needs_it(self):
        warning = loader.text("classic/runtime-current-no-search")
        self.assertIn(warning, changing(build("apa berita terbaru hari ini?", web_search_available=False)))
        self.assertNotIn(warning, build("halo", web_search_available=False).system_instruction)
        self.assertNotIn(warning, build("apa berita terbaru hari ini?").system_instruction)

    def test_file_and_empty_parts(self):
        empty = build().system_instruction
        for absent in ("No summary available", "No file was provided", "STORED FILES", "<global_memory>"):
            self.assertNotIn(absent, empty)
        with_file = build(file_context=FileContext(available=True, name="laporan.pdf", mime_type="application/pdf"))
        self.assertIn("laporan.pdf", changing(with_file))


INDONESIAN = re.compile(
    r"\b(yang|dan|di|ke|dari|untuk|dengan|atau|ini|itu|tidak|bila|jangan|pengguna|kamu|anda|berkas|jalur|bahasa|jawaban|tujuan|langkah)\b",
    re.IGNORECASE,
)


class EnglishTests(unittest.TestCase):
    """31e.6b: teks aturan ``lean`` berbahasa Inggris; isi tulisan pemilik tidak diterjemahkan."""

    def assert_english(self, text: str, what: str = ""):
        self.assertTrue(text, what)
        self.assertEqual(INDONESIAN.findall(text), [], f"{what}: {text}")

    def test_every_rule_outside_classic_is_english(self):
        for name, rule in loader.RULES.items():
            if not name.startswith("classic/"):
                self.assert_english(rule.body.replace("Indonesia: 119", ""), name)

    def test_blocks_from_code_are_english_and_keep_owner_content(self):
        import environment_info
        import goal
        import personal
        import project_instructions
        import skills_store
        from chat_pipeline.turn import compose
        from store import chat_data

        goal_row = {"steps": 0, "max_steps": 5, "text": "OWNER-GOAL"}
        skills = [{"name": "s", "description": "OWNER-SKILL"}]
        with mock.patch.dict(os.environ, LEAN), \
                mock.patch.object(environment_info, "folders", return_value={"Home": "C:/u"}), \
                mock.patch.object(goal, "get", return_value=goal_row), mock.patch.object(goal, "is_active", return_value=True), \
                mock.patch.object(personal, "get", return_value={"content": "OWNER-TEXT"}), \
                mock.patch.object(chat_data, "get_work_folder", return_value="C:/w"), \
                mock.patch.object(skills_store, "model_visible_skills", return_value=skills), \
                mock.patch.object(skills_store, "MAX_LISTED_SKILLS", 1), mock.patch.object(skills_store, "rank", return_value=[(1, skills[0])] * 3), \
                mock.patch.object(project_instructions, "_enabled_paths", return_value={"C:/p"}), \
                mock.patch.object(project_instructions.audit, "list_folders", return_value=[{"path": "C:/p"}]), \
                mock.patch.object(project_instructions, "_scan", return_value=[[{"name": "AGENTS.md", "text": "OWNER-RULES", "total_cut": False}]]):
            blocks = {
                "environment": environment_info.block(["C:/a"]),
                "goal": goal.prompt_block("c"),
                "persona": personal.persona_block(),
                "about": personal.about_block(),
                "work_folder": compose._work_folder_line("c"),
                "skills": skills_store.prompt_block("x"),
                "project": project_instructions.prompt_block(),
            }
        for name, text in blocks.items():
            self.assert_english(text, name)
        for name, owner in (("goal", "OWNER-GOAL"), ("persona", "OWNER-TEXT"), ("about", "OWNER-TEXT"), ("project", "OWNER-RULES"),
                            ("skills", "OWNER-SKILL"), ("environment", "C:/a"), ("work_folder", "C:/w")):
            self.assertIn(owner, blocks[name], name)

    def test_calculator_guide_preferences_and_soul_frame(self):
        import calc_model

        for enabled, name in ((True, "lean/calc-tool"), (False, "lean/calc-fence")):
            with mock.patch.object(calc_model, "tool_enabled", return_value=enabled):
                text = changing(build("hitung 12% dari 850000"))
            self.assertIn(loader.text(name), text)
            self.assertNotIn("RUMUS INTERAKTIF", text)
        preferences = account_memory.render_preferences_block({"tone": "formal", "default_currency": "IDR"})
        text = stable(build(account_preferences_text=preferences, bot_context=BOT))
        self.assertIn("- tone: formal tone", text)
        self.assertIn("SOUL-TEXT", text)
        self.assertNotIn("Base System Prompt", text)


class ToolMentionTests(unittest.TestCase):
    def test_calculate_and_search_are_named_only_when_offered(self):
        both = stable(build(tool_names=["calculate", "web_search"]))
        self.assertIn("Use `calculate` for multi-step or high-stakes numbers.", both)
        self.assertIn("Search for anything that may have changed and cite it.", both)
        none = stable(build(tool_names=[]))
        self.assertNotIn("`calculate`", none)
        self.assertNotIn("Search for anything", none)
        self.assertNotIn("Search for anything", stable(build(tool_names=["web_search"], web_search_available=False)))

    def test_send_to_main_is_named_only_when_offered(self):
        offered = build(blocks={"side_chat": "x"}, tool_names=["send_to_main"])
        self.assertIn("`send_to_main`", changing(offered))
        self.assertNotIn("send_to_main", build(blocks={"side_chat": "x"}).system_instruction)


class ConflictTests(unittest.TestCase):
    def test_role_wins_over_call_the_tool_anyway(self):
        self.assertIn("so call the tool anyway, unless your role says otherwise.", loader.text("core/act"))

    def test_saying_what_to_verify_is_not_a_general_disclaimer(self):
        self.assertIn("general disclaimer (saying what to verify and where is not one)", loader.text("core/answer"))

    def test_internal_checks_do_not_ask_for_written_steps_next_to_the_calculator(self):
        from response_planner import _DERIVATION_STEPS_CHECK

        message = "turunkan rumus energi kinetik langkah demi langkah lalu hitung untuk massa 2 kg dan kecepatan 3 m/s"
        with mock.patch.dict(os.environ, {"AI_CONTEXT_PROFILE": "classic"}):
            classic = prompt_builder.build_prompt(
                message, RouteResult(intent="chat", complexity="simple", model="m"), ContextResult(recent_history=[], summary=None))
        self.assertIn(_DERIVATION_STEPS_CHECK, classic.response_plan.completion_checks)
        self.assertNotIn(_DERIVATION_STEPS_CHECK, build(message).response_plan.completion_checks)


# ------------------------------------------------------------------ rekaman

def _record() -> dict[str, str]:
    return recording.record_current(extra_env=LEAN)


class LeanRecordingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.actual = _record()
        cls.expected = recording._load(RECORDING)
        # "cek/", "repair/", dan "teks/" = potongan classic yang dipanggil langsung, bukan prompt yang dikirim.
        cls.sent = {name: text for name, text in cls.actual.items() if not name.startswith(("cek/", "repair/", "teks/"))}

    def test_prompts_are_byte_identical(self):
        self.assertEqual(sorted(self.actual), sorted(self.expected))
        different = [name for name in self.expected if self.actual[name] != self.expected[name]]
        if different:
            name = different[0]
            diff = difflib.unified_diff(self.expected[name].splitlines(), self.actual[name].splitlines(), "rekaman", "sekarang", lineterm="", n=2)
            self.fail(f"{len(different)} dari {len(self.expected)} prompt berbeda; contoh {name}:\n" + "\n".join(list(diff)[:40]))

    def test_core_is_in_every_role_mode_and_channel(self):
        core = assembler.core_text()
        groups = {name.split("/")[0] for name in self.sent}
        self.assertLessEqual(
            {"chat", "side", "desktop", "plan", "telegram", "whatsapp", "jadwal", "bot", "bos", "bot-jadwal", "subagen", "build"}, groups,
        )
        self.assertEqual([name for name, text in self.sent.items() if core not in text], [])

    def test_no_classic_base_prompt_is_sent(self):
        marker = prompt_builder.BASE_SYSTEM_PROMPT.splitlines()[0]
        self.assertEqual([name for name, text in self.sent.items() if marker in text], [])

    def test_modes_and_roles_reach_the_model(self):
        for prefix, rule in (("plan/", "modes/plan"), ("side/", "modes/side-chat")):
            names = [name for name in self.sent if name.startswith(prefix)]
            self.assertTrue(names)
            self.assertEqual([name for name in names if loader.text(rule) not in self.sent[name]], [], rule)
        for prefix in ("bot/", "bos/", "bot-jadwal/"):
            names = [name for name in self.sent if name.startswith(prefix)]
            self.assertEqual([name for name in names if "a Bot in Works. Team: Tim Uji." not in self.sent[name]], [], prefix)

    def test_the_feature_list_follows_the_turn(self):
        find = loader.text("core/find")
        for name, text in self.sent.items():
            group = name.split("/")[0]
            if group in ("subagen", "build"):
                self.assertNotIn(find, text, name)
            else:
                self.assertIn(find, text, name)
                self.assertEqual("\n- chart: " in text, group not in ("telegram", "whatsapp"), name)
                if group == "plan":
                    self.assertNotIn("\n- send_message: ", text, name)

    def test_prefix_of_plain_chats_is_the_same_for_every_message(self):
        prefixes = {text.split(CACHE_BOUNDARY)[0] for name, text in self.sent.items() if name.startswith("chat/")}
        self.assertEqual(len(prefixes), 1)


def _save() -> None:
    recorded = _record()
    RECORDING.write_bytes(gzip.compress(json.dumps(recording._pack(recorded), ensure_ascii=False).encode("utf-8"), mtime=0))
    print(len(recorded), "prompt direkam ->", RECORDING.name, RECORDING.stat().st_size, "byte")


if __name__ == "__main__":
    if sys.argv[1:] == ["--record"]:
        _save()
    else:
        unittest.main()
