# Usulan skema 14c-3 (AS-43): biaya per panggilan provider

Status: **disetujui pemilik (2026-11-18); backend diimplementasikan.** UI menunggu pilihan visual (mockup belum menggambar tabel "By tool" dan rincian tooltip). Sumber: [rencana-fase-22.md](rencana-fase-22.md) KI-2, §4 GC3, §5 baris 14c-3.

## 1. Audit mini: di mana biaya dan token dicatat sekarang

| Tempat | Isi | Ditulis oleh | Catatan |
|---|---|---|---|
| `provider_usage` (hari, provider) | permintaan, token, cache | `provider_router._reserve_request`, `_record_tokens` | Dipakai kuota harian provider. Bukan biaya. |
| `model_usage` (hari, provider, model; migrasi 0026) | permintaan, token, cache, `saved_tokens`, `cost_usd`, `unpriced_tokens` | `provider_router._count_model_request`, `_record_model_tokens`; `tool_compression` untuk `saved_tokens` | Sumber `GET /api/usage` (`routers/usage.py`) dan pane Usage. Retensi `log_days` (90) di `store/retention.py`. Biaya dihitung dengan harga saat panggilan (`provider_models`). |
| `messages.input_tokens/output_tokens/cost_usd` (0064) | pemakaian satu pesan asisten | `chat_pipeline/stream_response._message_usage` (jumlah semua percobaan giliran) | Dasar tooltip `.usage` di chat. Gabungan per giliran, tanpa rincian per panggilan. |
| `response_telemetry` | percobaan generasi (`GenerationAttempt`), token per percobaan | `ResponseTelemetry` (di memori + log) | Tidak disimpan ke DB per panggilan. |
| `agent_runs.cost_usd` (0045) | biaya satu run agen eksternal | `store/agent_runs.finish` | Dari CLI eksternal, sering kosong. |
| `judge_usage` | pemakaian hakim/supervisor | `supervisor/*` | Terpisah, retensi `log_days`. |

Satu titik sempit: **semua** panggilan provider (`stream` dan `generate`) lewat `QuotaGuardedAdapter` di `provider_router.py`, yang memanggil `_record_tokens` → `_record_model_tokens`. Ini tempat pencatatan per panggilan. Tidak ada tabel yang menyimpan satu baris per panggilan, dan tidak ada yang menyimpan nama tool.

Nomor migrasi kosong berikutnya: **0076** (`0075_origin_channel_gateway_backfill.sql` terakhir di `main`). Cek ulang saat implementasi; jika diambil irisan lain, naikkan.

## 2. DDL (migrasi `0076_usage_calls.sql`)

```sql
-- 14c-3 (AS-43, KI-2): satu baris per panggilan provider; satu-satunya sumber biaya.
CREATE TABLE usage_calls (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at         TEXT    NOT NULL,                      -- ISO UTC, db.now_iso()
  day                TEXT    NOT NULL,                      -- YYYY-MM-DD UTC (provider_router.today())
  engine             TEXT    NOT NULL DEFAULT 'works' CHECK (engine IN ('works', 'claude_code', 'codex')),
  origin             TEXT    NOT NULL DEFAULT 'chat',       -- chat | subagent | scheduler | proactive | webhook | background | workflow | title | summary | lainnya
  run_id             TEXT,                                  -- id request/run (request_id untuk chat; id subagent/background run)
  conversation_id    TEXT,                                  -- tanpa FK: baris biaya bertahan walau percakapan dihapus
  turn_no            INTEGER,                               -- giliran pengguna ke-N dalam percakapan
  call_no            INTEGER,                               -- urutan panggilan dalam giliran (1, 2, ... bertambah tiap putaran tool)
  tool               TEXT,                                  -- tool yang diminta jawaban panggilan ini; NULL = jawaban akhir / tanpa tool
  provider_id        TEXT,
  model_id           TEXT,
  turns              INTEGER NOT NULL DEFAULT 1,            -- engine works: 1. Run CLI: jumlah giliran CLI dalam run
  input_tokens       INTEGER,                               -- NULL = tidak dilaporkan
  output_tokens      INTEGER,
  cached_tokens      INTEGER NOT NULL DEFAULT 0,
  cache_write_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd           REAL                                   -- NULL = tanpa harga (works) atau memang kosong (claude_code/codex)
);
CREATE INDEX usage_calls_day_idx          ON usage_calls (day);
CREATE INDEX usage_calls_conversation_idx ON usage_calls (conversation_id, turn_no);
CREATE INDEX usage_calls_run_idx          ON usage_calls (run_id);
```

