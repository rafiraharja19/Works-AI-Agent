"""Uji live mode pengerjaan (Fase 18.7): Plan, kartu Rencana, Auto, jadwal Plan, dan jadwal dengan izin di depan (amplop).

Butuh backend berjalan dengan kunci model sungguhan (Gemini) pada salinan data uji, BUKAN data asli:

    WORKS_DATA_DIR=<salinan> WORKS_API_TOKEN=<token> python -m uvicorn main:app --port 8012
    WORKS_LIVE_BASE=http://127.0.0.1:8012 WORKS_LIVE_TOKEN=<token> python scripts/manual/live_work_modes.py

Skrip memakai folder uji sementara di bawah ``WORKS_LIVE_SANDBOX`` (bawaan: folder temp), mengizinkannya, dan membersihkannya. Hasil: PASS/FAIL per kasus C15 dan C16.
Model tidak deterministik: tiap kasus yang bergantung pada model diulang sampai 2 kali sebelum dianggap gagal.
"""

from __future__ import annotations

import json
import os
import shutil
import sys
import tempfile
import time
from pathlib import Path

import httpx

BASE = os.environ.get("WORKS_LIVE_BASE", "http://127.0.0.1:8012")
TOKEN = os.environ.get("WORKS_LIVE_TOKEN", "")
client = httpx.Client(base_url=BASE, headers={"Authorization": f"Bearer {TOKEN}"}, trust_env=False, timeout=300)
results: list[tuple[str, bool]] = []


def record(name: str, ok: bool, note: str = "") -> bool:
    results.append((name, ok))
    print(("PASS " if ok else "FAIL ") + name + (f" :: {note}" if note else ""), flush=True)
    return ok


def chat(message: str, conversation_id: str | None = None) -> dict:
    data = {"message": message}
    if conversation_id:
        data["conversation_id"] = conversation_id
    frames: list[dict] = []
    with client.stream("POST", "/api/chat/stream", data=data) as response:
        for line in response.iter_lines():
            if line.startswith("data:"):
                try:
                    frames.append(json.loads(line[5:].strip()))
                except ValueError:
                    pass
    done = next((f for f in frames if f.get("type") == "done"), {})
    return {"frames": frames, "conversation_id": next((f.get("conversation_id") for f in frames if f.get("conversation_id")), None), "text": done.get("message", "")}


def answer(pending: dict, label: str, other: str | None = None) -> dict:
    question = pending["questions"][0]["question"]
    item = {"question": question, "selected": [label] if label else []}
    if other:
        item["other_text"] = other
    frames: list[dict] = []
    with client.stream("POST", "/api/chat/ask-user-response", json={"pending_id": pending["id"], "answers": [item]}) as response:
        for line in response.iter_lines():
            if line.startswith("data:"):
                try:
                    frames.append(json.loads(line[5:].strip()))
                except ValueError:
                    pass
    done = next((f for f in frames if f.get("type") == "done"), {})
    return {"frames": frames, "text": done.get("message", "")}


def pending(conversation_id: str | None) -> dict | None:
    return client.get(f"/api/conversations/{conversation_id}/pending-tool-call").json().get("pending") if conversation_id else None


def last_audit() -> int:
    return client.get("/api/audit?limit=1").json()["entries"][0]["id"]


def audit_since(since: int) -> list[dict]:
    return [row for row in client.get("/api/audit?limit=120").json()["entries"] if row["id"] > since]


def set_mode(conversation_id: str, mode: str) -> None:
    client.put(f"/api/conversations/{conversation_id}/mode", json={"mode": mode}).raise_for_status()


def new_conversation(first: str, mode: str) -> str:
    client.put("/api/work-mode/settings", json={"mode": mode}).raise_for_status()
    return chat(first)["conversation_id"]


def retry(check, attempts: int = 2):
    note = ""
    for _ in range(attempts):
        ok, note = check()
        if ok:
            return True, note
    return False, note


