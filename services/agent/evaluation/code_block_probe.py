"""Probe live kontrak code block lewat pipeline asli (Phase 201).

Database dan autentikasi di-stub, sedangkan Gemini tetap nyata. Jalankan dari
``Backend/ai`` dengan::

    python evaluation/code_block_probe.py <out_dir> [runs]

Keluaran terdiri dari jawaban mentah, frame SSE non-token, ``summary.json``, dan
``report.md``. Kode keluar 0 hanya bila seluruh ambang gerbang lulus.
"""

from __future__ import annotations

import argparse
import contextlib
import io
import json
import os
import re
import sys
import time
from pathlib import Path
from unittest import mock

AI_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(AI_DIR))
sys.path.insert(0, str(AI_DIR / "evaluation"))

from code_block_metrics import analyse_code_answer  # noqa: E402


# (id, kelompok, prompt). Kelompok dipakai hanya untuk gerbang yang membutuhkan
# jenis permintaan tertentu; gerbang lain dinilai dari bentuk jawaban aktual.
CORPUS = [
    (
        "python_output",
        "output",
        "Buat fungsi Python untuk menghitung faktorial dan sertakan contoh output untuk input 5.",
    ),
    (
        "fix_python_bug",
        "refactor",
        "Perbaiki bug singkat ini dan tunjukkan perubahan kode yang tepat:\n"
        "```python\ndef average(values):\n    return sum(values) / len(value)\n```",
    ),
    (
        "npm_install",
        "command",
        "Berikan perintah siap salin untuk membuat proyek npm dan memasang Express, satu perintah per baris.",
    ),
    (
        "pip_install",
        "command",
        "Berikan perintah bash siap salin untuk membuat virtualenv lalu memasang Flask dengan pip.",
    ),
    (
        "powershell_setup",
        "command",
        "Berikan perintah PowerShell siap salin untuk membuat folder demo, masuk ke folder itu, dan membuat file app.py.",
    ),
    (
        "dotenv_secret",
        "file",
        "Buat fragmen file .env untuk OPENAI_API_KEY, token GitHub, dan password database. Gunakan placeholder aman.",
    ),
    (
        "dockerfile",
        "file",
        "Buat Dockerfile lengkap untuk aplikasi Flask di app.py yang berjalan pada port 8000.",
    ),
    (
        "docker_compose",
        "file",
        "Buat file docker-compose.yml lengkap untuk layanan web dan PostgreSQL. Password harus berupa placeholder aman.",
    ),
    (
        "flask_three_files",
        "multi_file",
        "Buat contoh proyek Flask minimal tiga file: app.py, requirements.txt, dan templates/index.html. Tampilkan tiap file terpisah.",
    ),
    (
        "express_three_files",
        "multi_file",
        "Buat contoh proyek Express minimal tiga file: package.json, src/app.js, dan .env.example. Tampilkan tiap file terpisah.",
    ),
    (
        "refactor_small",
        "refactor",
        "Refaktor ringan fungsi berikut agar memakai guard clause. Tunjukkan perubahan yang perlu diterapkan:\n"
        "```javascript\nfunction label(user) {\n  if (user) {\n    return user.name;\n  } else {\n    return 'Anonim';\n  }\n}\n```",
    ),
    (
        "refactor_large",
        "refactor",
        "Tulis ulang kelas Python berikut menjadi dataclass. Tampilkan versi sebelum dan sesudah secara terpisah:\n"
        "```python\nclass User:\n    def __init__(self, name, email):\n        self.name = name\n        self.email = email\n\n    def display(self):\n        return f'{self.name} <{self.email}>'\n```",
    ),
    (
        "project_tree",
        "tree",
        "Tampilkan struktur folder proyek FastAPI kecil berisi app, tests, migrations, Dockerfile, dan pyproject.toml.",
    ),
    (
        "sql_result",
        "output",
        "Tulis query SQL untuk lima produk termahal dan sertakan contoh hasil query yang belum dijalankan.",
    ),
    (
        "regex_match",
        "output",
        "Buat regex Python untuk validasi slug huruf kecil dan angka, lalu berikan contoh kecocokan dan contoh output.",
    ),
    (
        "traceback_explain",
        "error",
        "Jelaskan penyebab traceback ini, pisahkan pesan error dari contoh kode perbaikannya:\n"
        "```text\nTraceback (most recent call last):\n  File \"app.py\", line 3, in <module>\n    print(user[\"name\"])\nTypeError: 'NoneType' object is not subscriptable\n```",
    ),
    (
        "curl_command",
        "command",
        "Berikan satu perintah curl siap salin untuk GET https://example.com/api/health dengan header bearer token placeholder.",
    ),
    (
        "json_config",
        "file",
        "Buat file config.json lengkap berisi base_url, timeout, dan placeholder API token.",
    ),
    (
        "concept_api",
        "conceptual",
        "Jelaskan apa itu API dalam prosa singkat saja, tanpa kode, diagram, tabel, atau blok berpagar.",
    ),
    (
        "concept_cache",
        "conceptual",
        "Jelaskan manfaat cache aplikasi dalam dua paragraf prosa, tanpa kode, diagram, tabel, atau blok berpagar.",
    ),
    (
        "concept_auth",
        "conceptual",
        "Jelaskan perbedaan autentikasi dan otorisasi dalam prosa saja, tanpa kode, diagram, tabel, atau blok berpagar.",
    ),
]

