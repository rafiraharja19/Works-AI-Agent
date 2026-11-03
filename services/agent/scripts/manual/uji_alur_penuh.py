"""Alur penuh dengan penyedia AI SUNGGUHAN pada data SEMENTARA (audit 14b.B3, 2026-11-04). Memakai kunci Gemini milik pemilik (izin eksplisit pemilik).

Pakai:  .venv/Scripts/python.exe -I scripts/manual/uji_alur_penuh.py --key-db <salinan works.db yang memuat tabel secrets> [--keep]

Yang dilakukan:
1. Membuat folder data SEMENTARA yang segar, lalu menyalin HANYA baris rahasia `gemini_api_key` (ciphertext; kunci master tetap di Credential Manager)
   dari salinan DB. Rahasia lain (Telegram, dll.) TIDAK disalin supaya kanal nyata tidak menyala. Berkas sumber dibuka read-only.
2. Menjalankan backend di 127.0.0.1 dengan token acak, lalu menjalankan skenario HTTP nyata (beberapa permintaan AI kecil, token dan biaya sangat kecil).
3. Memeriksa kontrak 14b.B3: pemakaian per pesan, final_status (done / stopped), /context, chapter, side chat bertab, pengaturan UI.
   Pemakaian per pesan diperiksa dua kali: langsung di DB sementara ([DB]) dan lewat payload API ([API]).
Tidak pernah mencetak nilai rahasia. Folder sementara dihapus kecuali `--keep`. Jangan diarahkan ke folder data aplikasi nyata.
"""

import argparse
import json
import os
import secrets as pysecrets
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import requests

AGENT_DIR = Path(__file__).resolve().parents[2]
PORT = int(os.environ.get("UJI_PORT", "8765"))
BASE = f"http://127.0.0.1:{PORT}"
USAGE_KEYS = ("input_tokens", "output_tokens", "cost_usd", "duration_ms", "final_status")
results: list[tuple[str, bool, str]] = []


def check(label: str, ok: bool, detail: str = "") -> None:
    results.append((label, bool(ok), detail))
    print(f"[{'LULUS' if ok else 'GAGAL'}] {label}" + (f": {detail}" if detail else ""), flush=True)


def seed_key(work: Path, key_db: str) -> None:
    source = sqlite3.connect(f"file:{key_db}?mode=ro", uri=True)
    row = source.execute("SELECT name, ciphertext, last4 FROM secrets WHERE name = 'gemini_api_key'").fetchone()
    source.close()
    if row is None:
        raise SystemExit("salinan DB tidak memuat gemini_api_key")
    sys.path.insert(0, str(AGENT_DIR))
    os.environ["WORKS_DATA_DIR"] = str(work)
    from store import db  # noqa: PLC0415

    assert Path(db.db_path()).resolve().parent == work.resolve()
    connection = db.connection()
    now = db.now_iso()
    connection.execute("INSERT OR REPLACE INTO secrets (name, ciphertext, last4, created_at, updated_at) VALUES (?, ?, ?, ?, ?)", (*row, now, now))
    connection.commit()
    import secret_store  # noqa: PLC0415

    check("kunci Gemini tersalin dan terdekripsi di data sementara", bool(secret_store.get("gemini_api_key")))
    db.close()


def stored_usage(work: Path) -> list[dict]:
    """Baris pesan asisten langsung dari DB sementara (read-only): membuktikan kolom B3g tersimpan, terlepas dari isi payload API."""
    connection = sqlite3.connect(f"file:{work / 'works.db'}?mode=ro", uri=True)
    connection.row_factory = sqlite3.Row
    try:
        sql = "SELECT id, input_tokens, output_tokens, cost_usd, duration_ms, final_status, error_code, length(content) AS chars FROM messages WHERE role = 'assistant' ORDER BY created_at"
        return [dict(row) for row in connection.execute(sql).fetchall()]
    finally:
        connection.close()


def stream(headers: dict, message: str, conversation_id: str | None = None, stop_after_tokens: int = 0) -> dict:
    data = {"message": message, "incognito": "false", "user_name": "Penguji"}
    if conversation_id:
        data["conversation_id"] = conversation_id
    frames: list[dict] = []
    started = time.time()
    with requests.post(f"{BASE}/api/chat/stream", data=data, headers=headers, stream=True, timeout=(10, 120)) as response:
        task_id = response.headers.get("X-Task-Id")
        tokens = 0
        for line in response.iter_lines(decode_unicode=True):
            if not line or not line.startswith("data:"):
                continue
            frame = json.loads(line[5:])
            frames.append(frame)
            if frame.get("type") in ("token", "text_delta", "segment_delta"):
                tokens += 1
                if stop_after_tokens and tokens >= stop_after_tokens and task_id:
                    requests.post(f"{BASE}/api/tasks/{task_id}/stop", headers=headers, timeout=15)
                    stop_after_tokens = 0
            if frame.get("type") in ("done", "error", "response_done", "response_error"):
                break
    conv = next((f.get("conversation_id") for f in frames if f.get("conversation_id")), conversation_id)
    return {"frames": frames, "task_id": task_id, "conversation_id": conv, "seconds": time.time() - started}


def path_of(headers: dict, conversation_id: str) -> dict:
    return requests.get(f"{BASE}/api/conversations/{conversation_id}/active-path", headers=headers, timeout=15).json()


def last_assistant(body: dict) -> dict:
    return next((m for m in reversed(body["messages"]) if m.get("role") == "assistant"), {})


