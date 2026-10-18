"""Phase 310 (diperluas Calc v2 P1): ukur kepatuhan Gemini NYATA terhadap protokol rumus interaktif di beberapa domain.

SKRIP MANUAL: memakai kuota Gemini. Supabase diganti klien palsu di memori (tanpa penulisan ke proyek mana pun).
Pemakaian (dari Backend/ai):
  .venv/Scripts/python.exe scripts/manual/phase310_calc_adherence.py <folder-keluaran> [ulangan=1]   (ADHERENCE_ONLY=IRR untuk satu kasus)
Keluaran: calc-adherence.json (setiap model valid disimpan sebagai calc-model-<n>.json) dan ringkasan per pemeriksaan:
  valid        model valid + semua token punya padanan (kasus yang mengharapkan calc) / tidak memakai calc (kasus tanpa calc)
  scenarios    pertanyaan membandingkan pilihan -> model memuat `scenarios` (bukan variabel kembar)
  sign         argumen terakhir PMT/FV/PV tidak diberi tanda minus (aturan tanda bukan gaya Excel)
  manual_table angka di tabel markdown prosa semuanya berasal dari model (tidak ada angka yang dihitung sendiri)
  all_cards    setiap persamaan model punya kartu di jawaban akhir (token model atau kartu otomatis server)
  one_card     setiap id persamaan muncul di paling banyak satu token [[calc:..]] (tanpa kartu ganda)
"""
from __future__ import annotations

import contextlib
import io
import json
import os
import re
import sys
import time
from pathlib import Path
from unittest import mock

AI_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(AI_DIR))
sys.path.insert(0, str(AI_DIR / "evaluation"))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import calc_model  # noqa: E402
import calc_tool  # noqa: E402
import live_verify as lv  # noqa: E402
import main  # noqa: E402
from auth import get_current_user  # noqa: E402
from depth_nonincognito_probe import install_fake_supabase  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

# (pertanyaan, diharapkan memakai calc?, pemeriksaan tambahan)
CASES: list[tuple[str, bool, tuple[str, ...]]] = [
    ("Hitung energi kinetik benda 2 kg yang bergerak 3 m/s, lalu momentumnya.", True, ()),
    ("Berapa cicilan per bulan untuk pinjaman Rp 12.000.000 dengan bunga 12% per tahun selama 12 bulan?", True, ("sign",)),
    ("Hitung luas dan keliling lingkaran berjari-jari 7 cm, lalu volume tabung dengan tinggi 10 cm.", True, ()),
    ("Berapa kecepatan rata-rata mobil yang menempuh 150 km dalam 2,5 jam, dan berapa waktu untuk 400 km dengan kecepatan itu?", True, ()),
    ("Hitung cicilan KPR Rp 500 juta, bunga 9% per tahun. Bandingkan tenor 10 tahun dan 20 tahun (cicilan per bulan, total bayar).",
     True, ("scenarios", "sign", "manual_table")),
    ("Bandingkan pinjaman Rp 100 juta bunga 10% vs 12% per tahun selama 5 tahun: berapa total bunga yang dibayar?",
     True, ("scenarios", "sign", "manual_table")),
    ("Hitung IRR proyek dengan arus kas tahunan -1.000.000, 300.000, 400.000, 500.000, 600.000, lalu NPV pada diskonto 10%.",
     True, ("manual_table",)),
    ("Hitung ROE dengan DuPont: margin laba 8%, perputaran aset 1,5 kali, dan pengganda ekuitas 2.", True, ("manual_table",)),
    ("Ceritakan sejarah singkat Candi Borobudur.", False, ()),
    ("Jelaskan perbedaan fotosintesis dan respirasi sel.", False, ()),
]

_FENCE_RE = re.compile(r"```calc.*?```", re.DOTALL)
_TABLE_ROW_RE = re.compile(r"^\s*\|.*\|\s*$", re.MULTILINE)
_NUMBER_RE = re.compile(r"\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+,\d+|\d{4,}")


def _model_of(text: str) -> dict | None:
    raw = calc_model.extract_fence(text)
    if not raw:
        return None
    try:
        model, _ = calc_model.validate_model(json.loads(raw))
    except (ValueError, TypeError):
        return None
    return model


def check_scenarios(model: dict | None, _text: str) -> bool:
    return bool(model and model.get("scenarios"))


def check_sign(model: dict | None, _text: str) -> bool:
    """Tidak ada PMT/FV/PV yang argumen terakhirnya diawali tanda minus (nilai harus bertanda sama dengan pv)."""
    if not model:
        return False
    for equation in model["equations"]:
        for match in re.finditer(r"\b(?:PMT|FV|PV)\(([^()]*(?:\([^()]*\)[^()]*)*)\)", equation["expr"]):
            last = match.group(1).rsplit(",", 1)[-1].strip()
            if last.startswith("-"):
                return False
    return True


def _norm(number: str) -> str:
    """Samakan "39.231.505,70" dengan "39.231.505,7" (angka token membuang nol desimal di belakang)."""
    return number.rstrip("0").rstrip(",") if "," in number else number