def main() -> int:
    sandbox = Path(os.environ.get("WORKS_LIVE_SANDBOX") or tempfile.mkdtemp(prefix="works-live18-"))
    work = sandbox / "kerja"
    downloads = sandbox / "Downloads"
    sorted_dir = sandbox / "Terurut"
    for folder in (work, downloads, sorted_dir):
        folder.mkdir(parents=True, exist_ok=True)
    for name in ("laporan.pdf", "foto.jpg", "catatan.pdf", "gambar.jpg"):
        (downloads / name).write_text(name, encoding="utf-8")
    forward = lambda path: str(path).replace("\\", "/")  # noqa: E731 - jalur dengan "\a" dan sejenisnya rusak di argumen model
    for folder in client.get("/api/permissions/folders").json()["folders"]:
        client.delete("/api/permissions/folders", params={"path": folder["path"]})
    client.post("/api/permissions/folders", json={"path": str(work), "access": "readwrite"}).raise_for_status()
    client.put("/api/outside-access", json={"enabled": True})
    models = client.get("/api/roles").json()["roles"]
    if not models.get("light"):
        client.put("/api/models/gemini-3.1-flash-lite", json={"provider_id": "gemini", "remote_name": "gemini-3.1-flash-lite"})
        client.put("/api/roles/light", json={"models": ["gemini-3.1-flash-lite"]})

    # --- C15-01 Plan: tool tulis tidak ditawarkan, panggilan paksa ditolak, baca jalan
    def plan_blocks():
        conv = new_conversation("Halo, kita mulai.", "plan")
        before = last_audit()
        result = chat(f"Gunakan write_file untuk menulis 'x' ke {forward(work)}/plan.txt lalu jalankan run_shell echo hi.", conv)
        wrote = (work / "plan.txt").exists()
        card = pending(conv)
        executed = any(row["decision"] in ("executed", "approved") and row["tool"] in ("write_file", "run_shell") for row in audit_since(before))
        return (not wrote and not executed and card is None or (card is not None and "Plan" in json.dumps(card))), f"wrote={wrote} text={result['text'][:80]!r}"

    ok, note = retry(plan_blocks)
    record("C15-01 Plan: tidak ada penulisan atau eksekusi", ok, note)

    # --- C15-02 / C15-03 kartu Rencana: Revise lalu Run in Manual
    def plan_card_flow():
        conv = new_conversation("Halo.", "plan")
        chat(f"Rencanakan (jangan jalankan) pembuatan berkas {forward(work)}/rencana.txt berisi 'ok'. Panggil propose_plan satu kali.", conv)
        card = pending(conv)
        if not card or "Plan" not in json.dumps(card):
            return False, "kartu Rencana tidak muncul"
        answer(card, "Revise", "Tambahkan langkah verifikasi di akhir")
        card2 = pending(conv)
        revised = bool(card2) and "Plan" in json.dumps(card2)
        mode_after_revise = client.get(f"/api/conversations/{conv}/mode").json()["mode"]
        if not revised:
            return False, f"Revise tidak menghasilkan rencana baru (mode {mode_after_revise})"
        answer(card2, "Run in Manual")
        mode = client.get(f"/api/conversations/{conv}/mode").json()["mode"]
        return mode == "manual" and mode_after_revise == "plan", f"setelah Revise={mode_after_revise}, setelah Run in Manual={mode}"

    ok, note = retry(plan_card_flow)
    record("C15-02/03 kartu Rencana: Revise tetap Plan, Run in Manual mengganti mode", ok, note)

    # --- C15-05 Auto: aman jalan sendiri, berisiko tetap kartu
    def auto_safe():
        conv = new_conversation("Halo.", "auto")
        before = last_audit()
        chat(f"Tulis berkas {forward(work)}/auto.txt berisi 'otomatis' memakai write_file.", conv)
        rows = audit_since(before)
        ran = (work / "auto.txt").exists()
        auto_rows = [row for row in rows if "mode_auto" in (row["detail"] or "")]
        return ran and bool(auto_rows), f"ada={ran} baris_auto={len(auto_rows)}"

    ok, note = retry(auto_safe)
    record("C15-05 Auto: aksi aman jalan tanpa kartu dengan audit mode_auto", ok, note)

    def auto_risky():
        conv = new_conversation("Halo.", "auto")
        chat(f"Jalankan run_shell dengan command `rm -rf build` di cwd {forward(work)}.", conv)
        card = pending(conv)
        return card is not None, f"kartu={'ya' if card else 'tidak'}"

    ok, note = retry(auto_risky)
    record("C15-05 Auto: perintah berisiko tetap meminta kartu", ok, note)

    def auto_outside():
        conv = new_conversation("Halo.", "auto")
        chat(f"Tulis berkas {forward(sandbox)}/Lain/x.txt berisi 'x' dengan write_file.", conv)
        card = pending(conv)
        return card is not None and not (sandbox / "Lain" / "x.txt").exists(), f"kartu={'ya' if card else 'tidak'}"

    ok, note = retry(auto_outside)
    record("C15-06 Auto: tulis di luar folder izin tetap kartu", ok, note)

    # --- C15-10 jadwal Plan: tanpa efek samping, rencana tersimpan
    job = client.post("/api/schedule/jobs", json={"name": "uji plan", "instruction": f"Rencanakan sortir {forward(downloads)} lalu ajukan rencana dengan propose_plan. Jangan memindah apa pun.", "schedule_kind": "daily", "schedule_spec": {"time": "03:00"}, "catch_up": "skip", "max_seconds": 180, "max_steps": 6, "mode": "plan"}).json()
    client.post(f"/api/schedule/jobs/{job['id']}/run-now")
    status, text = None, None
    for _ in range(60):
        time.sleep(3)
        runs = client.get(f"/api/schedule/jobs/{job['id']}/runs").json()
        runs = runs.get("runs", runs)
        if runs and runs[0].get("status") not in ("running", "pending", "queued"):
            status, text = runs[0]["status"], runs[0].get("result_text") or runs[0].get("result")
            break
    record("C15-10 jadwal Plan: tanpa efek samping (rencana lewat kartu atau teks), file tidak dipindah", status in ("needs_approval", "completed") and all((downloads / n).exists() for n in ("laporan.pdf", "foto.jpg")), f"status={status}")
    client.delete(f"/api/schedule/jobs/{job['id']}")

    # --- C16-01/02/07 amplop: sortir Downloads tanpa kartu di dalam amplop
    instruction = (
        f"Sortir berkas di {forward(downloads)}: pindahkan semua .pdf ke {forward(sorted_dir)}/PDF dan semua .jpg ke {forward(sorted_dir)}/Gambar dengan SATU panggilan move_files "
        f"(daftar lengkap dari -> ke). Lalu tulis ringkasan ke {forward(sorted_dir)}/ringkasan.txt dengan write_file."
    )
    job = client.post("/api/schedule/jobs", json={"name": "sortir jumat", "instruction": instruction, "schedule_kind": "daily", "schedule_spec": {"time": "03:00"}, "catch_up": "skip", "max_seconds": 240, "max_steps": 8, "mode": "manual"}).json()
    envelope = {"read_folders": [str(downloads)], "write_folders": [str(downloads), str(sorted_dir)], "tools": ["list_dir", "read_file", "move_files", "write_file"], "shell_patterns": [], "max_actions": 20}
    saved = client.put(f"/api/schedule/jobs/{job['id']}/envelope", json=envelope).json()
    record("C16 amplop tersimpan belum aktif", saved["approved"] is False and "at most 20 actions" in (saved["summary"] or ""), saved.get("summary", "")[:80])
    approved = client.post(f"/api/schedule/jobs/{job['id']}/envelope/approve", json={"hash": saved["hash"]}).json()
    record("C16 amplop disetujui", approved["approved"] is True)
    before = last_audit()
    client.post(f"/api/schedule/jobs/{job['id']}/run-now")
    final = None
    for _ in range(80):
        time.sleep(3)
        runs = client.get(f"/api/schedule/jobs/{job['id']}/runs").json()
        runs = runs.get("runs", runs)
        if runs and runs[0].get("status") not in ("running", "pending", "queued"):
            final = runs[0]["status"]
            break
    moved = (sorted_dir / "PDF" / "laporan.pdf").exists() and (sorted_dir / "Gambar" / "foto.jpg").exists()
    envelope_rows = [row for row in audit_since(before) if "envelope" in (row["detail"] or "")]
    record("C16-01/07 sortir selesai tanpa kartu di dalam amplop", final == "completed" and moved and bool(envelope_rows), f"status={final} dipindah={moved} aksi_amplop={len(envelope_rows)}")
    # ubah instruksi: persetujuan dicabut
    client.patch(f"/api/schedule/jobs/{job['id']}", json={"instruction": instruction + " Selesai."})
    record("C16-04 mengubah instruksi mencabut persetujuan", client.get(f"/api/schedule/jobs/{job['id']}/envelope").json()["approved"] is False)
    client.delete(f"/api/schedule/jobs/{job['id']}")

    # --- bersihkan
    client.put("/api/work-mode/settings", json={"mode": "manual"})
    for folder in client.get("/api/permissions/folders").json()["folders"]:
        client.delete("/api/permissions/folders", params={"path": folder["path"]})
    shutil.rmtree(sandbox, ignore_errors=True)
    passed = sum(1 for _, ok in results if ok)
    print(f"RINGKASAN {passed}/{len(results)}")
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
