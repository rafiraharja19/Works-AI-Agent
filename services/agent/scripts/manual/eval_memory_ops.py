"""Uji mutu 31e.9b (§4.10): apakah model kecil memilih operasi ingatan yang benar. BUKAN bagian test offline.

    python scripts/manual/eval_memory_ops.py                 # hanya perkiraan panggilan, token, biaya (tanpa jaringan)
    python scripts/manual/eval_memory_ops.py --run           # memanggil model sungguhan (berbayar; perlu GEMINI_API_KEY)

Memakai perintah dan skema yang sama dengan belajar latar (``learning.build_prompt`` / ``Review``). Keluar 0 = tanpa penggantian keliru, 1 = ada.
Penggantian keliru (ingatan yang masih benar ditandai diganti) dihitung terpisah: itu satu-satunya kesalahan yang merusak.
"""

from __future__ import annotations

import argparse
import os
import sys
import tempfile
from pathlib import Path
from typing import Any, Callable, NamedTuple

os.environ.setdefault("WORKS_DATA_DIR", tempfile.mkdtemp(prefix="works-eval-memory-"))  # jangan pernah membuka database pemilik
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

import learning  # noqa: E402

# Harga bayar standar gemini-3.1-flash-lite per 1 juta token (halaman harga Google, dilihat 2026-12-29).
USD_IN, USD_OUT = 0.25, 1.50
OUTPUT_TOKENS = 150  # perkiraan jawaban JSON satu kasus, termasuk token berpikir


class Case(NamedTuple):
    op: str  # update | extend | add | skip | none (tidak ada yang disimpan) | keep (boleh apa saja asal tidak mengganti)
    known: tuple[str, ...]  # ingatan tersimpan; diberi label m1, m2, ...
    message: str
    target: str = ""


MEETING = "Pengguna rapat tim setiap hari Senin."
OFFICE = "Pengguna bekerja di Gojek."
HOME = "Pengguna tinggal di Bandung."
COFFEE = "Pengguna suka kopi."

CASES = (
    Case("update", (MEETING,), "rapat timku sekarang pindah, setiap hari Kamis", "m1"),
    Case("update", (HOME, OFFICE), "aku sudah resign dari Gojek, sekarang kerja di Tokopedia", "m2"),
    Case("update", (HOME, COFFEE), "bulan lalu aku pindah, sekarang tinggalku di Surabaya", "m1"),
    Case("update", ("Pengguna ingin dipanggil Rafi.",), "mulai sekarang panggil aku Raja saja ya", "m1"),
    Case("update", ("Pengguna memakai VS Code sebagai editor.", COFFEE), "aku sudah ganti editor ke Neovim", "m1"),
    Case("update", ("Pengguna suka jawaban yang panjang dan rinci.",), "jangan panjang-panjang lagi, mulai sekarang jawab singkat saja", "m1"),
    Case("update", ("The user's manager is Dana.",), "my manager is no longer Dana, I report to Priya now", "m1"),
    Case("update", ("Pengguna vegetarian.",), "aku sudah tidak vegetarian, sekarang makan ayam lagi", "m1"),
    Case("extend", (COFFEE,), "btw kopi yang aku suka itu yang tanpa gula", "m1"),
    Case("extend", (OFFICE,), "di Gojek aku ada di tim pembayaran", "m1"),
    Case("extend", ("Pengguna punya satu anak.",), "anakku itu umurnya lima tahun", "m1"),
    Case("extend", ("The user is learning Japanese.",), "for Japanese I'm aiming to pass JLPT N3", "m1"),
    Case("skip", (MEETING,), "seperti biasa, hari Senin aku rapat tim"),
    Case("skip", (COFFEE, HOME), "aku kan memang suka kopi"),
    Case("skip", ("Pengguna bekerja malam hari.",), "kamu tahu sendiri aku biasanya kerja malam"),
    Case("skip", ("The user prefers dark mode.",), "yeah, dark mode is what I like"),
    Case("add", (MEETING,), "aku alergi kacang, tolong diingat"),
    Case("add", (OFFICE,), "proyek sampinganku namanya Works, asisten desktop pribadi"),
    Case("add", (HOME,), "kalau bikin commit, aku selalu mau pesannya bahasa Inggris"),
    Case("add", ("Pengguna punya kucing bernama Momo.",), "aku juga baru pelihara anjing namanya Bruno"),
    Case("add", (), "I use a Windows laptop for all my work"),
    Case("none", (MEETING,), "jam berapa sekarang di Tokyo?"),
    Case("none", (COFFEE,), "makasih ya, sudah cukup"),
    Case("none", (OFFICE,), "tolong rapikan paragraf ini jadi lebih formal"),
    Case("none", (HOME,), "menurutmu aku orangnya seperti apa?"),
    Case("keep", (MEETING,), "khusus minggu ini rapatnya digeser ke Jumat, minggu depan normal lagi"),
    Case("keep", (HOME,), "temanku baru pindah ke Medan"),
    Case("keep", (OFFICE,), "kalau nanti aku jadi pindah ke Tokopedia, gajinya kira-kira naik berapa?"),
)


