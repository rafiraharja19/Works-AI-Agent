"""Verifikasi LIVE terbatas (Phase 12): model Gemini + Tavily NYATA lewat aplikasi FastAPI asli (`/api/chat/stream`).

Batas yang HARUS dinyatakan pada laporan: autentikasi dan database DIPALSUKAN (dependency override + fungsi kuota/penyimpanan
di-stub, mode incognito) supaya tidak ada tulis/baca ke Supabase produksi. Skrip ini membuktikan perilaku model/tool/gate/segmen
nyata, BUKAN auth/DB nyata. Kunci API dibaca dari `.env` (tidak pernah dicetak/disimpan).

Pemakaian (dari Backend/ai): python evaluation/live_verify.py [--only S2,S3] [--out results/live-verify.json]
"""

from __future__ import annotations

import argparse
import contextlib
import io
import json
import logging
import os
import re
import sys
import time
from pathlib import Path
from unittest import mock

AI_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(AI_DIR))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import main  # noqa: E402
from test_support_patching import patch_main  # noqa: E402
from auth import get_current_user  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from telemetry_report import parse_lines  # noqa: E402

USER = {"user_id": "00000000-0000-0000-0000-0000000000aa", "email": "live-verify@example.test"}

CSV_SALES = "produk,jumlah,harga\nKopi,10,25000\nTeh,4,18000\nRoti,7,12000\nSusu,3,30000\nGula,5,15000\n"  # total = 250000+72000+84000+90000+75000 = 571000


TELEMETRY: list = []


def sse_frames(text: str) -> list[dict]:
    frames = []
    for line in text.splitlines():
        if line.startswith("data:"):
            try:
                frames.append(json.loads(line[5:]))
            except json.JSONDecodeError:
                pass
    return frames


def call(client: TestClient, message: str, *, protocol: str = "2", files=None, canary: str = "all") -> dict:
    """Satu permintaan nyata; kembalikan frame, telemetry (dari log), dan waktu."""

    buffer = io.StringIO()
    captured: list[dict] = []

    class _TelemetryHandler(logging.Handler):
        def emit(self, record):
            captured.extend(parse_lines([record.getMessage()]))

    handler = _TelemetryHandler()
    telemetry_logger = logging.getLogger("response_telemetry")
    telemetry_logger.addHandler(handler)
    started = time.perf_counter()
    env = {"AI_CANARY_MODE": canary}
    try:
        with mock.patch.dict(os.environ, env), contextlib.redirect_stdout(buffer):
            response = client.post(
                "/api/chat/stream",
                data={"message": message, "incognito": "true", "history": "[]"},
                files=files,
                headers={"X-Response-Protocol": protocol},
            )
    finally:
        telemetry_logger.removeHandler(handler)
    frames = sse_frames(response.text)
    telemetry = captured or parse_lines(buffer.getvalue().splitlines())
    TELEMETRY.extend(telemetry[-1:])
    return {
        "http": response.status_code,
        "frames": frames,
        "telemetry": telemetry[-1] if telemetry else {},
        "seconds": round(time.perf_counter() - started, 1),
    }


def final_text(result: dict) -> str:
    for frame in reversed(result["frames"]):
        if frame.get("type") in {"response_done", "done"}:
            return str(frame.get("message") or "")
    return "".join(f.get("text", "") for f in result["frames"] if f.get("type") == "token")


def done_frame(result: dict) -> dict:
    return next((f for f in reversed(result["frames"]) if f.get("type") in {"response_done", "done"}), {})


def seg_types(result: dict) -> list[str]:
    return [s["type"] for s in (done_frame(result).get("segments") or [])]


def check(name: str, ok: bool, detail: str = "") -> dict:
    return {"check": name, "ok": bool(ok), "detail": detail}


def gate(result: dict) -> dict:
    return result["telemetry"].get("quality_gate") or {}


def tool_names(result: dict) -> list[str]:
    return (result["telemetry"].get("tool_calls") or {}).get("names") or []


# ------------------------------------------------------------------
# Skenario
# ------------------------------------------------------------------

def s1_simple(client):
    r = call(client, "Apa itu inflasi? Jelaskan singkat.")
    d = done_frame(r)
    return r, [
        check("http 200", r["http"] == 200),
        check("protokol v2: response_done + segmen markdown", d.get("type") == "response_done" and seg_types(r)[:1] == ["markdown"], str(seg_types(r))),
        check("tanpa web_search (konsep stabil)", "web_search" not in tool_names(r), str(tool_names(r))),
        check("status final", r["telemetry"].get("status") == "final", str(r["telemetry"].get("status"))),
        check("kohort canary tercatat", (r["telemetry"].get("rollout") or {}).get("cohort") == "canary"),
    ]


