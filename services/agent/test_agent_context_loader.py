"""31e.4: pemuat berkas aturan (`agent_context/loader.py`) dan jaminan bahwa berkasnya terpakai."""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from agent_context import loader
from agent_context.loader import RuleError, load_rules

HERE = Path(__file__).resolve().parent
HEAD = "---\nname: contoh\nsummary: Contoh aturan\n---\n"


class LoaderTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)

    def write(self, text: str, name: str = "classic/contoh.md", newline: str = "\n") -> None:
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(text.replace("\n", newline).encode("utf-8"))

    def load(self):
        return load_rules(self.root)

    def test_body_keeps_every_byte_except_the_final_newline(self):
        self.write(HEAD + "\n  Baris satu\n\nBaris dua \n\n")
        self.assertEqual(self.load()["classic/contoh"].body, "\n  Baris satu\n\nBaris dua \n")

    def test_header_fields(self):
        self.write("---\nname: contoh\nsummary: Ringkas\nkeywords: [quiz, latihan soal]\nmax_tokens: 400\n---\nIsi\n")
        rule = self.load()["classic/contoh"]
        self.assertEqual((rule.name, rule.summary, rule.keywords, rule.max_tokens), ("contoh", "Ringkas", ("quiz", "latihan soal"), 400))

    def test_crlf_and_bom_load_like_lf(self):
        self.write("\ufeff" + HEAD + "Satu\nDua\n", newline="\r\n")
        self.assertEqual(self.load()["classic/contoh"].body, "Satu\nDua")

    def test_broken_header_is_rejected(self):
        for text in (
            "Isi tanpa kepala\n",
            "---\nname: contoh\nsummary: s\nIsi tanpa penutup\n",
            "---\nname: contoh\n---\nIsi\n",  # summary hilang
            "---\nname: lain\nsummary: s\n---\nIsi\n",  # name beda dari nama berkas
            "---\nname: contoh\nname: contoh\nsummary: s\n---\nIsi\n",
            "---\nname: contoh\nsummary: s\nbaris tanpa titik dua\n---\nIsi\n",
            "---\nname: contoh\nsummary: s\nmax_tokens: banyak\n---\nIsi\n",
            "---\nname: contoh\nsummary: s\nkeywords: quiz\n---\nIsi\n",
            HEAD,  # isi kosong
        ):
            with self.subTest(text=text):
                self.write(text)
                with self.assertRaisesRegex(RuleError, "contoh.md"):
                    self.load()

    def test_unknown_header_field_is_rejected(self):
        self.write("---\nname: contoh\nsummary: s\nwhen: always\n---\nIsi\n")
        with self.assertRaisesRegex(RuleError, "when"):
            self.load()

    def test_unknown_placeholder_is_rejected(self):
        self.write(HEAD + "Halo {nama_rahasia}\n")
        with self.assertRaisesRegex(RuleError, "nama_rahasia"):
            self.load()

    def test_braces_that_are_not_placeholders_are_text(self):
        self.write(HEAD + 'JSON {"a": {}} dan {A} dan { language }\n')
        self.assertIn('{"a": {}}', self.load()["classic/contoh"].body)

    def test_missing_folder_and_unreadable_file_are_rejected(self):
        with self.assertRaisesRegex(RuleError, "tidak ditemukan"):
            load_rules(self.root / "tidak-ada")
        self.write(HEAD + "Isi\n")
        (self.root / "classic" / "rusak.md").write_bytes(b"---\nname: rusak\nsummary: s\n---\n\xff\n")
        with self.assertRaisesRegex(RuleError, "rusak.md"):
            self.load()

    def test_render_fills_in_one_pass(self):
        self.write(HEAD + "{bot_name}: {content}\n")
        rules = self.load()
        self.assertEqual(loader.render("classic/contoh", rules=rules, bot_name="{content}", content="x {warning}"), "{content}: x {warning}")
        for values in ({"bot_name": "a"}, {"bot_name": "a", "content": "b", "warning": "c"}):
            with self.assertRaises(RuleError):
                loader.render("classic/contoh", rules=rules, **values)

    def test_missing_rule_names_the_file(self):
        with self.assertRaisesRegex(RuleError, "classic/tidak-ada.md"):
            loader.text("classic/tidak-ada")


class StartupTests(unittest.TestCase):
    def test_works_stops_with_a_clear_error_when_a_core_rule_is_missing(self):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
            copy = Path(folder) / "agent_context"
            shutil.copytree(HERE / "agent_context", copy, ignore=shutil.ignore_patterns("__pycache__"))
            (copy / "rules" / "classic" / "base.md").unlink()
            env = dict(os.environ, WORKS_DATA_DIR=str(Path(folder) / "data"), PYTHONDONTWRITEBYTECODE="1", PYTHON_DOTENV_DISABLED="1")
            code = "import sys; sys.path[:0] = [sys.argv[1], sys.argv[2]]; import prompt_builder"
            completed = subprocess.run(
                [sys.executable, "-c", code, folder, str(HERE)], env=env, cwd=folder, capture_output=True, text=True, encoding="utf-8", errors="replace"
            )
        self.assertNotEqual(completed.returncode, 0)
        self.assertIn("RuleError", completed.stderr)
        self.assertIn("classic/base.md", completed.stderr)


class RuleUsageTests(unittest.TestCase):
    def test_every_rule_file_appears_in_a_recorded_prompt(self):
        """Berkas yang tidak pernah muncul di rekaman = pemindahan yang tidak terbukti byte-identik."""
        import re

        import test_agent_context_prompts as recording

        everything = "\n".join(recording._load().values())
        unseen = []
        for name, rule in loader.RULES.items():
            if not name.startswith("classic/"):  # peran dan protokol (31e.12) diuji di test_agent_context_handoff
                continue
            pieces = [piece for piece in re.split(r"\{[a-z_]+\}", rule.body) if piece.strip()]
            if name in ("classic/checks-artifact", "classic/web-search"):  # satu butir per baris
                pieces = [line.split(": ", 1)[-1] for line in rule.body.split("\n")]
            unseen += [f"{name}: {piece[:60]!r}" for piece in pieces if piece not in everything]
        self.assertEqual(unseen, [])


if __name__ == "__main__":
    unittest.main()
