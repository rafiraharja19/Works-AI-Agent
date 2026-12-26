"""Penegakan mekanis hygiene repo & integritas kontrak ICM (metode Lauren Tan + ICM)."""

from __future__ import annotations

import json
import re
import subprocess
import unittest
import urllib.parse
from pathlib import Path

import injection_scan

REPO_ROOT = Path(__file__).resolve().parents[2]
CONTRACTS_DIR = REPO_ROOT / "docs" / "contracts"

_FORBIDDEN_CROSS_PROJECT = re.compile(
    r"TaskuBuddyWebDevelopment|supabase\.co|SUPABASE_URL|SUPABASE_ANON_KEY|@supabase/",
    re.IGNORECASE,
)
_LINK_RE = re.compile(r"\[[^\]]*\]\((<[^>]+>|[^)\s]+)\)")
_IMPORT_RE = re.compile(r"^@(\S+\.md)\s*$")
_TICK_RE = re.compile(r"`([^`\s]+)`")
_HEADING_RE = re.compile(r"^(#{1,6})\s+(.*?)\s*#*\s*$")

_CONTRACT_FILES = (
    "AGENTS.md",
    "CLAUDE.md",
    "GEMINI.md",
    "apps/ui/CLAUDE.md",
    "apps/ui/GEMINI.md",
    "docs/contracts/CONTEXT.md",
    "docs/contracts/ui-design.md",
    "docs/contracts/backend-db.md",
    "docs/contracts/git-ci-release.md",
    "docs/contracts/orchestration.md",
    "docs/contracts/agent-context.md",
    "docs/design/orca-workflow.md",
    "docs/design/orca-bot-profiles.md",
)


def _lines_outside_fences(text: str):
    fence = None
    for line in text.splitlines():
        s = line.lstrip()
        if s.startswith("```") or s.startswith("~~~"):
            mark = s[:3]
            fence = None if fence == mark else (fence or mark)
            continue
        if fence is None:
            yield line


def _looks_like_path(token: str) -> bool:
    if any(c in token for c in "{}<>*?|") or re.match(r"^[a-z]+:", token):
        return False
    return "/" in token or bool(re.search(r"\.\w{1,5}$", token))


