"""Benchmark offline kompresi hasil tool (15.10-a/b): berapa persen yang akan dihemat `tool_compress` pada keluaran nyata dari repo ini.

Jalankan dari services/agent:  python scripts/manual/compress_benchmark.py
Sampel: daftar berkas (`git ls-files`), hasil pencarian (`path:baris:teks`), diff (`git diff`), log pengujian, dan keluaran terminal berwarna.
Hasilnya tabel persen hemat per jenis. Ini data AWAL untuk gerbang keputusan 15.10 (hemat < 10% token hasil tool = kompresi tidak layak dipakai);
data sebenarnya datang dari mode bayangan di Usage.
"""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

import tool_compress  # noqa: E402

REPO = ROOT.parents[1]
CHARS_PER_TOKEN = 4


def run(*argv: str, cwd: Path = REPO) -> str:
    done = subprocess.run(list(argv), cwd=str(cwd), capture_output=True, timeout=120)
    return (done.stdout or b"").decode("utf-8", errors="replace")


def grep(pattern: str, limit: int = 600) -> str:
    hits: list[str] = []
    expression = re.compile(pattern)
    for path in sorted((ROOT).glob("*.py")):
        for number, line in enumerate(path.read_text(encoding="utf-8", errors="replace").splitlines(), start=1):
            if expression.search(line):
                hits.append(f"{path.relative_to(REPO).as_posix()}:{number}:{line.rstrip()}")
    return "\n".join(hits[:limit])


def samples() -> dict[str, str]:
    return {
        "listing: git ls-files": run("git", "ls-files"),
        "grep: 'import ' in services/agent/*.py": grep(r"^\s*(import|from) "),
        "grep: 'def ' in services/agent/*.py": grep(r"^def "),
        "diff: last 15 commits": run("git", "diff", "HEAD~15", "--", "services/agent/*.py")[:200_000],
        "log: git log -80": run("git", "log", "-80", "--stat"),
        "terminal: colored git status/diff stat": run("git", "-c", "color.ui=always", "diff", "--stat", "HEAD~30"),
        "test output: offline tests (subset)": run(str(ROOT / ".venv" / "Scripts" / "python.exe"), "run_offline_tests.py", "-k", "tool_compress", cwd=ROOT) if (ROOT / ".venv").exists() else "",
    }


def lossless(text: str) -> str:
    """Hasil TANPA pemotongan daftar (``_cap_lines`` dimatikan): hanya yang tidak membuang baris sama sekali."""
    original = tool_compress._PIPELINE
    try:
        tool_compress._PIPELINE = {kind: tuple(step for step in steps if step is not tool_compress._cap_lines) for kind, steps in original.items()}
        return tool_compress.compress_text(text)[0]
    finally:
        tool_compress._PIPELINE = original


def main() -> None:
    print(f"{'sample':48} {'kind':9} {'tokens':>8} {'saved':>8} {'%':>6} {'lossless %':>11}")
    total_in = total_saved = total_lossless = 0
    for name, text in samples().items():
        if not text:
            print(f"{name:48} (empty, skipped)")
            continue
        out, kind = tool_compress.compress_text(text)
        before, after = len(text) // CHARS_PER_TOKEN, len(out) // CHARS_PER_TOKEN
        safe = before - len(lossless(text)) // CHARS_PER_TOKEN
        total_in += before
        total_saved += before - after
        total_lossless += safe
        applies = "" if len(text) > tool_compress.THRESHOLD_CHARS else "  (below threshold: untouched)"
        print(f"{name:48} {kind:9} {before:8d} {before - after:8d} {100 * (before - after) / max(before, 1):5.1f}% {100 * safe / max(before, 1):10.1f}%{applies}")
    print(f"{'ALL':48} {'':9} {total_in:8d} {total_saved:8d} {100 * total_saved / max(total_in, 1):5.1f}% {100 * total_lossless / max(total_in, 1):10.1f}%")
    print("'lossless %' = saving without cutting any line (no 'lines omitted' marker); the rest of '%' comes from capping very long lists.")
    print("\nThe decision gate (PLAN 15.10): under 10% of tool-result tokens, or under 3% of total input tokens = not worth turning on.")


if __name__ == "__main__":
    main()
