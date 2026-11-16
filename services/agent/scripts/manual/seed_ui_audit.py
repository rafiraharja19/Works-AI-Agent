"""Seed data uji untuk sapuan UI (Fase 14b.T): percakapan per kanal, 10 varian kartu pertanyaan/izin, widget ekstrem, 300 pesan, catatan Explain dan server MCP palsu.

Hanya untuk folder data SEMENTARA. ``--data-dir`` wajib; jalur di bawah folder data aplikasi nyata (``%APPDATA%\\Works``) ditolak. Idempoten: baris yang sudah ada
(dicocokkan lewat judul) dilewati.

    .venv/Scripts/python.exe -I scripts/manual/seed_ui_audit.py --data-dir <folder sementara>
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

_AGENT_DIR = Path(__file__).resolve().parents[2]
_FAKE_MCP = Path(__file__).resolve().with_name("fake_mcp_server.py")
_MCP_ID = "fake-workspace"
_REPO_ROOT = Path(__file__).resolve().parents[4]
DEMO = "[Demo] "  # penanda semua data demo; idempoten lewat judul/isi berawalan ini

# Judul awalan tiap kelompok; sapuan memilih percakapan dari awalan ini.
PREFIX_ASK = "AskUser · "
PREFIX_WIDGET = "Widget · "
PREFIX_AUDIT = "Audit · "
TITLE_I9 = "I9 · repro crash"
TITLE_EXPLAIN = "I9 · Explain tanpa kartu"  # catatan Explain tanpa kartu tertunda: gutter hanya tampil bila area gulir punya tinggi
TITLE_LONG = "Perf · 300 pesan"
TITLE_ACTIVITY = "Activity · 12 tool campuran"
TITLE_SIDECHAT = "Side chat · 3 tab"
PREFIX_GERBANG = "Gerbang · "  # data tambahan gerbang mockup (11.1c)


def refuse_real_data_dir(path: Path) -> None:
    """Tolak folder data aplikasi nyata (dan semua isinya), apa pun cara menuliskannya."""
    target = path.resolve()
    protected = []
    for name in ("APPDATA", "LOCALAPPDATA"):
        base = os.environ.get(name)
        if base:
            protected.append((Path(base) / "Works").resolve())
    protected.append((Path.home() / "AppData" / "Roaming" / "Works").resolve())
    for real in protected:
        if target == real or real in target.parents:
            raise SystemExit(f"menolak: {target} berada di folder data aplikasi nyata ({real})")
    if target == _REPO_ROOT or _REPO_ROOT in target.parents:
        raise SystemExit(f"menolak: {target} berada di dalam repo ({_REPO_ROOT})")


ASCII = """Here is the flow:

```text
+---------+      +----------+      +---------+
| Client  | ---> | Gateway  | ===> | Service |
+---------+      +----------+      +---------+
     |                                  ^
     +----------- retry <- -------------+
```
"""

MERMAID = """Deployment pipeline:

