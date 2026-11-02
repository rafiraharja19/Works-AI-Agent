"""Seed data uji untuk sapuan UI (Fase 14b.T): percakapan per kanal, 10 varian kartu pertanyaan/izin, widget ekstrem, 300 pesan, catatan Explain dan server MCP palsu.

Hanya untuk folder data SEMENTARA. ``--data-dir`` wajib; jalur di bawah folder data aplikasi nyata (``%APPDATA%\\Works``) ditolak. Idempoten: baris yang sudah ada
(dicocokkan lewat judul) dilewati.

    .venv/Scripts/python.exe -I scripts/manual/seed_ui_audit.py --data-dir <folder sementara>
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

_AGENT_DIR = Path(__file__).resolve().parents[2]
_FAKE_MCP = Path(__file__).resolve().with_name("fake_mcp_server.py")
_MCP_ID = "fake-workspace"

# Judul awalan tiap kelompok; sapuan memilih percakapan dari awalan ini.
PREFIX_ASK = "AskUser · "
PREFIX_WIDGET = "Widget · "
PREFIX_AUDIT = "Audit · "
TITLE_I9 = "I9 · repro crash"
TITLE_EXPLAIN = "I9 · Explain tanpa kartu"  # catatan Explain tanpa kartu tertunda: gutter hanya tampil bila area gulir punya tinggi
TITLE_LONG = "Perf · 300 pesan"
TITLE_ACTIVITY = "Activity · 12 tool campuran"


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

APPROVAL_OPTS = [
    {"label": "Setujui", "description": "Jalankan sekali ini."},
    {"label": "Setujui sesi ini", "description": "Izinkan tindakan serupa di percakapan ini sampai aplikasi ditutup."},
    {"label": "Tolak", "description": "Jangan lakukan."},
]
LONG_OPT = "Opsi dengan label yang sangat panjang sekali untuk menguji pemotongan baris dan tinggi tombol pilihan di kartu " * 2

# 10 varian kartu; satu pending per percakapan.
ASK_VARIANTS = {
    "persetujuan kode": [{
        "question": "Izinkan agent melakukan ini?\nRun Python code in an isolated container\n\nImage: python:3.12-slim · no network · 512m memory · 120 s limit\n\n" + CODE,
        "header": "Persetujuan", "multiSelect": False, "options": APPROVAL_OPTS}],
    "persetujuan shell panjang": [{
        "question": "Izinkan agent melakukan ini?\nJalankan perintah shell\n\n" + "git log --since=2026-01-01 --pretty=format:%H|%an|%ad|%s --date=iso && " * 12,
        "header": "Persetujuan", "multiSelect": False, "options": APPROVAL_OPTS}],
    "persetujuan path panjang": [{
        "question": "Izinkan agent melakukan ini?\nUbah 1 file\n\nC:\\Users\\user\\OneDrive\\TUGAS KULIAH\\Semester 7\\Catatan Kuliah Lengkap\\" + "SubFolderSangatPanjang\\" * 6 + "berkas.txt",
        "header": "Persetujuan", "multiSelect": False, "options": APPROVAL_OPTS}],
    "persetujuan diff": [{
        "question": "Izinkan agent melakukan ini?\nUbah 1 file: a.txt",
        "header": "Persetujuan", "multiSelect": False, "options": APPROVAL_OPTS,
        "diff": "--- a/a.txt\n+++ b/a.txt\n@@ -1,4 +1,5 @@\n baris satu\n-baris dua lama\n+baris dua baru yang jauh lebih panjang dari sebelumnya untuk menguji pembungkusan baris diff\n baris tiga\n+baris empat tambahan\n baris lima\n"}],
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
}

# (judul, pertanyaan, jawaban); kanal tampil lewat judul sampai 14b.B1 menambah ``origin_channel``.
CHANNEL_CONVERSATIONS = [
    # (judul, pertanyaan, jawaban, kanal asal); kanal diisi ke ``conversations.origin_channel`` (14b.B1a) untuk uji sidebar berkelompok.
    ("Telegram · Dina · 1 Nov", "halo dari Telegram", "Halo! Ada yang bisa saya bantu?", "telegram"),
    ("Remind me about the invoice", "ingatkan soal invoice", "Siap, saya catat.", "telegram"),
    ("WhatsApp · Budi · 31 Okt", "pesan dari WhatsApp", "Siap, saya catat.", "whatsapp"),
    ("Jadwal rapat minggu depan", "kapan rapat?", "Selasa pukul 10.00.", "whatsapp"),
    ("Email · ringkas laporan", "email: ringkas laporan", "Berikut ringkasannya.", "email"),
]
STARRED_TITLE = "Quarterly report outline"
SOURCES_TITLE = "Sources · Tren ritel Q3"
WEB_SOURCES = [
    {"title": "Vietnam retail sales up 8.1% in Q3", "url": "https://gso.gov.vn/q3-retail", "domain": "gso.gov.vn", "snippet": "", "favicon": "", "n": 1, "source_tier": "official", "date_hint": "2026-10-04"},
    {"title": "Thailand private consumption slows", "url": "https://bot.or.th/consumption", "domain": "bot.or.th", "snippet": "", "favicon": "", "n": 2, "source_tier": "official", "date_hint": "2026-10-20"},
    {"title": "Penjualan eceran Indonesia Q3 2026", "url": "https://bps.go.id/retail", "domain": "bps.go.id", "snippet": "", "favicon": "", "n": 3, "source_tier": "official"},
    {"title": "Food prices pressure ASEAN households", "url": "https://reuters.com/asean-food", "domain": "reuters.com", "snippet": "", "favicon": "", "n": 4, "source_tier": "credible", "date_hint": "2026-10-29"},
    {"title": "East Asia Pacific economic update", "url": "https://worldbank.org/eap", "domain": "worldbank.org", "snippet": "", "favicon": "", "n": 5, "source_tier": "other"},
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

    made = {"channel": 0, "diagram": 0, "ask": 0, "widget": 0, "long": 0, "i9": 0, "explain": 0, "activity": 0, "mcp": 0}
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
        for index, (title, question, answer, channel) in enumerate(CHANNEL_CONVERSATIONS):
            conv, _, _ = chat(title, question, answer)
            db.execute("UPDATE conversations SET origin_channel = ? WHERE id = ?", (channel, conv["id"]))
            if index == 0:
                remote.set_chat_conversation(900001, conv["id"])  # peta Telegram: bahan isi ulang ``origin_channel`` di B1a
            made["channel"] += 1
    if not exists(STARRED_TITLE):
        conv, _, _ = chat(STARRED_TITLE, "Susun kerangka laporan kuartal", "Berikut kerangkanya: ringkasan, angka utama, risiko.")
        db.execute("UPDATE conversations SET pinned = 1 WHERE id = ?", (conv["id"],))
    if not exists(SOURCES_TITLE):
        conv, _, asst = chat(SOURCES_TITLE, "Bagaimana pertumbuhan ritel Indonesia Q3 2026?", "Penjualan ritel tumbuh 4,8% YoY [1], ditopang belanja rumah tangga [2]. Vietnam lebih cepat [3][4].")
        db.execute("UPDATE messages SET web_sources = ? WHERE id = ?", (json.dumps(WEB_SOURCES), asst["id"]))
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

    if mcp_store.get(_MCP_ID) is None:
        mcp_store.add_server(_MCP_ID, "stdio", command=sys.executable, args=["-I", str(_FAKE_MCP)], trust="read",
                             env_refs={"GOOGLE_OAUTH_CLIENT_ID": "secret:google_oauth_client_id", "GOOGLE_OAUTH_CLIENT_SECRET": "secret:google_oauth_client_secret"})
        mcp_store.set_status(_MCP_ID, "approved")
        made["mcp"] += 1
    return made


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--data-dir", required=True, help="folder data SEMENTARA (wajib; folder data nyata ditolak)")
    arguments = parser.parse_args()
    print(json.dumps(seed(Path(arguments.data_dir)), ensure_ascii=False))


if __name__ == "__main__":
    main()