Penjelasan pilihan:
- `engine` + `cost_usd NULL` membedakan "model belum diberi harga" (works, dihitung `unpriced`) dari "mesin CLI, biaya memang kosong" (Fase 23). Tidak ada nilai 0 palsu.
- `tool` bernilai nama tool yang **diminta** oleh respons panggilan itu. Panggilan yang meminta beberapa tool sekaligus menyimpan nama dipisah koma (urut). Biaya "milik tool" = panggilan yang memutuskan memakai tool. Biaya membaca hasil tool ada di panggilan berikutnya (`call_no`+1) dan bisa dilihat berurutan di rincian. *Pertanyaan 1 di §8.*
- Tidak ada isi prompt, argumen, atau hasil tool (sejalan dengan aturan `response_telemetry`).
- Tanpa FK supaya penghapusan percakapan tidak menghapus biaya (batas belanja harus tetap benar).

## 3. Siapa menulis, di titik mana

- **Penulis tunggal:** fungsi baru `usage_calls.record(...)` (`store/usage_calls.py`), dipanggil dari `provider_router._record_tokens` (satu panggilan per `stream`/`generate`, sesudah panggilan berhasil, pada nilai usage terakhir; aturan ini sudah ada, 21.7-1).
- **Konteks** diambil dari `ContextVar` baru di `request_context.py` (pola sama dengan `_call_purpose`): `usage_context(origin, run_id, conversation_id, turn_no)`. Pipeline chat (`chat_pipeline/stream_response.py`) membuka konteks di awal giliran; `subagents.py`, `scheduler.py`, `proactive.py`, `webhooks.py`, `background.py` membuka konteks dengan `origin` masing-masing. `call_no` dihitung di penulis (penghitung di konteks). Tanpa konteks: `origin='lainnya'`.
- **Nama tool:** loop agent yang mengumpulkan delta mengetahui tool yang diminta. Sesudah delta terakhir panggilan, loop memanggil `usage_context.note_tools([...])`; adapter menulis baris di `finally` sehingga nama harus sudah diset. Bila urutannya sulit, fallback: baris ditulis oleh adapter tanpa `tool`, lalu `UPDATE ... SET tool` dari loop pada baris panggilan terakhir (satu transaksi lokal). Diputuskan saat implementasi; skema tidak berubah.
- Penulisan memakai transaksi yang sama dengan `_record_model_tokens` (agregat dan baris detail ikut atau gagal bersama).
- Gagal menulis tidak boleh menggagalkan jawaban (sama dengan `_message_usage`: tangkap, catat log).
- Run mesin CLI (Fase 23-a): menulis lewat `usage_calls.record(engine='claude_code', turns=N, cost_usd=None, ...)` per giliran CLI. Tanpa perubahan skema.

## 4. Hubungan dengan agregat harian

Usulan: **`model_usage` tetap ditulis seperti sekarang**, di transaksi yang sama dengan baris `usage_calls`. Alasan: `saved_tokens` (kompresi 15.10) hidup di sana dan tidak punya padanan per panggilan; kuota `provider_usage` bergantung padanya; `GET /api/usage` untuk 90 hari tetap satu kueri kecil. Tabel baru menjadi **sumber kebenaran biaya**: pembaca biaya baru (22.6-d, rincian) membaca `usage_calls`, bukan `model_usage.cost_usd`. `model_usage.cost_usd` tetap ada dan dipertahankan sama sampai irisan U-pane berikutnya; test paritas menjamin jumlah `usage_calls` per hari/model = `model_usage` untuk token dan biaya.

Alternatif yang ditolak: menurunkan agregat dari `usage_calls` (`SELECT ... GROUP BY`). Lebih murni, tapi menulis ulang `/api/usage` dan kuota, mengubah tabel yang dipakai banyak pembaca, dan menghitung ulang tiap buka pane. Bisa dilakukan belakangan tanpa migrasi data.

Baris lama (sebelum 0076) tidak punya rincian. Tidak ada backfill: pane Usage menampilkan rincian hanya untuk hari sesudah migrasi; agregat harian lama tetap benar.

## 5. Retensi