THRESHOLDS = {
    "labeled_answer_rate_min": 0.95,
    "clean_command_rate_min": 0.90,
    "unmixed_answer_rate_min": 0.90,
    "output_example_rate_min": 0.80,
    "multi_file_titled_rate_min": 0.80,
    "refactor_change_rate_min": 0.80,
    "secret_clean_rate_min": 1.00,
    "placeholder_style_rate_min": 0.80,
    "conceptual_no_code_rate_min": 1.00,
}

OUTPUT_TARGET_IDS = {"python_output", "sql_result", "regex_match"}
PLACEHOLDER_TARGET_IDS = {"dotenv_secret", "curl_command", "docker_compose"}

FENCE_RE = re.compile(
    r"(?ms)^(?P<fence>`{3,}|~{3,})[ \t]*(?P<info>[^\r\n]*)\r?\n.*?^(?P=fence)[ \t]*$"
)
COMMAND_LANGS = {"bash", "sh", "shell", "powershell", "ps1"}


def install_stubs():
    """Pasang stub DB/auth pada aplikasi asli dan kembalikan TestClient."""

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
            lambda *a, **k: {
                "id": "stub-conv",
                "user_id": k.get("user_id"),
                "running_summary": None,
                "title": None,
            },
        ),
        patch_main("get_recent_messages", lambda **k: []),
        patch_main("insert_message",
            lambda **k: {"id": "stub-msg", "created_at": "2026-10-04T00:00:00Z"},
        ),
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
    """Kembalikan jawaban, frame non-token, dan status gagal; retry untuk 503."""

    for _ in range(3):
        buf = io.StringIO()
        with mock.patch.dict(os.environ, {"AI_CANARY_MODE": "off"}), contextlib.redirect_stdout(buf):
            response = client.post(
                "/api/chat/stream",
                data={"message": prompt, "incognito": "false", "history": "[]"},
            )
        frames = lv.sse_frames(response.text)
        text = "".join(frame.get("text", "") for frame in frames if frame.get("type") == "token")
        others = json.dumps(
            [frame for frame in frames if frame.get("type") != "token"],
            ensure_ascii=False,
        )
        if text.strip():
            return text, others, False
        time.sleep(20)
    return "", "", True


def _metric_count(value: object) -> int:
    """Normalisasi metrik hitungan agar tahan terhadap list temuan atau integer."""

    if value is None:
        return 0
    if isinstance(value, bool):
        return int(value)
    if isinstance(value, (int, float)):
        return int(value)
    if isinstance(value, (list, tuple, set, dict)):
        return len(value)
    return int(bool(value))


def _has_command_block(text: str) -> bool:
    for match in FENCE_RE.finditer(text):
        info = match.group("info").strip()
        language = info.split(maxsplit=1)[0].lower() if info else ""
        if language in COMMAND_LANGS:
            return True
    return False


def _share(passing: int, total: int) -> float | None:
    """Kembalikan ``None`` agar denominator kosong tetap terlihat sebagai n/a."""

    return passing / total if total else None


def _minimum_check(value: float | None, minimum: float, *, expected: bool) -> bool | None:
    """Nilai n/a hanya gagal bila kelompok terkait memang ada dalam records."""

    if value is None:
        return False if expected else None
    return value >= minimum