def run(headers: dict, work: Path) -> None:
    # 1) Giliran nyata kecil -> pemakaian per pesan (B3g)
    first = stream(headers, "Balas hanya dengan satu kata: oke")
    conversation_id = first["conversation_id"]
    done = next((f for f in first["frames"] if f.get("type") in ("done", "response_done")), None)
    check("giliran AI nyata selesai", bool(done and conversation_id), f"{first['seconds']:.1f} dtk, {len(first['frames'])} frame")
    time.sleep(1.5)
    bot = last_assistant(path_of(headers, conversation_id))
    stored = stored_usage(work)
    row = stored[-1] if stored else {}
    detail = json.dumps({key: row.get(key) for key in USAGE_KEYS})
    check("[DB] kolom pemakaian tersimpan: token > 0, cost_usd, duration_ms, final_status=done",
          (row.get("input_tokens") or 0) > 0 and (row.get("output_tokens") or 0) > 0 and row.get("cost_usd") is not None and (row.get("duration_ms") or 0) > 0 and row.get("final_status") == "done", detail)
    present = [key for key in USAGE_KEYS if key in bot]
    check("[API] payload active-path membawa kolom pemakaian", len(present) == len(USAGE_KEYS), "kunci di payload: " + (",".join(present) or "tidak ada"))

    # 2) /context (B3a)
    ctx = requests.get(f"{BASE}/api/conversations/{conversation_id}/context", headers=headers, timeout=15).json()
    check("/context -> used_tokens > 0, limit_tokens, model", (ctx.get("used_tokens") or 0) > 0 and ctx.get("limit_tokens") is not None and bool(ctx.get("model")), json.dumps(ctx))

    # 3) chapter (B3c)
    mid = bot.get("id")
    put = requests.put(f"{BASE}/api/messages/{mid}/chapter", json={"title": "Bab uji"}, headers=headers, timeout=15)
    again = path_of(headers, conversation_id)
    check("chapter dibuat dan muncul di payload jalur aktif", put.status_code in (200, 201) and any(c.get("title") == "Bab uji" for c in again.get("chapters", [])), f"PUT {put.status_code}")
    removed = requests.delete(f"{BASE}/api/messages/{mid}/chapter", headers=headers, timeout=15)
    check("chapter dihapus", removed.status_code in (200, 204) and not path_of(headers, conversation_id).get("chapters"), f"DELETE {removed.status_code}")

    # 4) side chat bertab (B3b)
    made = [requests.post(f"{BASE}/api/conversations/{conversation_id}/side-chats", json={"anchor_message_id": mid}, headers=headers, timeout=15) for _ in range(2)]
    tabs = requests.get(f"{BASE}/api/conversations/{conversation_id}/side-chats", headers=headers, timeout=15).json().get("side_chats", [])
    check("dua side chat tab dibuat dan berurutan", all(r.status_code == 201 for r in made) and len(tabs) == 2, f"POST {[r.status_code for r in made]}, daftar={len(tabs)}")

    # 5) pengaturan UI (B3d)
    patched = requests.put(f"{BASE}/api/ui-settings", json={"developer_mode": True}, headers=headers, timeout=15)
    got = requests.get(f"{BASE}/api/ui-settings", headers=headers, timeout=15)
    check("pengaturan UI: developer_mode tersimpan, tool_activity_view bawaan collapsed", got.ok and got.json().get("developer_mode") is True and got.json().get("tool_activity_view") == "collapsed", f"PUT {patched.status_code} GET {got.status_code}")

    # 6) Stop di tengah giliran -> final_status stopped (B3g/B4e)
    stream(headers, "Tulis esai panjang sekitar 800 kata tentang sejarah komputer.", conversation_id, stop_after_tokens=5)
    time.sleep(3)
    stored_after = stored_usage(work)
    stopped = stored_after[-1] if len(stored_after) > 1 else {}
    check("[DB] giliran dihentikan -> final_status stopped dan teks parsial tersimpan", stopped.get("final_status") == "stopped" and (stopped.get("chars") or 0) > 0,
          json.dumps({key: stopped.get(key) for key in ("final_status", "error_code", "chars")}))
    last = last_assistant(path_of(headers, conversation_id))
    check("[API] payload giliran dihentikan membawa final_status", last.get("final_status") == "stopped", f"final_status di payload={last.get('final_status')}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--key-db", required=True)
    parser.add_argument("--keep", action="store_true")
    args = parser.parse_args()

    work = Path(tempfile.mkdtemp(prefix="alur-penuh-"))
    server = None
    try:
        seed_key(work, args.key_db)
        token = pysecrets.token_hex(24)
        env = {**os.environ, "WORKS_DATA_DIR": str(work), "WORKS_API_TOKEN": token, "PORT": str(PORT)}
        server = subprocess.Popen([sys.executable, "main.py"], cwd=str(AGENT_DIR), env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        headers = {"Authorization": f"Bearer {token}"}
        for _ in range(60):
            try:
                if requests.get(f"{BASE}/health", timeout=2).status_code == 200:
                    break
            except requests.RequestException:
                time.sleep(1)
        else:
            check("backend siap", False, "tidak merespons /health dalam 60 dtk")
            return 1
        check("backend siap pada data sementara", True)
        run(headers, work)
    finally:
        if server is not None:
            server.terminate()
            try:
                server.wait(timeout=15)
            except subprocess.TimeoutExpired:
                server.kill()
        if not args.keep:
            shutil.rmtree(work, ignore_errors=True)
    failed = [label for label, ok, _ in results if not ok]
    print("HASIL:", "LULUS" if not failed else f"GAGAL ({len(failed)}): " + "; ".join(failed))
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
