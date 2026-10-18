"""Probe ilustrasi fisik Phase 204: DB di-stub, Gemini nyata hanya pada mode live.

Jalankan dari Backend/ai: python evaluation/physical_probe.py <out_dir> [runs]
Gunakan --reanalyze untuk analisis offline jawaban .md yang sudah tersimpan.
Import dan --help tidak mengimpor aplikasi, Gemini, atau database.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

AI_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(AI_DIR))
sys.path.insert(0, str(AI_DIR / "evaluation"))

from physical_metrics import analyse_physical_answer  # noqa: E402


CORPUS = [
    ("ac", "physical", "Bagaimana cara kerja AC?"),
    ("kulkas", "physical", "Jelaskan cara kerja kulkas dan aliran panasnya."),
    ("jantung", "physical", "Jelaskan struktur jantung manusia dan aliran darahnya."),
    ("bumi", "physical", "Jelaskan lapisan bumi."),
    ("baterai", "physical", "Bagaimana baterai menghasilkan listrik?"),
    ("rem", "physical", "Jelaskan cara kerja rem cakram."),
    ("vulkanik", "physical", "Bagaimana gunung berapi meletus?"),
    ("sayap", "physical", "Kenapa sayap pesawat bisa mengangkat pesawat?"),
    ("heatsink", "physical", "Jelaskan cara kerja heatsink laptop dan aliran panasnya."),
    ("rice_cooker", "physical", "Bagaimana cara kerja rice cooker?"),
    ("jwt", "software", "Jelaskan cara kerja JWT antara frontend dan backend."),
    ("cache", "software", "Jelaskan alur cache antara aplikasi dan database."),
    ("kulkas_singkat", "brief", "Singkat saja, cara kerja kulkas."),
    ("ac_singkat", "brief", "Singkat saja: bagaimana cara kerja AC?"),
    ("borobudur", "appearance", "Seperti apa bentuk Candi Borobudur?"),
    ("borobudur_struktur", "appearance", "Jelaskan seperti apa bentuk Candi Borobudur dan makna tiap tingkatannya."),
    ("santai", "casual", "Halo, apa kabar?"),
]
THRESHOLDS = {
    "physical_text_rate": 0.90,
    "physical_legend_rate": 0.90,
    "physical_scale_rate": 0.90,
    "physical_view_rate": 0.80,
    "clean_glyph_rate": 0.95,
    "width_rate": 0.90,
    "exception_no_text_rate": 1.00,
    # Keputusan user: wujud tempat/sejarah nyata = foto (skema boleh menyertai untuk struktur/konsep).
    "appearance_photo_rate": 1.00,
}
EXCEPTION_GROUPS = {"brief", "casual"}


def install_stubs():
    """Gunakan stub pipeline terbaru Phase 201, hanya ketika diminta live."""

    from code_block_probe import install_stubs as install
    return install()


def ask(client, lv, prompt: str) -> tuple[str, str, bool]:
    """Pakai permintaan streaming/retry Phase 201 yang sudah ada."""

    from code_block_probe import ask as ask_code
    return ask_code(client, lv, prompt)


def _share(passing: int, total: int) -> float | None:
    return passing / total if total else None


def evaluate(records: list[dict], expected_runs: int = 1) -> dict:
    """Hitung gerbang dan kelengkapan korpus; jawaban gagal tidak boleh lolos."""

    if expected_runs < 1:
        raise ValueError("expected_runs harus minimal 1")
    corpus = {prompt_id: group for prompt_id, group, _ in CORPUS}
    expected = {(prompt_id, run) for prompt_id in corpus for run in range(expected_runs)}
    received = [(record["id"], record["run"]) for record in records]
    missing = sorted(expected - set(received))
    unexpected = sorted(set(received) - expected)
    failed = sum(bool(record.get("failed")) for record in records)
    valid_groups = all(corpus.get(record["id"]) == record["group"] for record in records)
    physical = [record for record in records if record["group"] == "physical"]
    exceptions = [record for record in records if record["group"] in EXCEPTION_GROUPS]
    all_blocks = [block for record in records for block in record["metrics"]["blocks"]]
    # Semua blok text kelompok fisik dianggap fisik: jangan sembunyikan blok
    # tanpa label/legenda dengan heuristik klasifikasi yang terlalu optimistis.
    physical_blocks = [block for record in physical for block in record["metrics"]["blocks"]]
    numbers = {
        "answers": len(records),
        "expected_answers": len(expected),
        "failed_answers": failed,
        "physical_answers": len(physical),
        "physical_blocks": len(physical_blocks),
        "all_text_blocks": len(all_blocks),
        "exception_answers": len(exceptions),
        "physical_text_rate": _share(sum(record["metrics"]["text_blocks"] > 0 for record in physical), len(physical)),
        # Hanya blok yang memakai simbol isian/bentuk wajib berlegenda (aturan prompt attempt 2).
        "physical_legend_rate": _share(
            sum(block["has_legend"] for block in physical_blocks if block.get("needs_legend", True)),
            sum(1 for block in physical_blocks if block.get("needs_legend", True)),
        ),
        "physical_scale_rate": _share(sum(block["has_not_to_scale"] for block in physical_blocks), len(physical_blocks)),
        "physical_view_rate": _share(sum(block["has_view_label"] for block in physical_blocks), len(physical_blocks)),
        "clean_glyph_rate": _share(sum(not block["bad_glyphs"] for block in all_blocks), len(all_blocks)),
        "width_rate": _share(sum(block["max_cols"] <= 80 for block in all_blocks), len(all_blocks)),
        "exception_no_text_rate": _share(sum(record["metrics"]["text_blocks"] == 0 for record in exceptions), len(exceptions)),
        "appearance_photo_rate": _share(
            sum(bool(record.get("photos")) for record in records if record["group"] == "appearance"),
            sum(1 for record in records if record["group"] == "appearance"),
        ),
        "duplicate_view_blocks": sum(record["metrics"]["duplicate_view_blocks"] for record in physical),
    }
    checks = {name: numbers[name] is not None and numbers[name] >= minimum for name, minimum in THRESHOLDS.items()}
    checks["complete_corpus"] = bool(records) and not missing and not unexpected and len(received) == len(set(received)) and valid_groups and failed == 0
    return {
        "numbers": numbers,
        "checks": checks,
        "passed": all(checks.values()),
        "missing_records": [{"id": prompt_id, "run": run} for prompt_id, run in missing],
        "unexpected_records": [{"id": prompt_id, "run": run} for prompt_id, run in unexpected],
        "duplicate_view_answers": [{"id": record["id"], "run": record["run"], "views": record["metrics"]["duplicate_views"]} for record in physical if record["metrics"]["duplicate_view_blocks"]],
    }


def finish(records: list[dict], out: Path, expected_runs: int = 1) -> int:
    result = evaluate(records, expected_runs)
    lines = ["# Laporan physical_probe", "", f"Jawaban: {len(records)}; lulus: {result['passed']}", "", "| Kriteria | Nilai | Ambang | Lulus |", "|---|---:|---:|---|"]
    for name, minimum in THRESHOLDS.items():
        value = result["numbers"][name]
        displayed = "n/a" if value is None else f"{value:.2f}"
        lines.append(f"| {name} | {displayed} | >= {minimum:.2f} | {'ya' if result['checks'][name] else 'TIDAK'} |")
    lines.extend(["", f"Korpus lengkap: {result['checks']['complete_corpus']}", f"Jawaban gagal: {result['numbers']['failed_answers']}", f"Records hilang: {len(result['missing_records'])}", "", "## Diagnostik pengulangan pandangan (non-gate)", "", f"Blok dengan baris pertama identik: {result['numbers']['duplicate_view_blocks']}", "", "Diagnostik ini tidak membuktikan struktur berbeda; tinjau jawaban mentah untuk pengulangan dengan label berbeda."])
    (out / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    (out / "summary.json").write_text(json.dumps({"thresholds": THRESHOLDS, "expected_runs": expected_runs, "result": result, "runs": records}, ensure_ascii=False, indent=2), encoding="utf-8")
    sys.__stdout__.write("\n" + "\n".join(lines) + "\n")
    return 0 if result["passed"] else 1


def _has_photos(frames: str) -> bool:
    """True bila frame `done` membawa gambar hasil web_search (include_images)."""

    try:
        parsed = json.loads(frames) if frames else []
    except ValueError:
        return False
    return any(isinstance(frame, dict) and frame.get("type") == "done" and frame.get("images") for frame in parsed)


def _record(prompt_id: str, run: int, group: str, prompt: str, text: str, failed: bool = False, frames: str = "") -> dict:
    return {"id": prompt_id, "run": run, "group": group, "prompt": prompt, "chars": len(text), "failed": failed or not text.strip(), "photos": _has_photos(frames), "metrics": analyse_physical_answer(text)}


def _reanalyze(out: Path) -> list[dict]:
    corpus = {prompt_id: (group, prompt) for prompt_id, group, prompt in CORPUS}
    records = []
    for path in sorted(out.glob("*.md")):
        prompt_id, separator, run = path.stem.rpartition("_")
        if not separator or prompt_id not in corpus or not run.isdigit():
            continue
        group, prompt = corpus[prompt_id]
        frames_path = path.with_suffix(".frames.json")
        frames = frames_path.read_text(encoding="utf-8") if frames_path.exists() else ""
        records.append(_record(prompt_id, int(run), group, prompt, path.read_text(encoding="utf-8"), frames=frames))
    return records


def main() -> int:
    parser = argparse.ArgumentParser(description="Probe ilustrasi fisik melalui pipeline asli, DB/auth di-stub; Gemini nyata hanya pada mode live.")
    parser.add_argument("out_dir", help="direktori jawaban mentah dan laporan")
    parser.add_argument("runs", nargs="?", type=int, default=3, help="run per prompt (default: 3)")
    parser.add_argument("--reanalyze", action="store_true", help="hitung ulang jawaban .md tanpa API/DB")
    args = parser.parse_args()
    if args.runs < 1:
        parser.error("runs harus minimal 1")
    out = Path(args.out_dir)
    out.mkdir(parents=True, exist_ok=True)
    if args.reanalyze:
        return finish(_reanalyze(out), out, args.runs)
    client, lv = install_stubs()
    records = []
    for prompt_id, group, prompt in CORPUS:
        for run in range(args.runs):
            text, frames, failed = ask(client, lv, prompt)
            (out / f"{prompt_id}_{run}.md").write_text(text, encoding="utf-8")
            (out / f"{prompt_id}_{run}.frames.json").write_text(frames, encoding="utf-8")
            record = _record(prompt_id, run, group, prompt, text, failed, frames)
            records.append(record)
            sys.__stdout__.write(f"{prompt_id}[{run}] {group} text_blocks={record['metrics']['text_blocks']} failed={record['failed']}\n")
            sys.__stdout__.flush()
    return finish(records, out, args.runs)


if __name__ == "__main__":
    raise SystemExit(main())