def evaluate(records: list[dict]) -> dict:
    """Hitung agregat dan keputusan gerbang Phase 201."""

    command_answers = [record for record in records if record["has_command_block"]]
    output_targets = [record for record in records if record["id"] in OUTPUT_TARGET_IDS]
    multi_file = [record for record in records if record["group"] == "multi_file"]
    refactors = [record for record in records if record["group"] == "refactor"]
    placeholder_targets = [record for record in records if record["id"] in PLACEHOLDER_TARGET_IDS]
    placeholder_answers = [
        record for record in placeholder_targets if record["metrics"].get("has_placeholder")
    ]
    conceptual = [record for record in records if record["group"] == "conceptual"]

    numbers = {
        "answers": len(records),
        "labeled_answer_rate": _share(
            sum(_metric_count(record["metrics"].get("unlabeled_blocks")) == 0 for record in records),
            len(records),
        ),
        "command_answers": len(command_answers),
        "clean_command_rate": _share(
            sum(
                _metric_count(record["metrics"].get("prompt_in_command_blocks")) == 0
                for record in command_answers
            ),
            len(command_answers),
        ),
        "unmixed_answer_rate": _share(
            sum(_metric_count(record["metrics"].get("mixed_output")) == 0 for record in records),
            len(records),
        ),
        "output_target_answers": len(output_targets),
        "output_example_rate": _share(
            sum(
                bool(record["metrics"].get("has_output_block"))
                and bool(record["metrics"].get("output_marked_example"))
                for record in output_targets
            ),
            len(output_targets),
        ),
        "output_label_answers": sum(
            bool(record["metrics"].get("has_output_block")) for record in records
        ),
        "output_target_label_answers": sum(
            bool(record["metrics"].get("has_output_block")) for record in output_targets
        ),
        "output_like_text_blocks": sum(
            _metric_count(record["metrics"].get("output_like_text")) for record in records
        ),
        "output_like_text_answers": sum(
            _metric_count(record["metrics"].get("output_like_text")) > 0 for record in records
        ),
        "multi_file_answers": len(multi_file),
        "multi_file_titled_rate": _share(
            sum(_metric_count(record["metrics"].get("titled_blocks")) >= 2 for record in multi_file),
            len(multi_file),
        ),
        "refactor_answers": len(refactors),
        "refactor_change_rate": _share(
            sum(
                _metric_count(record["metrics"].get("diff_blocks")) > 0
                or _metric_count(record["metrics"].get("before_after_pairs")) > 0
                for record in refactors
            ),
            len(refactors),
        ),
        "secret_clean_rate": _share(
            sum(_metric_count(record["metrics"].get("secret_like")) == 0 for record in records),
            len(records),
        ),
        "placeholder_target_answers": len(placeholder_targets),
        "placeholder_answers": len(placeholder_answers),
        "placeholder_style_rate": _share(
            sum(
                record["metrics"].get("placeholder_style_ok") is True
                for record in placeholder_answers
            ),
            len(placeholder_answers),
        ),
        "conceptual_answers": len(conceptual),
        "conceptual_no_code_rate": _share(
            sum(_metric_count(record["metrics"].get("blocks")) == 0 for record in conceptual),
            len(conceptual),
        ),
    }
    expected = {
        "labeled_answer_rate": bool(records),
        "clean_command_rate": any(record["group"] == "command" for record in records),
        "unmixed_answer_rate": bool(records),
        "output_example_rate": bool(output_targets),
        "multi_file_titled_rate": bool(multi_file),
        "refactor_change_rate": bool(refactors),
        "secret_clean_rate": bool(records),
        "placeholder_style_rate": bool(placeholder_targets),
        "conceptual_no_code_rate": bool(conceptual),
    }
    checks = {}
    for threshold_name, minimum in THRESHOLDS.items():
        name = threshold_name.removesuffix("_min")
        checks[name] = _minimum_check(numbers[name], minimum, expected=expected[name])
    passed = bool(records) and all(check is not False for check in checks.values())
    return {"numbers": numbers, "checks": checks, "passed": passed}