```mermaid
flowchart LR
  A[Commit] --> B{Tests pass?}
  B -- yes --> C[Build installer]
  B -- no --> D[Fix]
  D --> A
  C --> E[Publish R2]
```
"""

CODE = '''import os

root_dir = r"C:\\Users\\user\\OneDrive\\TUGAS KULIAH\\Catatan"
results = []
for dirpath, dirnames, filenames in os.walk(root_dir):
    for f in filenames:
        if f.lower().endswith('.txt'):
            full_path = os.path.join(dirpath, f)
            stat = os.stat(full_path)
            results.append({
                'path': full_path,
                'name': f,
                'dir': dirpath,
                'ctime': stat.st_ctime,
                'mtime': stat.st_mtime
            })
print(results)
'''

APPROVAL_OPTS = [  # bentuk nyata (approval_card.py): id approve / approve_session / deny, label Inggris ringkas tanpa deskripsi
    {"id": "approve", "label": "Allow once", "tone": "primary"},
    {"id": "approve_session", "label": "Allow for this chat"},
    {"id": "deny", "label": "Deny", "tone": "danger"},
]
LONG_OPT = "Opsi dengan label yang sangat panjang sekali untuk menguji pemotongan baris dan tinggi tombol pilihan di kartu " * 2

def _approval(question, tool, target, detail, summary):
    """Kartu izin berbentuk nyata (K2): ``kind``, ``tool``, ``target``, ``expires_at`` (1 jam), ``detail``, id opsi baku."""
    return [{"question": question, "header": "Permission", "multiSelect": False, "options": APPROVAL_OPTS, "kind": "approval", "reason": summary, "tool": tool, "target": target,
             "expires_at": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat(), "detail": detail}]


SHELL_LONG = "git log --since=2026-01-01 --pretty=format:%H|%an|%ad|%s --date=iso && " * 12
DIFF_A = "--- a/a.txt\n+++ b/a.txt\n@@ -1,4 +1,5 @@\n baris satu\n-baris dua lama\n+baris dua baru yang jauh lebih panjang dari sebelumnya untuk menguji pembungkusan baris diff\n baris tiga\n+baris empat tambahan\n baris lima\n"

# 10 varian kartu; satu pending per percakapan.
ASK_VARIANTS = {
    "persetujuan kode": _approval("Run Python code in an isolated container", "execute_code", "python:3.12-slim", {"type": "code", "text": CODE}, "Image: python:3.12-slim · no network · 512m memory · 120 s limit"),
    "persetujuan shell panjang": _approval("Run command", "run_shell", SHELL_LONG, {"type": "command", "text": SHELL_LONG}, "Run a shell command"),
    "persetujuan path panjang": [{
        "question": "Izinkan agent melakukan ini?\nUbah 1 file\n\nC:\\Users\\user\\OneDrive\\TUGAS KULIAH\\Semester 7\\Catatan Kuliah Lengkap\\" + "SubFolderSangatPanjang\\" * 6 + "berkas.txt",
        "header": "Persetujuan", "multiSelect": False, "options": APPROVAL_OPTS}],
    "persetujuan diff": _approval("Edit file a.txt", "edit_file", "a.txt", {"type": "diff", "text": DIFF_A}, "Update a.txt"),
    "pilihan tunggal": [{
        "question": "Mau pakai pendekatan yang mana untuk migrasi database?", "header": "Pendekatan", "multiSelect": False,
        "options": [{"label": "Migrasi bertahap", "description": "Aman, tetapi butuh beberapa rilis."},
                    {"label": "Sekali jalan", "description": "Cepat, risikonya lebih besar.", "preview": "Langkah 1: backup\nLangkah 2: migrasi\nLangkah 3: verifikasi"},
                    {"label": LONG_OPT, "description": "Deskripsi " * 40}]}],
    "pilihan ganda": [{
        "question": "Fitur mana yang ingin diaktifkan?", "header": "Fitur", "multiSelect": True,
        "options": [{"label": "Cache", "description": "Mempercepat."}, {"label": "Log detail", "description": "Lebih banyak data."},
                    {"label": "Telemetri", "description": "Anonim."}, {"label": "Notifikasi", "description": "Desktop."}]}],
    "ranking": [{
        "question": "Urutkan prioritas fitur ini dari yang paling penting.", "header": "Prioritas", "multiSelect": False, "rank": True,
        "options": [{"label": "Kecepatan", "description": "a"}, {"label": "Keamanan", "description": "b"},
                    {"label": "Biaya", "description": "c"}, {"label": "Kemudahan", "description": "d"}]}],
    "teks bebas": [{
        "question": "Siapa nama proyeknya?", "header": "Nama", "multiSelect": False, "input_type": "text", "options": []}],
    "multi-langkah": [
        {"question": "Langkah 1: bahasa?", "header": "Bahasa", "multiSelect": False,
         "options": [{"label": "Python", "description": ""}, {"label": "TypeScript", "description": ""}]},
        {"question": "Langkah 2: framework?", "header": "Framework", "multiSelect": True,
         "options": [{"label": "FastAPI", "description": ""}, {"label": "Flask", "description": ""}]},
        {"question": "Langkah 3: tanggal rilis?", "header": "Tanggal", "multiSelect": False, "input_type": "date", "options": []}],
    "Plan panjang": [{
        "question": "Rencana:\n" + "\n".join(f"{i}. Langkah nomor {i}: ubah berkas src/modul_{i}.py dan jalankan tes terkait lalu verifikasi hasilnya" for i in range(1, 41)),
        "header": "Plan", "multiSelect": False,
        "options": [{"label": "Setujui", "description": ""}, {"label": "Setujui, mode Auto", "description": ""},
                    {"label": "Ubah rencana", "description": ""}, {"label": "Tolak", "description": ""}]}],
}

LONG = "Kata-kata-sangat-panjang-tanpa-spasi-untuk-menguji-pembungkusan-" * 4
URL = "https://example.com/" + "segmen-path-yang-panjang/" * 12 + "berkas.html?q=" + "x" * 80
CODE_LONG = "```python\n" + "result = some_function_with_a_very_long_name(argument_one, argument_two, argument_three, argument_four, argument_five, argument_six)\n" * 3 + "def f():\n    return 1\n```"
SVG = "data:image/svg+xml;utf8," + "%3Csvg xmlns='http://www.w3.org/2000/svg' width='1600' height='400'%3E%3Crect width='1600' height='400' fill='%23336699'/%3E%3Ctext x='50' y='200' font-size='80' fill='white'%3EBanner sangat lebar 1600x400%3C/text%3E%3C/svg%3E"
SVG_TALL = "data:image/svg+xml;utf8," + "%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='1600'%3E%3Crect width='400' height='1600' fill='%23993366'/%3E%3C/svg%3E"
APP_OK = "<html><body style='font-family:sans-serif;padding:16px'><h2>Kalkulator mini</h2><input id=a value=2> + <input id=b value=3> <button onclick=\"document.getElementById('r').textContent=(+a.value)+(+b.value)\">Hitung</button><p id=r></p></body></html>"
APP_TALL = "<html><body style='margin:0'><div style='height:1800px;background:linear-gradient(#cde,#edc);padding:16px'>Konten setinggi 1800px</div></body></html>"
APP_ERR = "<html><body><script>throw new Error('boom dari plugin')</script><p>Plugin dengan galat skrip</p></body></html>"
APP_WIDE = "<html><body><div style='width:2400px;background:#fed;padding:8px'>Lebar tetap 2400px</div></body></html>"

SEED_FILE_PATH = "ai-generated/seed-berkas/00000000-0000-4000-8000-000000000078.md"  # berkas nyatanya ditulis seed() di folder files
SEED_FILE_TEXT = "# Laporan CI\n\n" + "Semua 42 tes lulus; PR terbuka.\n" * 60

# (judul, pertanyaan, jawaban, artifacts)
WIDGETS = {
    "W1 Data": ("Tampilkan data", "Berikut datanya:\n\n| Kolom |\n|---|\n| a |", [
        {"type": "table", "title": "Tabel lebar " + LONG[:40], "columns": [f"Kolom {i} dengan judul panjang" for i in range(14)], "rows": [[f"nilai {r}-{c} " + ("panjang " * (3 if c % 3 == 0 else 0)) for c in range(14)] for r in range(25)]},
        {"type": "table", "title": "Tabel kosong", "columns": ["A", "B"], "rows": []},
        {"type": "chart", "chart_kind": "bar", "categories": [f"Kategori {i}" for i in range(18)], "series": [{"name": "Seri A dengan nama panjang sekali", "values": list(range(1, 19))}, {"name": "B", "values": list(range(18, 0, -1))}]},
        {"type": "chart", "chart_kind": "pie", "categories": ["a", "b", "c"], "series": [{"name": "s", "values": [1, 0, 0]}]},
        {"type": "kpi-card", "items": [{"label": "Pendapatan bulanan total " + LONG[:30], "value": "Rp 12.345.678.901.234", "change": "+123,45% dari bulan lalu yang sangat panjang", "trend": "up"}, {"label": "Churn", "value": "3%", "trend": "down"}, {"label": "NPS", "value": "42"}]},
        {"type": "progress", "items": [{"label": "Selesai", "value": 100, "caption": "ok"}, {"label": "Nol", "value": 0}, {"label": "Lebih", "value": 140}, {"label": LONG[:60], "value": 55, "caption": LONG[:80]}]},
        {"type": "status", "items": [{"label": "Langkah 1", "status": "completed", "detail": "ok"}, {"label": "Langkah 2 " + LONG[:50], "status": "failed", "detail": LONG}, {"label": "Langkah 3", "status": "active"}, {"label": "Langkah 4", "status": "pending"}]},
        {"type": "comparison-card", "items": [{"name": "Opsi A " + LONG[:30], "url": URL, "attributes": [{"label": "Harga", "value": "Rp 1"}, {"label": "Fitur", "value": LONG}]}, {"name": "Opsi B", "attributes": [{"label": "Harga", "value": "Rp 2"}]}, {"name": "C", "attributes": []}]},
    ]),
    "W2 Belajar": ("Buat kuis dan resep", "Silakan:", [
        {"type": "quiz", "title": "Kuis " + LONG[:40], "description": "Deskripsi " * 30, "questions": [
            {"id": "q1", "prompt": "Pertanyaan panjang? " * 12, "options": [{"id": "a", "text": "Opsi A " + LONG[:50], "rationale": "r " * 40}, {"id": "b", "text": "B"}, {"id": "c", "text": "C"}], "correct_option_id": "a", "explanation": "Penjelasan " * 40, "hint": "petunjuk"},
            {"id": "q2", "prompt": "Dua?", "options": [{"id": "a", "text": "x"}, {"id": "b", "text": "y"}], "correct_option_id": "b", "explanation": "e"}]},
        {"type": "recipe", "description": "Resep " * 30, "ingredients": [{"name": f"Bahan {i} " + LONG[:20], "amount": "100 g"} for i in range(24)], "steps": [{"title": f"Langkah {i}", "content": "Isi langkah " * 25} for i in range(8)], "notes": "Catatan " * 40},
        {"type": "options-card", "options": [{"title": "Opsi 1 " + LONG[:40], "description": "Deskripsi " * 25, "bullets": ["poin " * 15] * 6}, {"title": "Opsi 2", "description": "d", "bullets": []}]},
        {"type": "featured-card", "title": "Judul " + LONG, "subtitle": "Sub", "url": URL, "description": "Deskripsi " * 80},
    ]),
    "W8 Berkas": ("Tulis laporan CI", "Laporan sudah kutulis:", [
        {"type": "file", "name": "ci-report.md", "size": len(SEED_FILE_TEXT.encode()), "mime_type": "text/markdown", "storage_path": SEED_FILE_PATH},
    ]),
    "W3 Media": ("Tampilkan gambar", "Berikut gambar:", [
        {"type": "image", "title": "Banner lebar " + "x" * 80, "url": SVG, "alt": "banner"},
        {"type": "image", "title": "Poster tinggi", "url": SVG_TALL, "alt": "poster"},
        {"type": "image", "title": "Gambar rusak", "url": "https://invalid.example.invalid/tidak-ada.png", "alt": "rusak"},
        {"type": "audio", "title": "Audio tanpa sumber", "url": ""},
    ]),
    "W4 Kode dan diagram": ("Tulis kode", "Contoh kode:\n\n" + CODE_LONG + "\n\nDan baris tanpa spasi: `" + LONG + "` serta tautan " + URL + "\n\n```\n" + ("kolom1 kolom2 kolom3 " * 20) + "\n```", [
        {"type": "document", "title": "Dokumen " + LONG[:30], "content": "# Judul\n\n" + "Paragraf panjang. " * 100 + "\n\n```js\n" + "const x = 1; " * 40 + "\n```"},
    ]),
    "W5 Web-app": ("Buat aplikasi", "Ini aplikasinya:", [
        {"type": "web-app", "title": "Kalkulator mini", "content": APP_OK},
        {"type": "web-app", "title": "Tinggi 1800", "content": APP_TALL},
        {"type": "web-app", "title": "Galat skrip", "content": APP_ERR},
        {"type": "web-app", "title": "Lebar 2400", "content": APP_WIDE},
        {"type": "web-app", "title": "Panel", "content": APP_OK, "display_hint": "panel"},
    ]),
    "W6 Markdown": ("Markdown ekstrem", "# H1 judul sangat panjang " + LONG + "\n\n## H2\n\n- a\n  - b\n    - c\n      - d\n        - e\n          - f\n\n> kutipan\n\n1. satu\n2. dua\n\n| a | b | c | d | e | f | g | h | i | j | k | l |\n|---|---|---|---|---|---|---|---|---|---|---|---|\n| " + " | ".join(["isi sel yang cukup panjang"] * 12) + " |\n\n" + URL + "\n\n" + "Teks " * 600, []),
    "W7 Aksi dan kalkulasi": ("Hitung energi dan catat tugas", "Energi kinetik:\n\n```calc\n" + json.dumps({"variables": [{"id": "m", "symbol": "m", "label": "Massa", "value": 2, "unit": "kg", "units": [{"symbol": "g", "factor": 0.001}, {"symbol": "lb", "factor": 0.45359237}]}, {"id": "v", "symbol": "v", "label": "Kecepatan", "value": 3, "unit": "m/s"}, {"id": "ek", "symbol": "Ek", "label": "Energi kinetik", "unit": "J"}], "equations": [{"id": "e1", "target": "ek", "expr": "0.5*m*v^2", "latex": r"@{ek} = \frac{1}{2}\,@{m}\,@{v}^{2}"}]}) + "\n```\n\n[[calc:e1]]", [
        {"type": "action", "operations": [{"id": "op1", "kind": "create", "summary": "Beli susu", "payload": {"title": "Beli susu", "detail": "Dua liter"}}]},
    ]),
}

# (judul, pertanyaan, jawaban); kanal tampil lewat judul sampai 14b.B1 menambah ``origin_channel``.
CHANNEL_CONVERSATIONS = [
    (None, "halo dari Telegram", "Halo! Ada yang bisa saya bantu?"),
    (None, "pesan dari WhatsApp", "Siap, saya catat."),
    (None, "email: ringkas laporan", "Berikut ringkasannya."),
]
DIAGRAM_CONVERSATIONS = [
    (PREFIX_AUDIT + "ASCII diagram", "Draw the request flow as ASCII", ASCII),
    (PREFIX_AUDIT + "Mermaid diagram", "Show the release pipeline as a diagram", MERMAID),
]

I9_CODE = "```python\n" + "\n".join(f"result_{i} = some_function_with_a_very_long_name(argument_one, argument_two, argument_three, argument_four, argument_five, argument_six, argument_seven)" for i in range(6)) + "\n```"
I9_ANSWER = (
    "Berikut cara membaca semua berkas teks di folder catatan.\n\n"
    "Pertama, kita jalan dengan os.walk untuk menelusuri folder dan subfolder satu per satu.\n\n" + I9_CODE + "\n\n"
    "Terakhir, hasilnya dikumpulkan dalam daftar kamus berisi path, nama, dan waktu ubah.\n\n"
    "Catatan penutup: pastikan jalur folder benar sebelum menjalankan kode ini."
)
I9_NOTES = [
    {"id": "n1", "block_index": 0, "anchor_quote": "Berikut cara membaca semua berkas teks", "kind": "reason", "title": "Kenapa os.walk", "body": "os.walk menelusuri pohon folder tanpa rekursi manual."},
    {"id": "n2", "block_index": 1, "anchor_quote": "Pertama, kita jalan dengan os.walk", "kind": "context", "title": "Subfolder ikut", "body": "Semua subfolder ikut ditelusuri." * 4},
    {"id": "n3", "block_index": 2, "anchor_quote": "result_0 = some_function_with_a_very_long_name", "kind": "code_breakdown", "title": "Pecah kode", "body": "Tiap baris memanggil fungsi dengan tujuh argumen." * 6},
    {"id": "n4", "block_index": 3, "anchor_quote": "Terakhir, hasilnya dikumpulkan dalam daftar", "kind": "fun_fact", "title": "Fakta", "body": "ctime di Windows adalah waktu pembuatan, bukan perubahan."},
]


def _pending_state(user_id: str, text: str, questions: list) -> dict:
    return {
        "tool_name": "ask_user_question",
        "contents": [{"role": "user", "parts": [{"text": text}]},
                     {"role": "model", "parts": [{"function_call": {"name": "ask_user_question", "args": {"questions": questions}}}]}],
        "model": "gemini-3.1-flash-lite", "system_instruction": "uji", "ask_round": 0,
        "tree_parent_id": user_id, "tree_expected_leaf_id": user_id,
    }


def seed(data_dir: Path) -> dict[str, int]:
    """Isi ``data_dir`` dan kembalikan jumlah baris baru per kelompok. Membuka DB hanya di ``data_dir``."""
    data_dir = Path(data_dir)
    refuse_real_data_dir(data_dir)
    data_dir.mkdir(parents=True, exist_ok=True)
    os.environ["WORKS_DATA_DIR"] = str(data_dir.resolve())
    os.environ.pop("WORKS_DB_PATH", None)
    if str(_AGENT_DIR) not in sys.path:
        sys.path.insert(0, str(_AGENT_DIR))

    from pending_tool_calls import save_pending_tool_call
    from store import db
    from store import mcp as mcp_store
    from store import remote

    db.reset()
    if Path(db.db_path()).resolve().parent != data_dir.resolve():
        raise SystemExit(f"menolak: DB berada di {db.db_path()}, bukan di {data_dir}")

    made = {"channel": 0, "diagram": 0, "ask": 0, "widget": 0, "long": 0, "i9": 0, "explain": 0, "activity": 0, "sidechat": 0, "mcp": 0, "catalog": 0}
    exists = lambda title: bool(db.rows("SELECT id FROM conversations WHERE title = ?", (title,)))  # noqa: E731

    def chat(title, question, answer, artifacts=None):
        conv = db.insert("conversations", {"title": title} if title else {})
        user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": question})
        row = {"conversation_id": conv["id"], "role": "assistant", "content": answer, "parent_id": user["id"]}
        if artifacts:
            row["artifacts"] = json.dumps(artifacts)
        asst = db.insert("messages", row)
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (asst["id"], conv["id"]))
        return conv, user, asst

    if not db.rows("SELECT id FROM messages WHERE content = ?", (CHANNEL_CONVERSATIONS[0][1],)):
        for index, (title, question, answer) in enumerate(CHANNEL_CONVERSATIONS):
            conv, _, _ = chat(title, question, answer)
            if index == 0:
                remote.set_chat_conversation(900001, conv["id"])  # peta Telegram: bahan isi ulang ``origin_channel`` di B1a
            made["channel"] += 1
    for title, question, answer in DIAGRAM_CONVERSATIONS:
        if not exists(title):
            chat(title, question, answer)
            made["diagram"] += 1

    for name, questions in ASK_VARIANTS.items():
        title = PREFIX_ASK + name
        if exists(title):
            continue
        conv = db.insert("conversations", {"title": title})
        user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "uji kartu"})
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (user["id"], conv["id"]))
        save_pending_tool_call(conv["id"], "ask_user_question", _pending_state(user["id"], "uji kartu", questions), questions=questions)
        made["ask"] += 1

    seed_file = db.files_dir() / SEED_FILE_PATH
    seed_file.parent.mkdir(parents=True, exist_ok=True)
    seed_file.write_text(SEED_FILE_TEXT, encoding="utf-8", newline="")
    for key, (question, answer, artifacts) in WIDGETS.items():
        title = PREFIX_WIDGET + key
        if not exists(title):
            chat(title, question, answer, artifacts)
            made["widget"] += 1

    if not exists(TITLE_LONG):
        conv = db.insert("conversations", {"title": TITLE_LONG})
        parent = None
        for i in range(150):
            user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": f"Pertanyaan nomor {i}: " + "teks " * (5 + i % 40), **({"parent_id": parent} if parent else {})})
            body = f"Jawaban nomor {i}.\n\n" + ("Paragraf penjelasan yang cukup panjang untuk menguji render. " * (3 + i % 8)) + "\n\n- butir satu\n- butir dua\n\n```python\nprint(%d)\n```" % i
            parent = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": body, "parent_id": user["id"]})["id"]
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (parent, conv["id"]))
        made["long"] += 1

    if not exists(TITLE_I9):
        conv = db.insert("conversations", {"title": TITLE_I9})
        u1 = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Bagaimana membaca semua file txt di folder Catatan?"})
        a1 = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": I9_ANSWER, "parent_id": u1["id"]})
        u2 = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Jalankan kodenya", "parent_id": a1["id"]})
        db.insert("message_explain_notes", {"message_id": a1["id"], "notes": json.dumps(I9_NOTES)})
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (u2["id"], conv["id"]))
        questions = ASK_VARIANTS["persetujuan kode"]
        save_pending_tool_call(conv["id"], "ask_user_question", _pending_state(u2["id"], "Jalankan kodenya", questions), questions=questions)
        made["i9"] += 1

    if not exists(TITLE_EXPLAIN):
        conv, _, asst = chat(TITLE_EXPLAIN, "Bagaimana membaca semua file txt di folder Catatan?", I9_ANSWER)
        db.insert("message_explain_notes", {"message_id": asst["id"], "notes": json.dumps(I9_NOTES)})
        made["explain"] += 1

    if not exists(TITLE_ACTIVITY):
        # Frame ``tool_activity`` (B4a) belum ada; giliran 12 tool diisi di 14b.B4a/9b. Sampai itu percakapan ini hanya wadah skenario ``activity-stream``.
        chat(TITLE_ACTIVITY, "Perbaiki tes yang gagal lalu ringkas hasilnya", "Sudah saya perbaiki dan semua tes lulus.")
        made["activity"] += 1

    if not exists(TITLE_SIDECHAT):
        # 14b.10c: percakapan dengan 3 tab side chat berisi (konteks beku di jawaban terakhir) untuk skenario ``side-chat-open``.
        import side_chat

        conv, _, asst = chat(TITLE_SIDECHAT, "Jelaskan perbedaan SQLite dan PostgreSQL", "SQLite tertanam dan tanpa server; PostgreSQL berjalan sebagai server dengan banyak koneksi.")
        for tab_title, question, answer in (
            ("Apa itu WAL?", "Apa itu WAL di SQLite?", "WAL (write-ahead log) menulis perubahan ke berkas log dahulu sehingga pembaca tidak memblokir penulis."),
            ("Kapan memilih PostgreSQL", "Kapan sebaiknya memilih PostgreSQL?", "Pilih PostgreSQL bila butuh banyak penulis bersamaan, ekstensi, atau replikasi."),
            ("Contoh indeks", "Beri contoh indeks parsial", "CREATE INDEX idx_aktif ON pengguna (email) WHERE aktif;"),
        ):
            side_chat.create_tab(conv["id"], asst["id"], [{"role": "user", "content": question, "created_at": db.now_iso()}, {"role": "assistant", "content": answer, "created_at": db.now_iso()}], tab_title)
        made["sidechat"] += 1

    if mcp_store.get(_MCP_ID) is None:
        mcp_store.add_server(_MCP_ID, "stdio", command=sys.executable, args=["-I", str(_FAKE_MCP)], trust="read",
                             env_refs={"GOOGLE_OAUTH_CLIENT_ID": "secret:google_oauth_client_id", "GOOGLE_OAUTH_CLIENT_SECRET": "secret:google_oauth_client_secret"})
        mcp_store.set_status(_MCP_ID, "approved")
        made["mcp"] += 1
    made["catalog"] = _seed_catalog(data_dir)
    return made


CATALOG_TOTAL = 143  # N14b-9 / audit P3.2: jumlah item halaman Catalog saat audit; bawaan (curated.json) + folder manifes seed


def _seed_catalog(data_dir: Path) -> int:
    """Isi sisa item (``CATALOG_TOTAL`` dikurangi bawaan) lewat folder manifes pemilik di sebelah ``data_dir`` (di luar data Works). Deterministik; mengembalikan jumlah item baru."""
    import hashlib

    import catalog_feed
    import curated_catalog

    folder = data_dir.resolve().parent / f"{data_dir.name}-catalog"
    folder.mkdir(parents=True, exist_ok=True)
    if catalog_feed.folder() != folder.resolve():
        catalog_feed.set_folder(str(folder))
    target = folder / "seed-catalog.json"
    if target.exists():
        return 0
    tiers, licenses, windows = (1, 2, 3), ("MIT", "Apache-2.0", "BSD-3-Clause", "ISC"), ("ok", "needs_bins", "unsupported")
    items = []
    for n in range(CATALOG_TOTAL - len(curated_catalog.load())):
        digest = hashlib.sha256(f"seed-catalog-{n}".encode()).hexdigest()
        items.append({
            "id": f"seed-catalog-{n + 1:03d}", "kind": "skill", "repo": f"https://github.com/seed-owner/seed-skills-{n % 7}", "path": f"skills/item-{n + 1:03d}",
            "commit_sha": digest[:40], "tree_hash": digest, "license": licenses[n % 4], "tier": tiers[n % 3], "windows": windows[n % 3],
            "requires": {"bins": ["git", "python"][: n % 3], "env": [], "os": []}, "install_hints": {"git": "winget install Git.Git"} if n % 3 else {},
            "api_hosts": ["api.example.com"] if n % 4 == 0 else [],
            "summary": f"Skill seed {n + 1}: " + "ringkasan panjang untuk menguji baris katalog yang meluap " * (1 + n % 4),
            "suggested_profiles": [],
        })
    target.write_text(json.dumps({"version": 1, "items": items}, indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    return len(items)


DEMO_GALERI = DEMO + "Galeri activity"
DEMO_SIDE = DEMO + "Side chat dan chapters"
DEMO_DIFF = "--- a/src/parser.ts\n+++ b/src/parser.ts\n@@ -22,1 +22,4 @@\n-  return parseISO(value)\n+  return parseISO(value, {\n+    in: tz(\"UTC\"),\n+  })"
DEMO_MEMORIES = (("Jalankan tes sebelum push.", "procedure"), ("Pakai UTC untuk semua tanggal di tes.", "preference"), ("Pemilik menyukai jawaban singkat berbahasa Indonesia.", "fact"))
DEMO_PLAIN = (DEMO + "Percakapan biasa", DEMO + "Berbintang", DEMO + "Diarsipkan")  # bintang dan arsip diterapkan lewat HTTP (demo-data.mjs)
DEMO_CHANNELS = ((DEMO + "Dari WhatsApp", "whatsapp", "pesan dari WhatsApp", "Siap, saya catat."), (DEMO + "Dari Telegram", "telegram", "halo dari Telegram", "Halo! Ada yang bisa saya bantu?"))

DEMO_SOURCES = DEMO + "Jawaban dengan 5 sumber"
DEMO_GIT = DEMO + "Folder git (2 branch, 1 worktree)"
DEMO_SUBAGENT = DEMO + "Subagen selesai dan berjalan"
DEMO_ASK = DEMO + "Pertanyaan tertunda"
DEMO_PERMISSION = DEMO + "Izin tertunda"
DEMO_EXPIRED = DEMO + "Izin kedaluwarsa"
DEMO_RUNNING_MARK = "[Demo] Telusuri changelog date-fns"  # instruksi run subagen yang berjalan (disisipkan setelah backend menyala)
DEMO_WAITING_MARK = "[Demo] Tulis ringkasan dari temuan peneliti"  # 11.1l: run subagen ``waiting`` yang menunggu run di atas
DEMO_WEB = (  # (judul, domain, tier, cuplikan)
    ("Handling UTC in date-fns", "date-fns.org", "official", "parseISO membaca offset dari string; gunakan opsi in untuk memaksa zona."),
    ("parseISO ignores local offset", "github.com", "credible", "Isu terbuka: parseISO mengabaikan offset lokal pada tanggal tanpa zona."),
    ("Working with timezones in JavaScript", "developer.mozilla.org", "official", "Date menyimpan waktu UTC; format tergantung zona sistem."),
    ("Why tests fail only in CI", "stackoverflow.com", "credible", "Zona waktu runner CI berbeda dari mesin lokal; pin TZ=UTC."),
    ("Date handling pitfalls", "blog.example.com", "other", "Ringkasan jebakan umum saat memakai tanggal tanpa zona."),
)


def _activity(call_id, kind, name, summary, target, status="ok", **extra):
    return {"id": call_id, "name": name, "kind": kind, "summary": summary, "input_summary": "{}", "target": target, "status": status, "duration_ms": 900, **extra}


# (pertanyaan, jawaban, tool_activity, kolom pesan tambahan, berkas checkpoint: ((jalur relatif, isi lama atau None, isi baru), ...) atau None)
DEMO_TURNS = [
    ("Cek status git", "Tidak ada perubahan.", [_activity("c1", "shell", "run_shell", "Run command git status", "git status", exit_code=0, result_preview="On branch main\nnothing to commit")], {}, None),
    ("Jalankan tes parser", "Satu tes gagal.", [
        _activity("c1", "shell", "run_shell", "Run command npm test", "npm test -- parser", "error", exit_code=1, error_code="exit_nonzero", duration_ms=6100,
                  result_preview="FAIL src/parser.test.ts\n  x parses 2026-11-01T08:00 in UTC\nTests: 1 failed, 41 passed")], {}, None),
    ("Cek status dua kali", "Bersih.", [_activity("c1", "shell", "run_shell", "Run command git status", "git status", exit_code=0, result_preview="clean"),
                                       _activity("c2", "shell", "run_shell", "Run command git status", "git status", exit_code=0, result_preview="clean")], {}, None),
    ("Baca parser", "Saya sudah membaca parser.", [_activity("r1", "read", "read_file", "Read src/parser.ts", "src/parser.ts", result_preview="lines 1-80")], {}, None),
    ("Perbaiki parser agar memakai UTC", "Parser sekarang memakai UTC.", [
        _activity("e1", "edit", "edit", "Edit src/parser.ts", "src/parser.ts", stats={"lines_added": 4, "lines_removed": 1}, result_preview=DEMO_DIFF),
        _activity("w1", "write", "write_file", "Write src/new.ts", "src/new.ts", stats={"lines_added": 1, "lines_removed": 0}, result_preview="Wrote 1 line")], {},
     (("src/parser.ts", "export const parse = (v) => parseISO(v);\n", 'export const parse = (v) => parseISO(v, { in: tz("UTC") });\n'), ("src/new.ts", None, "export const utc = true;\n"))),
    ("Cari dokumentasi parseISO", "Ketemu dokumentasinya.", [_activity("s1", "search", "web_search", "Search the web", "parseISO timezone UTC", duration_ms=1800,
                                                                      result_preview="1. parseISO ignores local offset - github.com\n2. Handling UTC in tests - date-fns.org")], {}, None),
    ("Buka PR untuk perbaikan ini", "PR terbuka.", [_activity("g1", "mcp", "mcp_call", "Call github.create_pull_request", "create_pull_request", server="GitHub",
                                                              input_summary='{"title":"Fix UTC parsing","base":"main"}', result_preview="works#163 - Fix UTC parsing")], {}, None),
    ("Apa preferensi tes saya?", "Saya ingat preferensi Anda.", [_activity("m1", "search", "memory_search", "Search memories", "preferensi tes",
                                                                           result_preview=json.dumps({"memories": [{"content": "Jalankan tes sebelum push"}, {"content": "Pakai UTC"}]}))], {}, None),
    ("Hapus folder build", "Folder build dihapus.", [_activity("a1", "shell", "run_shell", "Run command rm -rf dist", "rm -rf dist", exit_code=0, approval={"decision": "allow_once", "answered_at": 1762300000000}, result_preview="")], {}, None),
    ("Jalankan e2e penuh", "Saya mulai menjalankan e2e, tetapi ", [_activity("c1", "shell", "run_shell", "Run command npm run e2e", "npm run e2e", "cancelled", duration_ms=None)], {"final_status": "stopped"}, None),
]


def _git(cwd: Path, *args: str) -> None:
    subprocess.run(["git", "-c", "user.name=Demo", "-c", "user.email=demo@works.invalid", "-c", "commit.gpgsign=false", *args], cwd=cwd, check=True, capture_output=True)


def _demo_git_repo(root: Path) -> Path:
    """Repo git sementara di ``root`` (di luar repo Works): 3 branch lokal (main + 2), 1 worktree, 1 berkas belum di-commit."""
    root.mkdir(parents=True, exist_ok=True)
    _git(root, "init", "-q", "-b", "main")
    (root / "README.md").write_text("# Demo\n", encoding="utf-8", newline="\n")
    _git(root, "add", "README.md")
    _git(root, "commit", "-q", "-m", "Awal")
    _git(root, "branch", "feature/demo-ui")
    _git(root, "branch", "fix/demo-parser")
    _git(root, "worktree", "add", "-q", str(root.parent / (root.name + "-wt")), "feature/demo-ui")
    (root / "catatan.txt").write_text("belum di-commit\n", encoding="utf-8", newline="\n")
    return root


def seed_demo(data_dir: Path) -> dict[str, int]:
    """Data demo ber-awalan ``[Demo] `` di ``data_dir`` (idempoten). Mode demo WAJIB lewat ``WORKS_DATA_DIR`` yang sama dengan ``data_dir``, di luar folder nyata dan repo.

    Bintang, arsip, dan goal diterapkan ``apps/desktop/test/demo-data.mjs`` lewat API HTTP. Jawaban izin (G4c, ``approval``) ada di giliran "Hapus folder build"."""
    data_dir = Path(data_dir)
    refuse_real_data_dir(data_dir)
    env = os.environ.get("WORKS_DATA_DIR")
    if not env:
        raise SystemExit("menolak: WORKS_DATA_DIR belum di-set (mode demo wajib menunjuk folder data eksplisit)")
    refuse_real_data_dir(Path(env))
    if Path(env).resolve() != data_dir.resolve():
        raise SystemExit(f"menolak: WORKS_DATA_DIR ({env}) berbeda dari --data-dir ({data_dir})")
    data_dir.mkdir(parents=True, exist_ok=True)
    os.environ.pop("WORKS_DB_PATH", None)
    if str(_AGENT_DIR) not in sys.path:
        sys.path.insert(0, str(_AGENT_DIR))

    import agent_memory
    import side_chat
    from pending_tool_calls import save_pending_tool_call
    from store import chapters as chapters_store
    from store import checkpoints, db

    db.reset()
    if Path(db.db_path()).resolve().parent != data_dir.resolve():
        raise SystemExit(f"menolak: DB berada di {db.db_path()}, bukan di {data_dir}")
    made = {"plain": 0, "channel": 0, "sidechat": 0, "chapter": 0, "galeri": 0, "checkpoint": 0, "memory": 0, "sources": 0, "git": 0, "subagent": 0, "pending": 0}
    exists = lambda title: bool(db.rows("SELECT id FROM conversations WHERE title = ?", (title,)))  # noqa: E731

    def chain(conv, turns):
        """Rantai giliran (pengguna -> asisten); ``turns`` = (pertanyaan, jawaban, kolom tambahan). Mengembalikan id pesan asisten."""
        parent, assistants = None, []
        for question, answer, extra in turns:
            user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": question, **({"parent_id": parent} if parent else {})})
            asst = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": answer, "parent_id": user["id"], **extra})
            parent = asst["id"]
            assistants.append(parent)
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (parent, conv["id"]))
        return assistants

    for title in DEMO_PLAIN:
        if not exists(title):
            chain(db.insert("conversations", {"title": title}), [(f"Halo ({title})", "Halo! Ini percakapan contoh.", {})])
            made["plain"] += 1
    db.execute("UPDATE conversations SET pinned = 1 WHERE title = ?", (DEMO + "Berbintang",))  # Starred di sidebar (tanpa HTTP)
    for title, channel, question, answer in DEMO_CHANNELS:
        if not exists(title):
            chain(db.insert("conversations", {"title": title, "origin_channel": channel}), [(question, answer, {})])
            made["channel"] += 1

    if not exists(DEMO_SIDE):
        conv = db.insert("conversations", {"title": DEMO_SIDE})
        first, second = chain(conv, [("Jelaskan SQLite dan PostgreSQL", "SQLite tertanam dan tanpa server; PostgreSQL berjalan sebagai server.", {}), ("Mana yang cocok untuk aplikasi desktop?", "SQLite: satu berkas, tanpa layanan terpisah.", {})])
        for title, message_id in (("Pengantar database", first), ("Pilihan untuk desktop", second)):
            if chapters_store.put(message_id, title):
                made["chapter"] += 1
        for tab_title, question, answer in (("Apa itu WAL?", "Apa itu WAL di SQLite?", "WAL menulis perubahan ke log dahulu sehingga pembaca tidak memblokir penulis."), ("Contoh indeks", "Beri contoh indeks parsial", "CREATE INDEX idx_aktif ON pengguna (email) WHERE aktif;")):
            side_chat.create_tab(conv["id"], second, [{"role": "user", "content": question, "created_at": db.now_iso()}, {"role": "assistant", "content": answer, "created_at": db.now_iso()}], tab_title)
        made["sidechat"] += 1

    if not exists(DEMO_GALERI):
        conv = db.insert("conversations", {"title": DEMO_GALERI})
        workspace = data_dir / "demo-workspace"
        ids = chain(conv, [(q, a, {"tool_activity": activity, **extra}) for q, a, activity, extra, _ in DEMO_TURNS])
        for index, (_, _, _, _, files) in enumerate(DEMO_TURNS):
            if not files:
                continue
            for rel, old, _new in files:  # kondisi awal: berkas lama ada di disk (berkas baru belum ada) sebelum snapshot
                target = workspace / rel
                target.parent.mkdir(parents=True, exist_ok=True)
                if old is not None:
                    target.write_text(old, encoding="utf-8", newline="\n")
            checkpoints.snapshot([workspace / rel for rel, _, _ in files], tool="write_file", conversation_id=conv["id"], task_id=f"demo-task-{ids[index][:8]}")
            for rel, _old, new in files:
                (workspace / rel).write_text(new, encoding="utf-8", newline="\n")
            made["checkpoint"] += len(files)
        made["galeri"] += 1

    if not exists(DEMO_SOURCES):
        web = [{"title": t, "url": f"https://{d}/demo/{i}", "domain": d, "snippet": snip, "favicon": "", "n": i, "source_tier": tier, "retrieved_at": db.now_iso()} for i, (t, d, tier, snip) in enumerate(DEMO_WEB, 1)]
        answer = "Parser gagal karena zona waktu runner berbeda [1][2]. Date menyimpan UTC [3]; pin TZ=UTC di CI [4]. Ringkasan jebakan umum ada di [5]."
        chain(db.insert("conversations", {"title": DEMO_SOURCES}), [("Kenapa tes tanggal gagal di CI?", answer, {"web_sources": json.dumps(web)})])
        made["sources"] += 1

    if not exists(DEMO_GIT):
        repo = _demo_git_repo(data_dir / "demo-repo")
        conv = db.insert("conversations", {"title": DEMO_GIT, "work_folder": str(repo)})
        chain(conv, [("Cek branch yang ada", "Ada dua branch selain main, satu di worktree terpisah.", {})])
        made["git"] += 1

    if not exists(DEMO_SUBAGENT):
        from store import subagents as subagent_store

        conv = db.insert("conversations", {"title": DEMO_SUBAGENT})
        chain(conv, [("Riset dua library tanggal secara paralel", "Dua subagen sudah selesai; satu lagi berjalan.", {})])
        run = subagent_store.create_run(None, conv["id"], {"id": "peneliti", "name": "Peneliti"}, "Bandingkan date-fns dan dayjs untuk zona waktu", "demo", ["web_search"])
        subagent_store.add_event(run["id"], {"id": "s1", "name": "web_search", "kind": "search", "summary": "Search the web", "target": "date-fns dayjs timezone", "status": "ok"})
        subagent_store.finish_run(run["id"], "completed", "date-fns: zona lewat opsi `in`; dayjs: butuh plugin utc/timezone.", tokens=1840)
        made["subagent"] += 1

    def pending(title, text, questions):
        conv = db.insert("conversations", {"title": title})
        user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": text})
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (user["id"], conv["id"]))
        save_pending_tool_call(conv["id"], "ask_user_question", _pending_state(user["id"], text, questions), questions=questions)
        made["pending"] += 1

    approval = lambda target, expires: [{"question": "Izinkan agent melakukan ini?\nJalankan perintah shell\n\n" + target, "header": "Persetujuan", "multiSelect": False, "options": APPROVAL_OPTS, "kind": "approval", "reason": "Jalankan perintah shell", "tool": "run_shell", "target": target, "expires_at": expires, "detail": {"type": "command", "text": target}}]  # noqa: E731
    if not exists(DEMO_ASK):
        pending(DEMO_ASK, "Bantu pilih database", [{"question": "Database mana yang ingin dipakai?", "header": "Database", "multiSelect": False, "options": [{"label": "SQLite", "description": "Satu berkas, tanpa server."}, {"label": "PostgreSQL", "description": "Server terpisah, banyak koneksi."}]}])
    if not exists(DEMO_PERMISSION):
        pending(DEMO_PERMISSION, "Push perbaikan ke remote", approval("git push origin feature/demo-ui", (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()))  # kedaluwarsa 1 jam setelah seed; --reset mengisi ulang
    if not exists(DEMO_EXPIRED):
        pending(DEMO_EXPIRED, "Hapus cache lama", approval("rm -rf .cache", "2026-01-01T00:00:00+00:00"))

    for content, kind in DEMO_MEMORIES:
        text = DEMO + content
        if not db.rows("SELECT id FROM agent_memories WHERE content = ?", (text,)):
            agent_memory.add(text, kind, importance=3, source="user", embed=False)  # embed=False: tanpa panggilan jaringan/model
            made["memory"] += 1
    return made


def seed_demo_running(data_dir: Path) -> dict[str, int]:
    """Satu run subagen berstatus ``running`` di percakapan demo. Dijalankan SESUDAH backend menyala: start backend menandai run ``running`` menjadi ``cancelled``."""
    data_dir = Path(data_dir)
    refuse_real_data_dir(data_dir)
    env = os.environ.get("WORKS_DATA_DIR")
    if not env or Path(env).resolve() != data_dir.resolve():
        raise SystemExit("menolak: WORKS_DATA_DIR wajib sama dengan --data-dir")
    if str(_AGENT_DIR) not in sys.path:
        sys.path.insert(0, str(_AGENT_DIR))
    from store import db
    from store import subagents as subagent_store

    conv = db.rows("SELECT id FROM conversations WHERE title = ?", (DEMO_SUBAGENT,))
    if not conv or db.rows("SELECT id FROM subagent_runs WHERE instruction = ? AND status = 'running'", (DEMO_RUNNING_MARK,)):
        return {"running": 0}
    db.execute("DELETE FROM subagent_runs WHERE instruction IN (?, ?)", (DEMO_RUNNING_MARK, DEMO_WAITING_MARK))  # sisa yang ditandai batal oleh start backend
    run = subagent_store.create_run(None, conv[0]["id"], {"id": "peneliti", "name": "Peneliti"}, DEMO_RUNNING_MARK, "demo", ["web_search"])
    subagent_store.add_event(run["id"], {"id": "s1", "name": "web_search", "kind": "search", "summary": "Search the web", "target": "date-fns changelog", "status": "ok"})
    subagent_store.create_run(None, conv[0]["id"], {"id": "penulis", "name": "Penulis"}, DEMO_WAITING_MARK, "demo", [], waiting_for_run_id=run["id"])
    return {"running": 1, "waiting": 1}


GERBANG_CHOICE = PREFIX_GERBANG + "pilihan dua langkah"  # dasar keadaan Answered dan Cancelled (jawaban/Stop dilakukan di UI oleh gerbang)
GERBANG_CANCEL = PREFIX_GERBANG + "pilihan dua langkah (Stop)"
GERBANG_EMAIL = PREFIX_GERBANG + "dari email"  # satu-satunya percakapan kanal email: tombol filter Email di sidebar-kanal
GERBANG_PLAN = PREFIX_GERBANG + "kartu Plan"  # kartu Rencana mode Plan (kind=plan, 7.6c)
GERBANG_DIFF = PREFIX_GERBANG + "diff di chat"
GERBANG_SUBAGENT = PREFIX_GERBANG + "subagen warna violet"
GERBANG_SOURCES = PREFIX_GERBANG + "sumber 2 jawaban"  # jawaban 1 (3 sumber), 2 (5 sumber): keadaan terbaru/lama/hover/fokus/sorotan
GERBANG_SOURCES_NONE = PREFIX_GERBANG + "sumber 3 jawaban"  # sama + jawaban 3 tanpa sumber: keadaan "tanpa sumber"
GERBANG_CONFIRM = PREFIX_GERBANG + "confirm 2 opsi"  # kartu Confirm 2 opsi (bentuk confirmPair di question-card.tsx; mockup "Open the PR now?")
GERBANG_GENERATING = PREFIX_GERBANG + "status generating"  # titik status sidebar (S4): ai_status generating
GERBANG_UNREAD = PREFIX_GERBANG + "status unread"  # titik status sidebar (S4): unread=1
GERBANG_EXPLAIN = PREFIX_GERBANG + "Explain 3 giliran"  # pemeriksa crash #185 (ChatExplainGutter): area gulir cukup tinggi agar gutter tampil
GERBANG_DIFF_TEXT = "\n".join(["--- a/src/reports/date.ts", "+++ b/src/reports/date.ts", "@@ -20,4 +20,6 @@", "   if (!value) return null", " ", "-  return parseISO(value)", "+  return parseISO(value, {", '+    in: tz("UTC"),', "+  })", " }"])


def seed_gerbang(data_dir: Path, reset_cards: bool = False) -> dict[str, int]:
    """Tambahan untuk gerbang mockup (11.1c), di atas ``seed`` dan ``seed_demo``: dasar kartu Answered/Cancelled, chat dengan diff, dan chat Explain 3 giliran.

    Wajib ``WORKS_DATA_DIR`` = ``--data-dir``. Kartu Expired sudah ada di ``seed_demo`` (``DEMO_EXPIRED``). ``reset_cards``: buat ulang percakapan keadaan Answered dan Cancelled
    (jawaban/Stop menghabiskan kartu tertunda, jadi gerbang membuat yang baru sebelum tiap foto)."""
    data_dir = Path(data_dir)
    refuse_real_data_dir(data_dir)
    env = os.environ.get("WORKS_DATA_DIR")
    if not env or Path(env).resolve() != data_dir.resolve():
        raise SystemExit("menolak: WORKS_DATA_DIR wajib sama dengan --data-dir")
    if str(_AGENT_DIR) not in sys.path:
        sys.path.insert(0, str(_AGENT_DIR))
    from pending_tool_calls import save_pending_tool_call
    from store import db

    db.reset()
    if Path(db.db_path()).resolve().parent != data_dir.resolve():
        raise SystemExit(f"menolak: DB berada di {db.db_path()}, bukan di {data_dir}")
    made = {"choice": 0, "diff": 0, "explain": 0, "sources": 0, "subagent": 0, "email": 0, "plan": 0, "confirm": 0, "status": 0}  # sources: 2 percakapan
    exists = lambda title: bool(db.rows("SELECT id FROM conversations WHERE title = ?", (title,)))  # noqa: E731

    if not exists(GERBANG_SOURCES):
        def src(n, domain, title, tier, date):
            return {"title": title, "url": f"https://{domain}/a{n}", "domain": domain, "snippet": "", "favicon": "", "n": n, "source_tier": tier, "date_hint": date}

        first = [src(1, "bps.go.id", "Penjualan eceran September 2026", "official", "2026-09-30"), src(2, "kontan.co.id", "Konsumsi rumah tangga jelang akhir tahun", "credible", "2026-09-22"), src(3, "katadata.co.id", "Indeks keyakinan konsumen Q3", "credible", "2026-09-25")]
        second = [src(1, "gso.gov.vn", "Vietnam retail sales Q3 2026", "official", "2026-09-27"), src(2, "bot.or.th", "Thailand private consumption index", "official", "2026-09-24"), src(3, "bps.go.id", "Penjualan eceran September 2026", "official", "2026-09-30"), src(4, "reuters.com", "Food prices pressure ASEAN shoppers", "credible", "2026-09-28"), src(5, "worldbank.org", "East Asia Pacific economic update", "other", "2026-09-17")]
        turns = [
            ("Bagaimana pertumbuhan ritel Indonesia Q3 2026?", "Penjualan ritel tumbuh 4,8% YoY [1], ditopang belanja rumah tangga menjelang akhir tahun [2].", first),
            ("Bandingkan dengan Vietnam dan Thailand.", "Vietnam tumbuh lebih cepat, sekitar 8,1% [1], sementara Thailand melambat ke 2,3% [2]. Indonesia berada di tengah [3], dengan risiko dari harga pangan [4][5].", second),
        ]
        for title, chain_turns in ((GERBANG_SOURCES, turns), (GERBANG_SOURCES_NONE, turns + [("Ringkas dalam satu kalimat.", "Indonesia tumbuh stabil di kisaran 4-5%, di antara Vietnam dan Thailand.", None)])):
            conv = db.insert("conversations", {"title": title})
            parent = None
            for question, answer, web in chain_turns:
                user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": question, **({"parent_id": parent} if parent else {})})
                row = {"conversation_id": conv["id"], "role": "assistant", "content": answer, "parent_id": user["id"], **({"web_sources": json.dumps(web)} if web else {})}
                parent = db.insert("messages", row)["id"]
            db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (parent, conv["id"]))
            made["sources"] += 1

    if not exists(GERBANG_PLAN):
        text = "\n".join(["Goal: Arsipkan backup lama", "", "Steps:", "1. Buat checkpoint untuk D:\\Backup dan D:\\Arsip.", "   path: D:\\Backup", "2. Pindahkan 126 berkas berumur > 90 hari ke D:\\Arsip\\2026.", "   run: move_files", "3. Hapus 9 duplikat yang hash-nya sama.", "4. Tampilkan ringkasan dan ukuran yang dibebaskan.", "", "Risks:", "- Medium: deletes 9 files", "", "Rollback: Restore checkpoint from Changes"])
        options = [{"id": "run_manual", "label": "Run in Manual", "tone": "primary"}, {"id": "run_auto", "label": "Run in Auto", "tone": "neutral"}, {"id": "revise", "label": "Revise", "tone": "neutral"}, {"id": "cancel", "label": "Cancel", "tone": "neutral"}]
        plan_questions = [{"question": "Review this plan. Nothing has been changed yet.\n\n" + text, "multiSelect": False, "options": options, "kind": "plan", "header": "Plan", "detail": {"type": "text", "text": text}}]
        conv = db.insert("conversations", {"title": GERBANG_PLAN})
        user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Rapikan folder backup"})
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (user["id"], conv["id"]))
        save_pending_tool_call(conv["id"], "ask_user_question", _pending_state(user["id"], "Rapikan folder backup", plan_questions), questions=plan_questions)
        made["plan"] += 1

    if not exists(GERBANG_CONFIRM):
        # Tepat 1 pertanyaan, 2 opsi, bukan multiSelect/rank/input_type: bentuk yang memicu confirmPair (dua tombol mendatar + Ctrl ⏎).
        confirm_questions = [{"question": "Open the PR now?", "header": "Open PR", "multiSelect": False, "options": [{"label": "Open PR", "description": "Pushes branch refactor-reports and opens a draft PR."}, {"label": "Not now", "description": ""}]}]
        conv = db.insert("conversations", {"title": GERBANG_CONFIRM})
        user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Rapikan modul laporan dan siapkan PR-nya"})
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (user["id"], conv["id"]))
        save_pending_tool_call(conv["id"], "ask_user_question", _pending_state(user["id"], "Rapikan modul laporan dan siapkan PR-nya", confirm_questions), questions=confirm_questions)
        made["confirm"] += 1

    # S4: lampu generating dan unread. ai_status_at = sekarang: sapuan basi (15 menit) tidak menyentuhnya; lampu hilang bila gerbang berjalan lebih lama dari itu.
    for title, columns in ((GERBANG_GENERATING, {"ai_status": "generating", "ai_status_at": db.now_iso()}), (GERBANG_UNREAD, {"unread": 1})):
        if exists(title):
            continue
        conv = db.insert("conversations", {"title": title})
        user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Ringkas kegagalan CI"})
        asst = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": "Ada dua tes yang gagal di parser.", "parent_id": user["id"]})
        db.execute(f"UPDATE conversations SET active_leaf_id = ?, {', '.join(f'{k} = ?' for k in columns)} WHERE id = ?", (asst["id"], *columns.values(), conv["id"]))
        made["status"] += 1

    if not exists(GERBANG_EMAIL):
        conv = db.insert("conversations", {"title": GERBANG_EMAIL, "origin_channel": "email"})
        user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "email: ringkas laporan"})
        asst = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": "Berikut ringkasannya.", "parent_id": user["id"]})
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (asst["id"], conv["id"]))
        made["email"] += 1

    if not exists(GERBANG_SUBAGENT):
        from store import subagents as subagent_store

        # Profil kustom ikon code + warna violet (mockup `.av.cod`, keadaan "a-violet") dan satu run selesai.
        if subagent_store.get_profile("coder") is None:
            subagent_store.create_profile("coder", {"name": "Coder", "instruction": "Tulis dan perbaiki kode sesuai instruksi.", "icon": "code", "tint": "violet", "tools": []})
        conv = db.insert("conversations", {"title": GERBANG_SUBAGENT})
        user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Perbaiki parser tanggal dan ringkas hasilnya"})
        asst = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": "Dua subagen sudah selesai.", "parent_id": user["id"]})
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (asst["id"], conv["id"]))
        for profile_id, name, instruction, result in (("coder", "Coder", "Perbaiki parseISO agar memakai UTC", "Parser kini memakai UTC; 1 berkas diubah."), ("peringkas", "Summarizer", "Ringkas hasil perbaikan", "Perbaikan zona waktu parser; tes lulus.")):
            run = subagent_store.create_run(None, conv["id"], {"id": profile_id, "name": name}, instruction, "demo", [])
            subagent_store.add_event(run["id"], {"id": "s1", "name": "read_file", "kind": "read", "summary": "Read src/parser.ts", "target": "src/parser.ts", "status": "ok"})
            subagent_store.finish_run(run["id"], "completed", result, tokens=900)
        made["subagent"] += 1

    questions = [
        {"question": "How should I restructure the reports module?", "header": "Approach", "multiSelect": False, "options": [{"label": "Split by report type", "description": "One file per report; smallest diff per file"}, {"label": "Shared base class", "description": "Less duplication, bigger diff"}]},
        {"question": "Include the CSV exporter?", "header": "Scope", "multiSelect": False, "options": [{"label": "Yes", "description": "Same PR"}, {"label": "No, later", "description": "Separate PR"}]},
    ]
    if reset_cards:
        for old in db.rows("SELECT id FROM conversations WHERE title IN (?, ?)", (GERBANG_CHOICE, GERBANG_CANCEL)):
            db.execute("UPDATE conversations SET active_leaf_id = NULL WHERE id = ?", (old["id"],))
            db.execute("DELETE FROM pending_tool_calls WHERE conversation_id = ?", (old["id"],))
            db.execute("DELETE FROM messages WHERE conversation_id = ?", (old["id"],))
            db.execute("DELETE FROM conversations WHERE id = ?", (old["id"],))
    for title in (GERBANG_CHOICE, GERBANG_CANCEL):  # dua percakapan: Stop menghabiskan kartu, jadi tidak dipakai bersama keadaan Answered
        if exists(title):
            continue
        conv = db.insert("conversations", {"title": title})
        user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Rapikan modul laporan"})
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (user["id"], conv["id"]))
        save_pending_tool_call(conv["id"], "ask_user_question", _pending_state(user["id"], "Rapikan modul laporan", questions), questions=questions)
        made["choice"] += 1

    if not exists(GERBANG_DIFF):
        conv = db.insert("conversations", {"title": GERBANG_DIFF})
        user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Perbaiki zona waktu parser tanggal"})
        activity = [_activity("e1", "edit", "edit", "Edit src/reports/date.ts", "src/reports/date.ts", stats={"lines_added": 3, "lines_removed": 1}, result_preview=GERBANG_DIFF_TEXT)]
        asst = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": "Done. Dates in `src/reports/date.ts` are now parsed as UTC.", "parent_id": user["id"], "tool_activity": activity})
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (asst["id"], conv["id"]))
        made["diff"] += 1

    if not exists(GERBANG_EXPLAIN):
        conv = db.insert("conversations", {"title": GERBANG_EXPLAIN})
        parent, last = None, None
        turns = (
            ("Apa itu os.walk?", "os.walk menelusuri folder secara rekursif.\n\n" + "Ia mengembalikan tiga nilai per folder. " * 8),
            ("Beri contoh singkat", "Contoh:\n\n```python\nfor root, dirs, files in os.walk('.'):\n    print(root)\n```\n\n" + "Setiap iterasi satu folder. " * 10),
            ("Bagaimana membaca semua file txt di folder Catatan?", I9_ANSWER),
        )
        for question, answer in turns:
            user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": question, **({"parent_id": parent} if parent else {})})
            last = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": answer, "parent_id": user["id"]})
            parent = last["id"]
        db.insert("message_explain_notes", {"message_id": last["id"], "notes": json.dumps(I9_NOTES)})
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (parent, conv["id"]))
        made["explain"] += 1
    return made


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--data-dir", required=True, help="folder data SEMENTARA (wajib; folder data nyata ditolak)")
    parser.add_argument("--demo", action="store_true", help="isi data demo '[Demo] ...' (butuh WORKS_DATA_DIR = --data-dir; dipakai npm run demo:semua)")
    parser.add_argument("--demo-running", action="store_true", help="tambah run subagen 'running' (setelah backend menyala; butuh WORKS_DATA_DIR = --data-dir)")
    parser.add_argument("--gerbang", action="store_true", help="tambahan gerbang mockup 11.1c (setelah seed dan --demo; butuh WORKS_DATA_DIR = --data-dir)")
    parser.add_argument("--reset-kartu", action="store_true", help="dengan --gerbang: buat ulang percakapan keadaan Answered dan Cancelled")
    arguments = parser.parse_args()
    run = (lambda d: seed_gerbang(d, reset_cards=arguments.reset_kartu)) if arguments.gerbang else seed_demo_running if arguments.demo_running else seed_demo if arguments.demo else seed
    print(json.dumps(run(Path(arguments.data_dir)), ensure_ascii=False))


if __name__ == "__main__":
    main()
