# Komparasi R4a (backend urutan dan durasi) · 2026-11-05
Commit dipotret: lihat riwayat cabang `fase-14b-r4a-backend` · dibangun: tidak ada UI · seed: tidak ada (tes memakai DB `:memory:` / `WORKS_DATA_DIR` sementara) · cabang memuat origin/main 8bc95e6: ya

Rencana: `rencana-revisi-audit-14b.md` baris R4a (ID 80, 93, 44).

| # | ID / irisan | Rencana menjanjikan | Hasil di Works | Bukti | Status | Koreksi pemilik |
|---|---|---|---|---|---|---|
| 1 | 80 | `ActivityTracker` menyimpan posisi sisip tiap item, ikut dipersist di `tool_activity` | Item membawa `text_offset` (karakter teks jawaban yang sudah terkirim saat item dimulai); tersimpan di kolom JSON `tool_activity` yang ada dan kembali di `active-path` | `test_r4a_urutan_durasi.OffsetTests`, `HistoryTests` | Sesuai rencana | |
| 2 | 80 | Pilih offset teks atau indeks segmen | **Offset karakter.** Tool bisa mulai di tengah satu segmen markdown v2, jadi indeks segmen tidak bisa menyisipkan di tengah; offset berlaku sama untuk v1 (frame `token`) dan v2 (`segment_delta`), dipotong ke panjang teks akhir, digeser `text_base` setelah resume | `test_v2_counts_markdown_deltas_not_segment_index`, `test_resume_text_base_*` | Sesuai rencana | |
| 3 | 80 | Item lama tanpa posisi tetap valid | Tanpa `text_offset`; klien jatuh ke satu grup di atas teks. Item subagen juga tanpa offset | `test_old_rows_without_position_or_duration_still_load`, `test_tracker_without_position_has_no_offset` | Sesuai rencana | |
| 4 | 44 | Frame `reasoning` membawa durasi berpikir dan posisinya | Frame berisi `duration_ms` (total berpikir sejauh ini) dan `text_offset`; frame penutup `final: true` dikirim saat item bukan-reasoning pertama tiba atau di `finalize()`. Riwayat: `reasoning_duration_ms`, `reasoning_text_offset` | `ReasoningDurationTests`, `test_position_reasoning_and_turn_duration_survive_reload` | Sesuai rencana | |
| 5 | 44 | Tanpa migrasi | `messages.reasoning` (TEXT) berisi teks polos, atau JSON bertanda `works_reasoning` bila ada durasi/posisi; `decode_row` membuka bungkusnya sehingga `reasoning` tetap string | `test_plain_reasoning_that_looks_like_json_is_not_misread` | Beda dari rencana (disengaja: kolom tidak bisa ditambah tanpa migrasi) | |
| 6 | 93 | `duration_ms` giliran dikirim ke klien dan ada di riwayat | `done`/`response_done` membawa `duration_ms` (sama dengan `messages.duration_ms`); `store/rpc.py:40` sudah memilihnya di `active-path`. Jalur resume kini juga menyimpan dan mengirimnya | `LiveStreamTests`, `HistoryTests` | Sesuai rencana | |
| 7 | — | Jawaban parsial (Stop/galat) | Menyimpan reasoning, durasi, posisi, dan offset dipotong ke teks parsial | `test_partial_turn` tetap lulus | Tambahan di luar rencana | |
| 8 | — | Dokumen | `docs/gemini-client.md`, `docs/api-endpoints.md` | `test_docs_sync` | Sesuai rencana | |

## Bentuk frame
Sebelum:
```
{"type":"tool_activity","id":"t1","name":"run_shell","status":"running", ...}
{"type":"reasoning","text":"Menimbang."}
{"type":"done", ... "save_failed":false}
riwayat: reasoning = "Menimbang."   (tanpa durasi/posisi)
```
Sesudah:
```
{"type":"tool_activity","id":"t1","name":"run_shell","status":"running","text_offset":9, ...}
{"type":"reasoning","text":"Menimbang.","duration_ms":0,"text_offset":9}
{"type":"reasoning","text":"","duration_ms":3500,"text_offset":9,"final":true}
{"type":"done", ... "save_failed":false,"duration_ms":1234}     (v2: response_done)
riwayat: tool_activity[].text_offset, reasoning (string), reasoning_duration_ms, reasoning_text_offset, duration_ms
```

## Temuan terbuka dan tidak teruji
- Offset adalah karakter teks yang terkirim; teks akhir v1 bisa berbeda tipis (spasi pinggir), sehingga klien perlu memotong offset ke panjang teks.
- `duration_ms` giliran = jumlah durasi percobaan provider (angka yang sudah ada), bukan waktu dinding; bernilai `null` bila provider tidak melaporkan.
- Durasi berpikir diukur dari potongan reasoning pertama; waktu sebelum potongan pertama tidak terhitung.
- Tidak diuji di aplikasi nyata; hanya tes backend.