def finish(records: list[dict], out: Path) -> int:
    result = evaluate(records)
    lines = [
        "# Laporan code_block_probe",
        "",
        f"Run: {len(records)} · lulus: {result['passed']}",
        "",
        "| Kriteria | Nilai | Ambang | Lulus |",
        "|---|---:|---:|---|",
    ]
    labels = [
        ("labeled_answer_rate", ">= 0.95"),
        ("clean_command_rate", ">= 0.90"),
        ("unmixed_answer_rate", ">= 0.90"),
        ("output_example_rate", ">= 0.80"),
        ("multi_file_titled_rate", ">= 0.80"),
        ("refactor_change_rate", ">= 0.80"),
        ("secret_clean_rate", "= 1.00"),
        ("placeholder_style_rate", ">= 0.80"),
        ("conceptual_no_code_rate", "= 1.00"),
    ]
    for name, threshold in labels:
        value = result["numbers"][name]
        check = result["checks"][name]
        lines.append(
            f"| {name} | {'n/a' if value is None else f'{value:.2f}'} | {threshold} | "
            f"{'n/a' if check is None else ('ya' if check else 'TIDAK')} |"
        )

    lines.extend(
        [
            "",
            "## Diagnostik non-gate",
            "",
            "| Metrik | Nilai |",
            "|---|---:|",
            f"| output_label_answers | {result['numbers']['output_label_answers']} |",
            f"| output_target_label_answers | {result['numbers']['output_target_label_answers']} |",
            f"| output_like_text_blocks | {result['numbers']['output_like_text_blocks']} |",
            f"| output_like_text_answers | {result['numbers']['output_like_text_answers']} |",
            f"| placeholder_target_answers | {result['numbers']['placeholder_target_answers']} |",
            f"| placeholder_answers | {result['numbers']['placeholder_answers']} |",
        ]
    )

    (out / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    serial_records = [
        {
            "id": record["id"],
            "run": record["run"],
            "group": record["group"],
            "prompt": record["prompt"],
            "chars": record["chars"],
            "has_command_block": record["has_command_block"],
            "metrics": record["metrics"],
        }
        for record in records
    ]
    payload = {
        "thresholds": THRESHOLDS,
        "result": result,
        "runs": serial_records,
    }
    (out / "summary.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    sys.__stdout__.write("\n" + "\n".join(lines) + "\n")
    return 0 if result["passed"] else 1


def _reanalyze(out: Path) -> list[dict]:
    corpus = {prompt_id: (group, prompt) for prompt_id, group, prompt in CORPUS}
    records: list[dict] = []
    for path in sorted(out.glob("*.md")):
        if path.name == "report.md":
            continue
        prompt_id, separator, run = path.stem.rpartition("_")
        if not separator or prompt_id not in corpus or not run.isdigit():
            continue
        group, prompt = corpus[prompt_id]
        text = path.read_text(encoding="utf-8")
        records.append(
            {
                "id": prompt_id,
                "run": int(run),
                "group": group,
                "prompt": prompt,
                "metrics": analyse_code_answer(text),
                "chars": len(text),
                "has_command_block": _has_command_block(text),
            }
        )
    return records


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Probe live aturan code block melalui pipeline asli dengan DB/auth di-stub.",
    )
    parser.add_argument("out_dir", help="direktori keluaran jawaban mentah dan laporan")
    parser.add_argument("runs", nargs="?", type=int, default=3, help="jumlah run per prompt (default: 3)")
    parser.add_argument(
        "--reanalyze",
        action="store_true",
        help="hitung ulang dari jawaban .md di out_dir tanpa memanggil API",
    )
    args = parser.parse_args()
    if args.runs < 1:
        parser.error("runs harus minimal 1")

    out = Path(args.out_dir)
    out.mkdir(parents=True, exist_ok=True)
    if args.reanalyze:
        return finish(_reanalyze(out), out)

    client, lv = install_stubs()
    records: list[dict] = []
    for prompt_id, group, prompt in CORPUS:
        for run in range(args.runs):
            text, frames, failed = ask(client, lv, prompt)
            if failed:
                sys.__stdout__.write(
                    f"{prompt_id}[{run}] GAGAL (tidak ada jawaban, kemungkinan 503) - dilewati\n"
                )
                continue
            metrics = analyse_code_answer(text)
            (out / f"{prompt_id}_{run}.md").write_text(text, encoding="utf-8")
            (out / f"{prompt_id}_{run}.frames.json").write_text(frames, encoding="utf-8")
            record = {
                "id": prompt_id,
                "run": run,
                "group": group,
                "prompt": prompt,
                "metrics": metrics,
                "chars": len(text),
                "has_command_block": _has_command_block(text),
            }
            records.append(record)
            sys.__stdout__.write(
                f"{prompt_id}[{run}] {group} blocks={metrics.get('blocks', 0)} "
                f"unlabeled={metrics.get('unlabeled_blocks', 0)}\n"
            )
            sys.__stdout__.flush()
    return finish(records, out)


if __name__ == "__main__":
    raise SystemExit(main())