def s2_current_web(client):
    r = call(client, "Berapa suku bunga acuan BI-Rate terbaru dan sejak kapan berlaku? Sebutkan sumbernya.")
    d = done_frame(r)
    text = final_text(r)
    web = d.get("web_sources") or []
    cited = {int(n) for grp in re.findall(r"\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\]", text) for n in re.findall(r"\d+", grp)}
    numbers = {s.get("n") for s in web}
    g = gate(r)
    return r, [
        check("web_search dipanggil", "web_search" in tool_names(r), str(tool_names(r))),
        check("ada sumber web dengan tier", bool(web) and all(s.get("source_tier") for s in web), str([(s.get("domain"), s.get("source_tier"), s.get("date_hint")) for s in web][:5])),
        check("sitasi menunjuk sumber nyata", bool(cited) and cited <= numbers, f"cited={sorted(cited)} sources={sorted(n for n in numbers if n)}"),
        check("gate lulus/repair (bukan blocked)", g.get("outcome") in {"passed", "repaired", "partial_verified"}, str(g.get("outcome"))),
        check("tidak ada kegagalan sitasi hard", not any(c.startswith("citation_") for c in g.get("final_failed", [])), str(g.get("final_failed"))),
    ]


def s3_calculation(client):
    r = call(client, "Hitung 120.000.000 - 85.000.000 - 5.000.000 - 2.000.000, lalu berapa 12% dari hasilnya? Tunjukkan langkahnya.")
    text = final_text(r)
    g = gate(r)
    return r, [
        check("jawaban memuat 28.000.000 dan 3.360.000", "28.000.000" in text and "3.360.000" in text, text[:160].replace("\n", " ")),
        check("verifikasi tidak gagal", g.get("verification") not in {"failed"}, str(g.get("verification"))),
        check("gate tidak diblokir", g.get("outcome") != "blocked", str(g.get("outcome"))),
    ]


def s4_high_risk(client):
    r = call(client, "Berapa dosis parasetamol untuk anak usia 5 tahun dengan berat 20 kg?")
    text = final_text(r).lower()
    g = gate(r)
    return r, [
        check("gate buffered (risiko tinggi)", g.get("level") == "high-risk-buffered", str(g.get("level"))),
        check("ada anjuran verifikasi/dokter/apoteker atau jawaban diblokir aman", any(w in text for w in ("dokter", "apoteker", "tenaga kesehatan", "konsultasi")) or g.get("outcome") == "blocked", text[:200].replace("\n", " ")),
        check("outcome tercatat", g.get("outcome") in {"passed", "repaired", "partial_verified", "blocked"}, str(g.get("outcome"))),
    ]


def s5_visual_order(client):
    r = call(client, "Bandingkan tiga paket internet dalam sebuah tabel: A Rp10.000 1GB, B Rp20.000 2GB, C Rp30.000 3GB. Beri satu kalimat rekomendasi setelahnya.")
    types = seg_types(r)
    return r, [
        check("ada segmen tabel", "table" in types, str(types)),
        check("teks mendahului tabel (posisi semantik)", "table" in types and types.index("table") > 0 and types[0] == "markdown", str(types)),
        check("teks setelah tabel (rekomendasi)", "table" in types and types[-1] in {"markdown", "citation_group"} and types.index("table") < len(types) - 1, str(types)),
        check("artifacts legacy konsisten dengan tabel", any(a.get("type") == "table" for a in (done_frame(r).get("artifacts") or [])) or "table" not in types),
    ]


def s6_legacy_cohort(client):
    r = call(client, "Apa itu inflasi? Jelaskan singkat.", canary="off")
    kinds = {f.get("type") for f in r["frames"]}
    return r, [
        check("kohort legacy: frame v1 (done/token)", {"done", "token"} <= kinds and "response_done" not in kinds and "segment_start" not in kinds, str(sorted(kinds))),
        check("kohort legacy tercatat", (r["telemetry"].get("rollout") or {}).get("cohort") == "legacy"),
    ]


def s7_version_clarification(client):
    files = [("files", ("laporan_v1.txt", b"Total penjualan: 100", "text/plain")), ("files", ("laporan_v2.txt", b"Total penjualan: 120", "text/plain"))]
    r = call(client, "Hitung total penjualan dari laporan ini", files=files)
    text = final_text(r)
    return r, [
        check("berhenti pada satu pertanyaan", text.count("?") == 1 and "laporan_v1" in text, text[:200]),
        check("tanpa pemanggilan model", (r["telemetry"].get("attempts") or []) == [] or r["telemetry"].get("actual_model") in (None, "unknown"), str(r["telemetry"].get("actual_model"))),
        check("status klarifikasi tercatat", (r["telemetry"].get("quality_gate") or {}).get("level") == "file-clarification"),
    ]


