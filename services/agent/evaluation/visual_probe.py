"""Ukur visual teks pada jawaban AI lewat pipeline asli (Phase 155). DB di-stub, canary off; memakai Gemini nyata.

Pakai (dari Backend/ai):  python evaluation/visual_probe.py <out_dir> [runs_per_prompt] [--group concept|exception|code|explicit]
Keluaran: <out_dir>/<id>_<n>.md (jawaban), summary.json, report.md. Kode keluar 0 bila semua kriteria lulus, 1 bila gagal.
"""

from __future__ import annotations

import argparse
import contextlib
import io
import json
import os
import sys
import time
from pathlib import Path
from unittest import mock

AI_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(AI_DIR))
sys.path.insert(0, str(AI_DIR / "evaluation"))

from visual_metrics import THRESHOLDS, analyse_text, evaluate  # noqa: E402

# (id, kelompok, prompt). concept = harus memunculkan visual; exception = tidak boleh; code = tak boleh menambah diagram.
CORPUS = [
    ("btree", "concept", "Jelaskan cara kerja B-tree di database"),
    ("jwt", "concept", "Bagaimana alur autentikasi JWT antara frontend dan backend?"),
    ("docker_k8s", "concept", "Apa bedanya Docker dan Kubernetes dan bagaimana hubungannya?"),
    ("erd", "concept", "Jelaskan relasi antar tabel database untuk aplikasi toko online"),
    ("503020", "concept", "Jelaskan alur uang dari gaji sampai tabungan dengan metode 50/30/20"),
    ("http", "concept", "Apa yang terjadi dari saat saya mengetik URL di browser sampai halaman muncul?"),
    ("arsitektur", "concept", "Jelaskan arsitektur aplikasi web 3-tier"),
    ("bunga", "concept", "Jelaskan cara kerja bunga majemuk dan beda dengan bunga tunggal"),
    ("oauth", "concept", "Bagaimana proses login dengan OAuth bekerja?"),
    ("k8s_request", "concept", "Jelaskan siklus hidup sebuah request di Kubernetes"),
    ("org", "concept", "Uraikan hierarki organisasi tim engineering di perusahaan startup"),
    ("relasi_kecil", "concept", "Jelaskan hubungan controller, service, dan repository, serta hubungan session dan cookie"),
    ("login_cabang", "concept", "Jelaskan alur login yang bercabang jika password salah dan jika perlu verifikasi 2 langkah"),
    ("kas", "concept", "Jelaskan alur kas dari gaji bulanan sampai tabungan dan cicilan"),
    ("mermaid_login", "explicit", "Buatkan diagram mermaid alur login pengguna dengan verifikasi 2 langkah"),
    ("download_login", "explicit", "Buat diagram alur login yang bisa saya download"),
    ("flowchart_cicilan", "concept", "Buatkan flowchart proses pengajuan cicilan dari pengajuan sampai persetujuan"),
    ("singkat", "exception", "singkat saja, apa itu API?"),
    ("halo", "exception", "halo, apa kabar?"),
    ("definisi", "exception", "Apa itu variabel dalam pemrograman?"),
    ("btree_singkat", "exception", "Jelaskan B-tree secara singkat"),
    ("kode_tulis", "code", "Tuliskan fungsi Python untuk membalik string"),
    ("kode_bug", "code", "Perbaiki bug pada kode ini:\n```python\ndef avg(xs):\n    return sum(xs) / len(xs\n```"),
]


def install_stubs():
    import live_verify as lv
    import main
    from test_support_patching import patch_main  # noqa: E402
    from auth import get_current_user

    main.app.dependency_overrides[get_current_user] = lambda: lv.USER
    patches = [
        patch_main("check_and_increment", lambda *a, **k: True),
        patch_main("check_burst_guard", lambda *a, **k: True),
        patch_main("list_conversation_files", lambda *a, **k: []),
        patch_main("_maybe_generate_title", lambda **k: None),
        patch_main("get_or_create_conversation",
            lambda *a, **k: {"id": "stub-conv", "user_id": k.get("user_id"), "running_summary": None, "title": None},
        ),
        patch_main("get_recent_messages", lambda **k: []),
        patch_main("insert_message", lambda **k: {"id": "stub-msg", "created_at": "2026-10-01T00:00:00Z"}),
        patch_main("touch_conversation", lambda *a, **k: None),
        patch_main("save_conversation_summary", lambda *a, **k: None),
        patch_main("schedule_summary_refresh", lambda *a, **k: None),
        patch_main("save_pending_tool_call", lambda **k: "stub-pending"),
        patch_main("account_memory_enabled", lambda: False),
        patch_main("preferences_block_for", lambda *a, **k: ""),
        patch_main("prefers_brief_for_user", lambda *a, **k: False),
    ]
    for patch in patches:
        patch.start()
    from fastapi.testclient import TestClient

    return TestClient(main.app), lv


