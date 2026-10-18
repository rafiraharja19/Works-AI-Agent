"""Jalankan semua review Codex yang tertunda dari `.orchestration/review-work/MANIFEST.json`.

Untuk tiap paket: dua sesi buta (R1, R2) via `run_codex_review.py`, lalu audit mekanis
via `audit_codex_review.py` (dengan key bila ada di `results/`). Sesi yang berkas
keluarannya sudah ada dilewati, sehingga aman dijalankan ulang setelah kuota habis.

Pemakaian (dari `Backend/ai/evaluation/`):
    python run_pending_reviews.py                 # semua paket di manifest
    python run_pending_reviews.py --only p5-ss    # satu tag
    python run_pending_reviews.py --calibration   # kalibrasi paket 9ee3e38d4c terhadap review manual
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

EVAL_DIR = Path(__file__).resolve().parent
ROOT = EVAL_DIR.parents[2]
WORK = ROOT / ".orchestration" / "review-work"
RESULTS = EVAL_DIR / "results"
REVIEWERS = ("R1", "R2")


def review_path(packet_dir: Path, packet: str, reviewer: str) -> Path:
    return packet_dir / f"review-{packet}-{reviewer}.json"


def run_reviewer(packet_dir: Path, packet: str, reviewer: str, timeout: int) -> int:
    if review_path(packet_dir, packet, reviewer).exists():
        print(f"[{packet}] {reviewer}: sudah ada, dilewati")
        return 0
    cmd = [sys.executable, "run_codex_review.py", "--packet-dir", str(packet_dir), "--reviewer", reviewer, "--timeout", str(timeout)]
    print(f"[{packet}] {reviewer}: mulai")
    code = subprocess.run(cmd, cwd=EVAL_DIR, stdin=subprocess.DEVNULL).returncode
    print(f"[{packet}] {reviewer}: selesai kode {code}")
    return code


def audit(packet_dir: Path, packet: str, key: Path | None, references: list[Path]) -> int:
    reviews = [review_path(packet_dir, packet, r) for r in REVIEWERS if review_path(packet_dir, packet, r).exists()]
    if not reviews:
        return 1
    cmd = [sys.executable, "audit_codex_review.py", "--packet", str(packet_dir / "packet.json"), "--out", str(packet_dir / "audit.md"), "--json-out", str(packet_dir / "audit.json")]
    for r in reviews:
        cmd += ["--review", str(r)]
    for ref in references:
        cmd += ["--reference", str(ref)]
    if key and key.exists():
        cmd += ["--key", str(key)]
    return subprocess.run(cmd, cwd=EVAL_DIR, stdin=subprocess.DEVNULL).returncode


def process(tag: str, packet: str, timeout: int, key: Path | None, references: list[Path]) -> dict[str, int]:
    packet_dir = WORK / packet
    with ThreadPoolExecutor(max_workers=2) as pool:
        codes = list(pool.map(lambda r: run_reviewer(packet_dir, packet, r, timeout), REVIEWERS))
    return {"tag": tag, "packet": packet, "reviewers": codes, "audit": audit(packet_dir, packet, key, references)}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--only", action="append", help="tag di manifest (boleh diulang)")
    parser.add_argument("--timeout", type=int, default=3300)
    parser.add_argument("--calibration", action="store_true", help="kalibrasi paket 9ee3e38d4c vs review manual Codex")
    args = parser.parse_args(argv)

    results: list[dict[str, int]] = []
    if args.calibration:
        refs = [RESULTS / "review-9ee3e38d4c-Reviewer_Codex_1.json", RESULTS / "review-9ee3e38d4c-Reviewer_Codex_2.json"]
        results.append(process("calibration", "9ee3e38d4c", args.timeout, RESULTS / "human-review-phase99-web-key.json", refs))
    else:
        manifest = json.loads((WORK / "MANIFEST.json").read_text(encoding="utf-8"))
        for tag, info in manifest.items():
            if args.only and tag not in args.only:
                continue
            key = RESULTS / f"human-review-{tag}-key.json"
            results.append(process(tag, info["packet"], args.timeout, key, []))
    print(json.dumps(results, indent=1))
    return 0 if all(r["audit"] == 0 and not any(r["reviewers"]) for r in results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