def _scenario_variants(model: dict) -> list[dict]:
    """Model dasar + satu salinan per skenario (nilai masukan diganti), agar angka tiap skenario dihitung dari model."""
    variants = [model]
    for scenario in model.get("scenarios", []):
        changes = {change["id"]: change["value"] for change in scenario["changes"]}
        variables = [{**variable, "value": changes.get(variable["id"], variable.get("value"))} for variable in model["variables"]]
        variants.append({**model, "variables": variables})
    return variants


def check_manual_table(model: dict | None, text: str) -> bool:
    """Angka di tabel markdown prosa harus muncul sebagai nilai model (diformat seperti token) -- bukan hasil hitungan sendiri."""
    if not model:
        return False
    prose = _FENCE_RE.sub("", text)
    rows = _TABLE_ROW_RE.findall(prose)
    if not rows:
        return True
    allowed: set[str] = set()
    for variant in _scenario_variants(model):
        for value in calc_tool.initial_values(variant).values():
            allowed.add(_norm(calc_tool.format_number(value)))
            allowed.add(_norm(calc_tool.format_number(abs(value))))
        for variable in variant["variables"]:
            if variable.get("value") is not None:
                allowed.add(_norm(calc_tool.format_number(variable["value"])))
    table_numbers = [number for row in rows for number in _NUMBER_RE.findall(row)]
    return all(_norm(number) in allowed for number in table_numbers)


def check_one_card(_model: dict | None, text: str) -> bool:
    ids = calc_model.calc_token_ids(_FENCE_RE.sub("", text))
    return len(ids) == len(set(ids))


def check_all_cards(model: dict | None, text: str) -> bool:
    if not model:
        return False
    shown = set(calc_model.calc_token_ids(_FENCE_RE.sub("", text)))
    return all(equation["id"] in shown for equation in model["equations"])


CHECKS = {"scenarios": check_scenarios, "sign": check_sign, "manual_table": check_manual_table, "one_card": check_one_card}


def main_cli() -> int:
    out_dir = Path(sys.argv[1])
    repeats = int(sys.argv[2]) if len(sys.argv) > 2 else 1
    only = os.environ.get("ADHERENCE_ONLY", "")  # hanya kasus yang pertanyaannya memuat teks ini (mis. IRR)
    out_dir.mkdir(parents=True, exist_ok=True)
    main.app.dependency_overrides[get_current_user] = lambda: lv.USER
    for patch in (
        lv.patch_main("check_and_increment", lambda *a, **k: True),
        lv.patch_main("check_burst_guard", lambda *a, **k: True),
        lv.patch_main("_maybe_generate_title", lambda **k: None),
    ):
        patch.start()
    install_fake_supabase()
    client = TestClient(main.app)
    rows = []
    totals: dict[str, list[bool]] = {"valid": []}
    run_index = 0
    for _ in range(repeats):
        for question, expected, extra in CASES:
            if only and only.lower() not in question.lower():
                continue
            run_index += 1
            started = time.perf_counter()
            with mock.patch.dict(os.environ, {"AI_CANARY_MODE": "all"}), contextlib.redirect_stdout(io.StringIO()):
                response = client.post(
                    "/api/chat/stream",
                    data={"message": question, "incognito": "false", "history": "[]"},
                    headers={"X-Response-Protocol": "2"},
                )
            text = lv.final_text({"frames": lv.sse_frames(response.text), "http": response.status_code})
            report = calc_model.analyze(text)
            used = report["status"] != "absent"
            valid = (report["status"] == "valid" and report.get("orphan_tokens", 1) == 0) if expected else not used
            model = _model_of(text) if report["status"] == "valid" else None
            if model is not None:
                (out_dir / f"calc-model-{run_index}.json").write_text(json.dumps(model, ensure_ascii=False), encoding="utf-8")
            checks = {"valid": valid}
            if expected:
                checks["one_card"] = check_one_card(model, text)
                checks["all_cards"] = check_all_cards(model, text)
            for name in extra:
                checks[name] = CHECKS[name](model, text)
            for name, passed in checks.items():
                totals.setdefault(name, []).append(passed)
            rows.append({"q": question, "expected_calc": expected, "report": report, "checks": checks, "answer": text,
                         "seconds": round(time.perf_counter() - started, 1)})
            failed = [name for name, passed in checks.items() if not passed]
            print(f"[{'PASS' if not failed else 'FAIL ' + ','.join(failed)}] {question[:60]}... -> {json.dumps(report)}", flush=True)
            time.sleep(2)
    summary = {name: {"pass": sum(values), "total": len(values)} for name, values in totals.items()}
    (out_dir / "calc-adherence.json").write_text(json.dumps({"summary": summary, "rows": rows}, ensure_ascii=False, indent=1), encoding="utf-8")
    print("\nRINGKASAN per pemeriksaan: " + "; ".join(f"{name} {item['pass']}/{item['total']}" for name, item in summary.items()))
    return 0 if all(item["pass"] == item["total"] for item in summary.values()) else 1


if __name__ == "__main__":
    raise SystemExit(main_cli())