def ask(client, lv, prompt: str) -> tuple[str, str, bool]:
    """Kembalikan (teks jawaban, json frame non-token, galat?). Retry untuk 503 Gemini."""

    for _ in range(3):
        buf = io.StringIO()
        with mock.patch.dict(os.environ, {"AI_CANARY_MODE": "off"}), contextlib.redirect_stdout(buf):
            response = client.post("/api/chat/stream", data={"message": prompt, "incognito": "false", "history": "[]"})
        frames = lv.sse_frames(response.text)
        text = "".join(f.get("text", "") for f in frames if f.get("type") == "token")
        others = json.dumps([f for f in frames if f.get("type") != "token"], ensure_ascii=False)
        if text.strip():
            return text, others, False
        time.sleep(20)
    return "", "", True


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("out_dir")
    parser.add_argument("runs", nargs="?", type=int, default=3)
    parser.add_argument("--group", choices=("concept", "exception", "code", "explicit"))
    parser.add_argument("--reanalyze", action="store_true", help="hitung ulang metrik dari file di out_dir tanpa memanggil API")
    args = parser.parse_args()
    out = Path(args.out_dir)
    out.mkdir(parents=True, exist_ok=True)

    records: list[dict] = []
    if args.reanalyze:
        groups = {pid: group for pid, group, _ in CORPUS}
        for path in sorted(out.glob("*.md")):
            if path.name == "report.md":
                continue
            pid, _, run = path.stem.rpartition("_")
            frames = path.with_suffix(".frames.json")
            others = frames.read_text(encoding="utf-8") if frames.exists() else ""
            text = path.read_text(encoding="utf-8")
            records.append({"id": pid, "run": int(run), "group": groups[pid], "metrics": analyse_text(text, others), "chars": len(text)})
        return finish(records, out)

    client, lv = install_stubs()
    for pid, group, prompt in CORPUS:
        if args.group and group != args.group:
            continue
        runs = 1 if group == "code" else args.runs
        for i in range(runs):
            text, others, failed = ask(client, lv, prompt)
            if failed:
                sys.__stdout__.write(f"{pid}[{i}] GAGAL (tidak ada jawaban, kemungkinan 503) - dilewati\n")
                continue
            metrics = analyse_text(text, others)
            (out / f"{pid}_{i}.md").write_text(text, encoding="utf-8")
            (out / f"{pid}_{i}.frames.json").write_text(others, encoding="utf-8")  # untuk analisis ulang tanpa API
            records.append({"id": pid, "run": i, "group": group, "metrics": metrics, "chars": len(text)})
            blocks = [(b.lang, b.lines, b.max_width, "MIS" if b.misaligned else "ok", "end" if b.at_end else "mid")
                      for b in metrics.visual_blocks]
            sys.__stdout__.write(f"{pid}[{i}] {group} visual={metrics.visual_count} blocks={blocks}\n")
            sys.__stdout__.flush()
    return finish(records, out)


def finish(records: list[dict], out: Path) -> int:
    result = evaluate(records)
    lines = ["# Laporan visual_probe", "", f"Run: {len(records)}  ·  lulus: {result['passed']}", "", "| Kriteria | Nilai | Ambang | Lulus |", "|---|---|---|---|"]
    t = THRESHOLDS
    spec = [
        ("concept_visual_rate", f">= {t['concept_visual_rate_min']}"),
        ("exception_leaks", f"<= {t['exception_leak_max']}"),
        ("explicit_artifact_rate", f">= {t['explicit_artifact_rate_min']}"),
        ("code_extra_visuals", f"<= {t['code_extra_visual_max']}"),
        ("width_le_80", f">= {t['width_le_80_min']}"),
        ("width_le_70", f">= {t['width_le_70_min']}"),
        ("misaligned", f"<= {t['misaligned_max']}"),
        ("concept_artifact_leaks", f"<= {t['concept_artifact_leak_max']}"),
        ("answers_over_limit", f"<= {t['answers_over_limit_max']}"),
        ("lines_le_32", f">= {t['lines_le_32_min']}"),
        ("sections_over_1_share", f"<= {t['sections_over_1_share_max']}"),
        ("not_at_end", f">= {t['not_at_end_min']}"),
        ("table_like", f"<= {t['table_like_max']}"),
        ("off_set_glyphs", f"<= {t['off_set_glyph_max']}"),
    ]
    for name, threshold in spec:
        value = result["numbers"][name]
        shown = f"{value:.2f}" if isinstance(value, float) else str(value)
        lines.append(f"| {name} | {shown} | {threshold} | {'ya' if result['checks'][name] else 'TIDAK'} |")
    (out / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    serial = [
        {"id": r["id"], "run": r["run"], "group": r["group"], "chars": r["chars"],
         "visual_count": r["metrics"].visual_count,
         "blocks": [vars(b) for b in r["metrics"].blocks]}
        for r in records
    ]
    (out / "summary.json").write_text(json.dumps({"result": result, "runs": serial}, ensure_ascii=False, indent=1), encoding="utf-8")
    sys.__stdout__.write("\n" + "\n".join(lines) + "\n")
    return 0 if result["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