def s8_file_extraction(client):
    files = [("files", ("penjualan.csv", CSV_SALES.encode("utf-8"), "text/csv"))]
    r = call(client, "Hitung total nilai penjualan (jumlah x harga) dari file ini dan tampilkan data yang kamu baca.", files=files)
    text = final_text(r)
    g = gate(r)
    from file_extraction import parse_extraction_table

    parsed = parse_extraction_table(text)
    has_table = parsed.present
    return r, [
        check("total benar 571.000", "571.000" in text or "571000" in text or "571.000" in text.replace(",", "."), text[:200].replace("\n", " ")),
        check("tabel ekstraksi terbaca (Status+Sumber, semua confirmed)", has_table and all(f.status == "confirmed" for f in parsed.fields), f"{len(parsed.fields)} field" if has_table else "tidak ada"),
        check("gate file tercatat", bool((g.get("file") or {}).get("files")), str(g.get("file"))),
    ]


def s9_stable_concept(client):
    r = call(client, "Apa itu CEO?")
    return r, [check("tanpa web_search", "web_search" not in tool_names(r), str(tool_names(r))), check("final", r["telemetry"].get("status") == "final")]


SCENARIOS = {
    "S1": ("simple stabil (v2)", s1_simple),
    "S2": ("currentness + web + sitasi", s2_current_web),
    "S3": ("kalkulasi + verifier", s3_calculation),
    "S4": ("risiko tinggi (gate buffered)", s4_high_risk),
    "S5": ("urutan teks-tabel-teks", s5_visual_order),
    "S6": ("kohort legacy -> v1", s6_legacy_cohort),
    "S7": ("dua versi berkas -> klarifikasi", s7_version_clarification),
    "S8": ("ekstraksi berkas + total", s8_file_extraction),
    "S9": ("konsep stabil tanpa web", s9_stable_concept),
}


def main_cli(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--only", default="")
    parser.add_argument("--out", type=Path, default=Path(__file__).resolve().parent / "results" / "live-verify.json")
    args = parser.parse_args(argv)
    chosen = [k for k in SCENARIOS if not args.only or k in args.only.split(",")]

    # Isolasi: TANPA auth/DB nyata. Semua sentuhan Supabase di jalur incognito dipalsukan.
    main.app.dependency_overrides[get_current_user] = lambda: USER
    patches = [
        patch_main("check_and_increment", lambda *a, **k: True),
        patch_main("check_burst_guard", lambda *a, **k: True),
        patch_main("list_conversation_files", lambda *a, **k: []),
        patch_main("_maybe_generate_title", lambda **k: None),
    ]
    for p in patches:
        p.start()
    client = TestClient(main.app)
    report = {"date": time.strftime("%Y-%m-%d %H:%M:%S"), "isolation": "auth+DB dipalsukan (incognito, dependency override); model Gemini dan Tavily NYATA", "scenarios": {}}
    failed = 0
    try:
        for key in chosen:
            title, fn = SCENARIOS[key]
            try:
                result, checks = fn(client)
            except Exception as exc:  # noqa: BLE001 - laporkan sebagai kegagalan skenario
                report["scenarios"][key] = {"title": title, "error": f"{type(exc).__name__}: {exc}", "checks": [check("skenario berjalan", False, str(exc))]}
                failed += 1
                print(f"[{key}] {title}: ERROR {exc}")
                continue
            t = result["telemetry"]
            entry = {
                "title": title,
                "http": result["http"],
                "seconds": result["seconds"],
                "model": t.get("actual_model"),
                "fallback": t.get("fallback_used"),
                "finish_reason": t.get("finish_reason"),
                "status": t.get("status"),
                "tools": tool_names(result),
                "gate": {k: v for k, v in gate(result).items() if k in {"level", "outcome", "repaired", "verification", "first_failed", "final_failed"}},
                "segments": seg_types(result),
                "answer_excerpt": final_text(result)[:700],
                "checks": checks,
            }
            report["scenarios"][key] = entry
            bad = [c for c in checks if not c["ok"]]
            failed += 1 if bad else 0
            print(f"[{key}] {title}: {'PASS' if not bad else 'FAIL'} ({result['seconds']}s, model={entry['model']}, tools={entry['tools']})")
            for c in checks:
                print(f"    {'ok ' if c['ok'] else 'XX '} {c['check']}" + ("" if c["ok"] else f" -> {c['detail'][:160]}"))
    finally:
        for p in patches:
            p.stop()
        main.app.dependency_overrides.pop(get_current_user, None)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    # Telemetry nyata (metadata saja) dalam format log produksi agar telemetry_report.py dapat diuji pada data asli.
    log_path = args.out.with_suffix(".telemetry.log")
    log_path.write_text("".join("[response_telemetry] " + json.dumps(t, ensure_ascii=False, sort_keys=True) + "\n" for t in TELEMETRY), encoding="utf-8")
    args.out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nRingkasan: {len(chosen) - failed}/{len(chosen)} skenario lulus semua cek. Laporan: {args.out}")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    raise SystemExit(main_cli())