class RepoHygieneTests(unittest.TestCase):
    def test_gitattributes_enforces_lf_for_python(self) -> None:
        attrs = (REPO_ROOT / ".gitattributes").read_text(encoding="utf-8")
        self.assertRegex(attrs, r"(?m)^\*\.py\s+.*eol=lf\b")
        result = subprocess.run(
            ["git", "ls-files", "--eol", "*.py"],
            cwd=REPO_ROOT,
            capture_output=True,
            text=True,
            timeout=30,
        )
        if result.returncode == 0 and result.stdout.strip():
            crlf_indexed = [line for line in result.stdout.splitlines() if "i/crlf" in line]
            self.assertEqual(crlf_indexed, [], f"File .py di git index memakai CRLF: {crlf_indexed[:5]}")

    def test_no_forbidden_cross_project_references_in_app_code(self) -> None:
        self_path = Path(__file__).resolve()
        hits: list[str] = []
        roots = [
            (REPO_ROOT / "services" / "agent", ("*.py",)),
            (REPO_ROOT / "apps" / "ui" / "src", ("*.ts", "*.tsx")),
            (REPO_ROOT / "apps" / "desktop" / "src", ("*.js", "*.mjs", "*.cjs")),
        ]
        for base, patterns in roots:
            if not base.is_dir():
                continue
            for pat in patterns:
                for file_path in base.rglob(pat):
                    if file_path.resolve() == self_path:
                        continue
                    if any(part in {".venv", "node_modules", "dist", "__pycache__"} for part in file_path.parts):
                        continue
                    text = file_path.read_text(encoding="utf-8", errors="replace")
                    if _FORBIDDEN_CROSS_PROJECT.search(text):
                        hits.append(file_path.relative_to(REPO_ROOT).as_posix())
        self.assertEqual(hits, [], f"Referensi lintas-proyek terlarang ditemukan di: {hits}")

    def test_githooks_enforce_author_lf_and_main_protection(self) -> None:
        pre_commit = (REPO_ROOT / ".githooks" / "pre-commit").read_text(encoding="utf-8")
        pre_push = (REPO_ROOT / ".githooks" / "pre-push").read_text(encoding="utf-8")
        self.assertIn("RAFI RAHARJA", pre_commit)
        self.assertIn("*.py", pre_commit)
        self.assertIn("refs/heads/main", pre_push)

    def test_icm_root_and_contract_size_bounds(self) -> None:
        agents_lines = (REPO_ROOT / "AGENTS.md").read_text(encoding="utf-8").splitlines()
        self.assertLessEqual(len(agents_lines), 80, f"AGENTS.md melebihi 80 baris ({len(agents_lines)})")
        contract_files = sorted(CONTRACTS_DIR.glob("*.md"))
        self.assertGreaterEqual(len(contract_files), 4)
        for path in contract_files:
            lines = path.read_text(encoding="utf-8").splitlines()
            self.assertLessEqual(
                len(lines),
                200,
                f"Kontrak {path.name} melebihi 200 baris ({len(lines)})",
            )

    def test_icm_contract_links_and_reference_inputs_resolve(self) -> None:
        broken: list[str] = []
        for rel in _CONTRACT_FILES:
            path = REPO_ROOT / rel
            self.assertTrue(path.is_file(), f"Berkas kontrak hilang: {rel}")
            text = path.read_text(encoding="utf-8")
            in_inputs = False
            for line in _lines_outside_fences(text):
                heading = _HEADING_RE.match(line)
                if heading:
                    in_inputs = heading.group(2).strip().lower() == "inputs"
                    continue
                imp = _IMPORT_RE.match(line.strip())
                if imp and not re.match(r"^(~|/|[A-Za-z]:)", imp.group(1)):
                    target = (path.parent / imp.group(1)).resolve()
                    if not target.exists():
                        broken.append(f"{rel}: @{imp.group(1)}")
                for m in _LINK_RE.finditer(line):
                    raw = m.group(1)[1:-1] if m.group(1).startswith("<") else m.group(1)
                    if re.match(r"^[a-z]+:", raw) or raw.startswith("#") or "{" in raw:
                        continue
                    target = (path.parent / urllib.parse.unquote(raw.split("#")[0])).resolve()
                    if not target.exists():
                        broken.append(f"{rel}: {raw}")
                if in_inputs and re.match(r"\s*[-*]\s", line):
                    strict = "reference" in line.lower()
                    for m in _TICK_RE.finditer(line):
                        tok = m.group(1)
                        if not _looks_like_path(tok):
                            continue
                        candidates = [(path.parent / tok).resolve(), (REPO_ROOT / tok).resolve()]
                        if not any(c.exists() or (not strict and c.parent.is_dir()) for c in candidates):
                            broken.append(f"{rel}: input `{tok}`")
        self.assertEqual(broken, [], f"Tautan/input kontrak ICM rusak: {broken}")

    def test_icm_contracts_pass_injection_scan(self) -> None:
        targets = [REPO_ROOT / "AGENTS.md", *sorted(CONTRACTS_DIR.glob("*.md"))]
        for path in targets:
            with self.subTest(file=path.relative_to(REPO_ROOT).as_posix()):
                text = path.read_text(encoding="utf-8")
                self.assertEqual(injection_scan.injection_lines(text), [], str(path))

    def test_claude_settings_disables_auto_memory_and_denies_memory_writes(self) -> None:
        cfg = json.loads((REPO_ROOT / ".claude" / "settings.json").read_text(encoding="utf-8"))
        self.assertIs(cfg.get("autoMemoryEnabled"), False)
        self.assertEqual(cfg.get("env", {}).get("CLAUDE_CODE_DISABLE_AUTO_MEMORY"), "1")
        deny = cfg.get("permissions", {}).get("deny", [])
        self.assertTrue(any("D--VSCode-Works-AI-Agent/memory" in rule for rule in deny))

    def test_session_start_hooks_include_memory_bloat_check(self) -> None:
        sh = (REPO_ROOT / "scripts" / "status-kerja.sh").read_text(encoding="utf-8")
        mjs = (REPO_ROOT / ".agents" / "hooks" / "session-start-status.mjs").read_text(encoding="utf-8")
        self.assertIn("PERINGATAN MEMORI BENGKAK", sh)
        self.assertIn("PERINGATAN MEMORI BENGKAK", mjs)
        self.assertIn("--no-merged", sh)
        self.assertIn("--no-merged", mjs)

    def test_active_rules_and_code_do_not_mention_retired_apple_design(self) -> None:
        self_path = Path(__file__).resolve()
        active_docs = [REPO_ROOT / rel for rel in _CONTRACT_FILES]
        hits: list[str] = []
        for path in active_docs:
            if "apple-design.md" in path.read_text(encoding="utf-8", errors="replace").lower():
                hits.append(path.relative_to(REPO_ROOT).as_posix())
        for base, patterns in (
            (REPO_ROOT / "services" / "agent", ("*.py",)),
            (REPO_ROOT / "apps" / "ui" / "src", ("*.ts", "*.tsx")),
            (REPO_ROOT / "apps" / "desktop" / "src", ("*.js", "*.mjs", "*.cjs")),
        ):
            if not base.is_dir():
                continue
            for pat in patterns:
                for fp in base.rglob(pat):
                    if fp.resolve() == self_path:
                        continue
                    if any(part in {".venv", "node_modules", "dist", "__pycache__"} for part in fp.parts):
                        continue
                    if "apple-design.md" in fp.read_text(encoding="utf-8", errors="replace").lower():
                        hits.append(fp.relative_to(REPO_ROOT).as_posix())
        self.assertEqual(hits, [], f"Rujukan apple-design.md (pensiun) masih ada di aturan aktif/kode: {hits}")


    def test_desktop_bundle_drops_the_cli_shipped_inside_the_agent_sdk(self) -> None:
        """Wheel ``claude-agent-sdk`` membawa ``claude.exe`` (lisensi terpisah); installer tidak boleh memuatnya."""
        script = (REPO_ROOT / "apps" / "desktop" / "scripts" / "bundle-python.mjs").read_text(encoding="utf-8")
        self.assertRegex(script, r'rmSync\(join\(out, "Lib", "site-packages", "claude_agent_sdk", "_bundled"\)')

if __name__ == "__main__":
    unittest.main()