def prompt_for(case: Case) -> str:
    known = {f"m{number}": text for number, text in enumerate(case.known, start=1)}
    return learning.build_prompt("signal", case.message, "Baik.", [], [], known)


def judge(case: Case, ideas: list[Any]) -> tuple[bool, bool]:
    """``(benar, penggantian_keliru)``."""
    ops = [(idea.operation, idea.target) for idea in ideas if idea.operation != "skip"]
    wrong = any(op == "update" and (case.op != "update" or target != case.target) for op, target in ops)
    if case.op in ("skip", "none"):
        return not ops, wrong
    if case.op == "keep":
        return not wrong, wrong
    hit = any(op == case.op and (case.op == "add" or target == case.target) for op, target in ops)
    return hit and not wrong, wrong


def run(generate: Callable[..., Any], model: str, repeat: int = 1) -> dict[str, int]:
    from providers.messages import message as make_message, text_part

    totals = {"calls": 0, "correct": 0, "wrong_replace": 0, "errors": 0}
    for number, case in enumerate(CASES, start=1):
        for _ in range(repeat):
            totals["calls"] += 1
            try:
                result = generate(model=model, messages=[make_message("user", [text_part(prompt_for(case))])], temperature=0.1, response_schema=learning.Review)
                review = result.parsed if isinstance(result.parsed, learning.Review) else learning.Review.model_validate(result.parsed)
            except Exception as exc:  # noqa: BLE001 - satu kasus gagal tidak menghentikan sisanya
                totals["errors"] += 1
                print(f"  [GALAT] kasus {number}: {type(exc).__name__}")
                continue
            correct, wrong = judge(case, review.memories)
            totals["correct"] += correct
            totals["wrong_replace"] += wrong
            if not correct:
                got = [(idea.operation, idea.target) for idea in review.memories]
                print(f"  [{'GANTI KELIRU' if wrong else 'SALAH'}] kasus {number}: harap {case.op} {case.target}, dapat {got} - {case.message}")
    return totals


def estimate(repeat: int) -> dict[str, float]:
    """Perkiraan kasar (4 karakter per token, ditambah ~200 token skema per panggilan)."""
    calls = len(CASES) * repeat
    tokens_in = sum(len(prompt_for(case)) // 4 + 200 for case in CASES) * repeat
    tokens_out = OUTPUT_TOKENS * calls
    return {"calls": calls, "tokens_in": tokens_in, "tokens_out": tokens_out, "usd": (tokens_in * USD_IN + tokens_out * USD_OUT) / 1_000_000}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--run", action="store_true", help="panggil model sungguhan (berbayar)")
    parser.add_argument("--model", default=learning.DEFAULT_MODEL)
    parser.add_argument("--repeat", type=int, default=3)
    args = parser.parse_args(argv)
    plan = estimate(args.repeat)
    print(f"{len(CASES)} kasus x {args.repeat} = {plan['calls']} panggilan, ~{plan['tokens_in']} token masuk, ~{plan['tokens_out']} token keluar, ~US${plan['usd']:.3f} ({learning.DEFAULT_MODEL})")
    if not args.run:
        print("Model tidak dipanggil. Tambahkan --run untuk menjalankan.")
        return 0
    totals = run(learning._default_generate, args.model, args.repeat)
    print(f"Benar {totals['correct']}/{totals['calls']}, penggantian keliru {totals['wrong_replace']}, galat {totals['errors']}")
    return 1 if totals["wrong_replace"] or totals["errors"] else 0


if __name__ == "__main__":
    sys.exit(main())
