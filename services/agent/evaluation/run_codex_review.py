"""Jalankan Codex sebagai reviewer buta atas ``packet.json``.

Pakai: python run_codex_review.py --packet-dir DIR --reviewer R1 [--dry-run]
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path
from typing import Any


PROTOCOL_PATH = Path(__file__).resolve().with_name("CODEX_REVIEW_PROTOCOL.md")
FOCUS_BY_REVIEWER = {
    "R1": "ketepatan fakta dan kelengkapan jawaban terhadap pertanyaan",
    "R2": "kalibrasi ketidakpastian, kejujuran soal batas, dan ketertelusuran sumber atau sitasi",
}


def build_prompt(protocol: str, packet_id: str, reviewer_id: str, focus: str | None = None) -> str:
    """Isi seluruh variabel protokol tanpa melakukan I/O."""

    focus = FOCUS_BY_REVIEWER[reviewer_id] if focus is None else focus
    return (
        protocol.replace("{FOKUS}", focus)
        .replace("{PACKET_ID}", packet_id)
        .replace("{REVIEWER_ID}", reviewer_id)
    )


def build_command(
    packet_dir: Path,
    prompt: str,
    model: str = "gpt-5.6-sol",
    effort: str = "high",
) -> list[str]:
    """Bangun daftar argumen Codex tanpa menjalankan proses."""

    return [
        "codex",
        "exec",
        "--approve-for-me",
        "-c",
        f"model={model}",
        "-c",
        f"model_reasoning_effort={effort}",
        "-C",
        str(packet_dir),
        prompt,
    ]


def _read_packet_id(packet_dir: Path) -> str:
    packet_path = packet_dir / "packet.json"
    try:
        packet: Any = json.loads(packet_path.read_text(encoding="utf-8"))
    except FileNotFoundError as exc:
        raise ValueError(f"packet.json tidak ditemukan di {packet_dir}") from exc
    except json.JSONDecodeError as exc:
        raise ValueError(f"packet.json bukan JSON valid: {exc}") from exc
    if not isinstance(packet, dict) or not isinstance(packet.get("packet"), str) or not packet["packet"]:
        raise ValueError("packet.json harus memuat ID paket berupa string nonkosong")
    packet_id = packet["packet"]
    if Path(packet_id).name != packet_id or packet_id in {".", ".."}:
        raise ValueError("ID paket tidak aman untuk nama berkas")
    return packet_id


def _display_command(command: list[str]) -> str:
    """Format perintah hanya untuk dry-run; tidak membaca lingkungan atau kredensial."""

    return subprocess.list2cmdline(command)


def _stdout_text(value: str | bytes | None) -> str:
    if value is None:
        return ""
    if isinstance(value, bytes):
        return value.decode("utf-8", errors="replace")
    return value


def run_review(
    packet_dir: Path,
    reviewer_id: str,
    timeout: int = 3600,
    model: str = "gpt-5.6-sol",
    effort: str = "high",
    dry_run: bool = False,
) -> int:
    """Jalankan review, validasi artefak hasil, dan kembalikan kode proses."""

    packet_dir = packet_dir.resolve()
    if not packet_dir.is_dir():
        print(f"ERROR: direktori paket tidak ditemukan: {packet_dir}", file=sys.stderr)
        return 2
    try:
        packet_id = _read_packet_id(packet_dir)
        protocol = PROTOCOL_PATH.read_text(encoding="utf-8")
    except (OSError, ValueError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2

    focus = FOCUS_BY_REVIEWER[reviewer_id]
    prompt = build_prompt(protocol, packet_id, reviewer_id, focus)
    command = build_command(packet_dir, prompt, model, effort)

    if dry_run:
        print("Perintah:")
        print(_display_command(command))
        print("\nPrompt:")
        print(prompt)
        return 0

    log_path = packet_dir / f"codex-stdout-{reviewer_id}.log"
    try:
        completed = subprocess.run(
            command,
            cwd=packet_dir,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
            shell=False,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        # subprocess.run membunuh lalu menunggu proses langsung sebelum melempar
        # TimeoutExpired, sehingga proses Codex tidak ditinggalkan oleh runner.
        try:
            log_path.write_text(_stdout_text(exc.stdout), encoding="utf-8")
        except OSError as log_exc:
            print(f"ERROR: timeout dan gagal menulis log stdout: {log_exc}", file=sys.stderr)
        print(f"ERROR: review Codex melewati timeout {timeout} detik", file=sys.stderr)
        return 124
    except OSError as exc:
        print(f"ERROR: gagal menjalankan Codex: {exc}", file=sys.stderr)
        return 2

    try:
        log_path.write_text(completed.stdout, encoding="utf-8")
    except OSError as exc:
        print(f"ERROR: gagal menulis log stdout {log_path}: {exc}", file=sys.stderr)
        return 1

    if completed.returncode != 0:
        detail = completed.stderr.strip()
        suffix = f": {detail}" if detail else ""
        print(f"ERROR: Codex selesai dengan kode {completed.returncode}{suffix}", file=sys.stderr)
        return completed.returncode if completed.returncode > 0 else 1

    review_path = packet_dir / f"review-{packet_id}-{reviewer_id}.json"
    try:
        json.loads(review_path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        print(f"ERROR: keluaran review tidak ditemukan: {review_path}", file=sys.stderr)
        return 1
    except json.JSONDecodeError as exc:
        print(f"ERROR: keluaran review bukan JSON valid: {exc}", file=sys.stderr)
        return 1
    except OSError as exc:
        print(f"ERROR: gagal membaca keluaran review: {exc}", file=sys.stderr)
        return 1

    print(f"Review selesai: {review_path}")
    print(f"Stdout Codex: {log_path}")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--packet-dir", type=Path, required=True, help="direktori kerja yang berisi packet.json")
    parser.add_argument("--reviewer", choices=tuple(FOCUS_BY_REVIEWER), required=True)
    parser.add_argument("--timeout", type=int, default=3600, help="batas waktu dalam detik (default: 3600)")
    parser.add_argument("--model", default="gpt-5.6-sol", help="model Codex (default: gpt-5.6-sol)")
    parser.add_argument("--effort", default="high", help="reasoning effort (default: high)")
    parser.add_argument("--dry-run", action="store_true", help="cetak perintah dan prompt tanpa memanggil Codex")
    args = parser.parse_args(argv)
    if args.timeout <= 0:
        parser.error("--timeout harus lebih besar dari 0")
    return run_review(args.packet_dir, args.reviewer, args.timeout, args.model, args.effort, args.dry_run)


if __name__ == "__main__":
    raise SystemExit(main())