`usage_calls` dipangkas bersama `model_usage` oleh `retention.prune_tables` (`DELETE FROM usage_calls WHERE day < ?` pada batas `log_days`, bawaan 90 hari). Pagar: 22.6-d butuh data bulan berjalan (≤ 31 hari); `log_days` minimum 7 menurut `LIMITS`, jadi **22.6-d harus membaca dengan batas `max(log_days, 31)`** atau `LIMITS` minimum dinaikkan menjadi 31. Usulan: naikkan minimum `log_days` ke 31 di irisan ini (satu baris). *Pertanyaan 2 di §8.*

Perkiraan ukuran: ±150 byte per baris; 200 panggilan/hari × 90 hari ≈ 2,7 MB. Aman.

## 6. Cara pembaca memakai tabel

- **Pane Usage dan tooltip `.usage`:** `GET /api/usage` mendapat kunci baru `calls` opsional lewat `GET /api/usage/calls?conversation_id=&turn_no=` (rincian satu giliran: `call_no`, `tool`, token, biaya) dan `GET /api/usage/tools?days=` (agregat per tool: panggilan, token, biaya). Tooltip `.usage` pesan menampilkan daftar panggilan giliran itu; pane Usage menampilkan tabel "By tool". Bentuk respons lama tidak berubah.
- **22.6-d (`budget_guard.py`):** `SELECT COALESCE(SUM(cost_usd), 0) FROM usage_calls WHERE engine = 'works' AND day >= <awal bulan UTC>`. Panggilan `cost_usd IS NULL` tidak menambah; pane tetap menandai "tanpa harga" seperti sekarang.
- **Fase 23:** menulis baris `engine='claude_code'|'codex'`, `cost_usd NULL`, `turns` = jumlah giliran. Pane menampilkan jumlah giliran sebagai ganti biaya. Pagu belanja tidak menghitung baris biaya kosong.

## 7. Risiko migrasi

- Migrasi hanya `CREATE TABLE` + indeks: tidak mengubah data lama, tidak ada `ALTER` pada tabel besar, cepat. Pemulihan: tabel baru bisa di-drop tanpa efek pada tabel lain.
- Nomor 0076 bisa bentrok dengan irisan lain; periksa `ls store/migrations` tepat sebelum PR dan rebase.
- Skema DB dinaikkan: aplikasi lama tidak dapat membuka DB baru (aturan migrasi proyek). Uji pada **salinan DB** dengan `WORKS_DATA_DIR` sementara; DB nyata tidak disentuh.
- Penulisan tambahan per panggilan (satu `INSERT`): dampak kecil; dalam transaksi yang sama dengan `model_usage`.
- Risiko semantik: pembagian biaya "milik tool" bersifat atribusi (panggilan yang memutuskan memakai tool), bukan biaya tool yang sebenarnya.
- Test: migrasi (`run_offline_tests.py`, versi skema 76, kolom dan indeks ada), agregasi (paritas dengan `model_usage`, panggilan tanpa harga, run CLI biaya kosong, retensi), konteks (origin dan `call_no`).

## 8. Keputusan untuk pemilik

1. Atribusi `tool`: nama tool yang **diminta** panggilan ini (usulan), atau tool yang **hasilnya dibaca** panggilan ini? Usulan lebih sederhana; yang kedua lebih dekat ke "biaya konteks yang ditambah tool".
2. Naikkan minimum `log_days` dari 7 ke 31 supaya 22.6-d selalu punya data bulan berjalan? (usulan: ya)
3. `model_usage` tetap ditulis berdampingan (usulan) atau diturunkan dari `usage_calls`?
4. Tanpa backfill data lama (usulan) — setuju?

## 9. Keputusan pemilik (2026-11-18, semua sesuai rekomendasi)

1. Atribusi `tool` = tool yang **diminta** panggilan itu (diambil adapter dari `tool_call` di delta/`tool_calls`; tanpa `note_tools`).
2. Minimum `log_days` naik ke 31 (`store/retention.py`, juga `min` di `data-section.tsx`).
3. `model_usage` tetap ditulis berdampingan; test paritas `test_usage_calls.py::test_parity_with_model_usage`.
4. Tanpa backfill.

Terimplementasi: migrasi `0076_usage_calls.sql`, `store/usage_calls.py`, konteks `request_context.begin_usage_context`/`next_usage_call` (dibuka di `stream_response` dan `resume_response`), `GET /api/usage/tools`, `GET /api/usage/calls`. Origin selain `chat` (subagent, scheduler, dll.) memakai `provider_call_purpose` bila ada, selain itu `lainnya`; `begin_usage_context` per jalur dipasang oleh irisan masing-masing (22.6-d/b).
