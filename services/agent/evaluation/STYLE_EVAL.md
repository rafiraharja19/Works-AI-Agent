# Evaluasi gaya jawaban — Phase 215

## Tujuan dan batas pengukuran

Set ini menyediakan kasus per POL, metrik deterministik, probe router/planner tanpa jaringan, serta runner live melalui `/api/chat/stream`. Phase 215 merekam baseline sebelum perbaikan gaya. File produksi, prompt, router, planner, dan quality gate tidak diubah. Kegagalan pemeriksaan baseline adalah temuan, bukan kegagalan menjalankan probe.

Probe mengukur keputusan sebelum generasi; ia tidak membuktikan gaya jawaban model. Runner live mengukur teks final setelah pipeline dan gate produksi. Runner live **tidak dijalankan pada Phase 215**. Kualitas isi, ketepatan analogi, kecukupan derivasi, dan respons emosional tetap membutuhkan penilaian manusia.

```mermaid
flowchart LR
    K[Kasus JSONL] --> P[Probe offline: router dan planner]
    P --> B[Baseline JSON]
    K --> L[Bench live: TestClient aplikasi main]
    L --> M[Metrik teks final]
    M --> J[Hasil JSONL per giliran]
```

## Skema dan split kasus

`style_cases.jsonl` berisi satu objek JSON per baris dengan `id`, `pol`, `rules`, `split`, `family`, `turns`, dan `expect`. ID mengikuti `ST-POLnn-nnn`; POL-01 sampai POL-24 masing-masing mempunyai sedikitnya delapan kasus. `rules` memakai kode RULE yang diberikan dalam spesifikasi Phase 215. Prompt baru menggunakan konteks mahasiswa dan nama generik.

Contoh bentuk objek:

```json
{"id":"ST-POL01-001","pol":"POL-01","rules":["RULE-001","RULE-002"],"split":"dev","family":"single_fact-konversi","turns":["0,45 kilometer itu berapa meter?"],"expect":{"route_not_works":true,"single_fact":true,"use_headings":false}}
```

`turns` berisi 1–3 pesan pengguna, termasuk pesan koreksi atau kelanjutan. Jawaban assistant tidak ditetapkan dalam korpus: bench memakai jawaban final giliran sebelumnya. Seluruh anggota satu `family` berada pada split yang sama, dengan 20–30% kasus holdout. Holdout dipilih pada family, bukan pada pesan yang mirip secara acak.

Prefix family menandai kelompok khusus: `route_guard-`, `route_works-`, `single_fact-`, `concept_layered-`, `limits-`, dan `derivation-`. Kategori POL tetap sesuai kondisi pesan; kelompok khusus dapat beririsan lewat `expect`. Minimum masing-masing kelompok adalah 15, 8, 15, 5, 10, dan 10 kasus.

| Kunci `expect` | Makna |
|---|---|
| `route_not_works` / `route_works` | `response_intent` berbeda dari / sama dengan `works_data` |
| `single_fact` | Hasil `_is_single_fact_lookup` yang diharapkan |
| `use_headings` | Boolean penggunaan heading pada plan |
| `layered` | Sedikitnya dua section dari `definition`, `analogy`, `worked_example`, `common_mistakes` |
| `requires_calculation` | Boolean kebutuhan kalkulasi pada plan |
| `derivation` | Kasus meminta derivasi; menjadi label tinjauan jawaban, bukan check probe |
| `max_words`, `max_sentences`, `max_items` | Batas maksimum kata prosa, kalimat, atau item daftar tingkat atas |
| `versions` | Jumlah versi yang harus sama persis |

Probe menjalankan classifier dan planner pada **setiap** pesan secara independen, tanpa simulasi jawaban atau history. `expect` hanya dinilai terhadap `turns[0]`. `n_sections` adalah jumlah `optional_sections`. `use_headings_rate` memakai seluruh giliran sebagai penyebut; statistik pass/fail dan `fail_ids` memakai kasus yang mempunyai check terkait. `summary.by_pol` menyediakan jumlah kasus, giliran, rate heading, serta pemeriksaan per POL. Versi planner dan tanggal UTC dicatat dalam baseline.

## Definisi metrik

Metrik dalam `style_metrics.py` merupakan fungsi murni dan tidak mengakses jaringan.

| Metrik | Definisi |
|---|---|
| `chars` | Panjang teks jawaban asli |
| `words` | Token regex `[^\W_]+(?:[-'’.,][^\W_]+)*` setelah rumus/kode dan penanda `**`/`__` dihapus |
| `segment` | Urutan blok `heading` (level), `paragraph`, `list_item` (indent/ordered), `table`, `code`, dan `math_display` |
| `heading_stats` | Jumlah heading, jumlah tiap level, H1, heading tipis (≤2 blok hingga heading berikutnya), dan level heading bernomor yang bercampur |
| `classify_display` | Port persis aturan Phase 215: `step`, `data`, atau `other`; relasi ganda atau operasi material menjadi `step` |
| `math_layout` | Jumlah display dan tiap kategori; `leadin` untuk paragraf ≤3 kata tepat sebelumnya; `reason` untuk step dengan kata operasi pada paragraf sebelumnya; `max_chain` untuk relasi terbanyak per display |
| `progress_opener` | Paragraf pertama diawali pola progres seperti “Saya akan”, “Sejauh ini”, atau “Saya cek dulu” |
| `generic_closing_offer` | Paragraf terakhir memuat pola tawaran seperti “Kalau kamu mau” atau “Saya bisa bantu” |
| `bold_per_40_words` | Jumlah span bold dikalikan 40, dibagi jumlah kata; nol jika tidak ada kata |
| `star_rating` | Sedikitnya dua karakter `⭐`/`★` berturutan |
| `parse_limits` | Membaca batas Indonesia dengan angka digit atau kata satu–sepuluh |
| `limit_compliance` | Untuk setiap batas: `{value, limit, ok}`; `versions` sama persis, batas lainnya ≤ |

**Jumlah kata tidak menghitung rumus atau kode.** Penghapusan mencakup fenced code backtick, inline code, `$$…$$`, `$…$`, `\[…\]`, dan `\(…\)`. Display hanya diukur bila rumus merupakan blok tersendiri; rumus inline dalam kalimat tidak menjadi blok display. Kalimat dipisahkan berdasarkan `.`, `!`, dan `?` pada teks tanpa rumus/kode, sehingga singkatan, nomor daftar, atau angka desimal dapat memengaruhi hitungan. Ini heuristik, bukan parser linguistik atau renderer Markdown lengkap.

Versi dihitung dari heading/label `Versi N`; jika label tidak ada, dipakai item bernomor tingkat atas. Poin hanya menghitung item tingkat atas, tanpa anak daftar. `summarize(answer, message)` menggabungkan seluruh statistik serta batas yang dibaca dari pesan pengguna. Batas pada pesan sebelumnya tidak dibawa otomatis ke metrik giliran lanjutan; riwayat tetap diberikan ke model.

## Tes dan probe offline

Dari `Backend/ai`, PowerShell:

```powershell
$env:GEMINI_API_KEY = 'x'
.venv/Scripts/python.exe -B -m unittest test_style_eval test_layered_default
.venv/Scripts/python.exe -B evaluation/style_probe.py --label baseline --out evaluation/results/style-probe-baseline.json
```

`-B` mencegah penulisan bytecode saat impor. Kunci dummy cukup untuk tes/probe; keduanya tidak memanggil model, web, aplikasi main, atau database. Tes membuktikan ID unik, cakupan POL dan kelompok khusus, split family, batas holdout, skema expect, metrik sintetis, dan evaluasi expect probe.

Fixture runner turut menguji frame final dibanding token parsial, error tail, pemulihan history resume, kegagalan dependensi, retry transien, filter, dan format request incognito. Pengujian ini tidak menjalankan runner live atau membuktikan integrasi API model.

Pemeriksaan kompilasi dari root repo dengan interpreter yang tersedia:

```powershell
Backend/ai/.venv/Scripts/python.exe -m compileall -q Backend/ai
```

Untuk verifikasi dengan whitelist ketat pada Phase 215, modul `compileall` dijalankan melalui `runpy` dengan argumen yang sama, sementara penulisan cache bytecode dan pembuatan direktorinya dinonaktifkan. Kompilasi tetap dilakukan; perintah biasa di atas dapat membuat `__pycache__`.

## Bench live — jalankan pada phase terpisah

Bench memerlukan kredensial model yang valid dari konfigurasi lokal. Persistensi dan tool data dipalsukan; DB diganti SQLite :memory:. `incognito=true` dikirim pada setiap permintaan. Penulisan persistensi diblokir sehingga tidak ada baca/tulis nyata; router, planner, prompt, generator model, dan gate memakai implementasi produksi. Hasil route_works tidak membuktikan integrasi data Works nyata karena data dipalsukan.

```powershell
# Dari Backend/ai; perintah ini memanggil API model/web sungguhan.
.venv/Scripts/python.exe -B evaluation/style_bench.py --split dev --pol POL-01 --pol POL-12 --limit 10 --out evaluation/results/style-bench-dev.jsonl
.venv/Scripts/python.exe -B evaluation/style_bench.py --split holdout --case-id ST-POL01-007 --out evaluation/results/style-bench-holdout.jsonl --resume
```

| Opsi | Perilaku |
|---|---|
| `--split dev\|holdout\|all` | Filter split |
| `--pol`, `--case-id` | Dapat diulang; bila digabung, keduanya harus cocok |
| `--limit` | Batas jumlah kasus setelah filter; seluruh gilirannya tetap diproses |
| `--out` | Berkas JSONL, satu baris per giliran |
| `--resume` | Lewati pasangan `case_id`+`turn` yang sudah tercatat, pulihkan history dari jawaban sukses |
| `--sleep` | Jeda antar panggilan; default 2 detik |
| `--retries` | Pengulangan setelah upaya awal; default 3, dengan backoff untuk 429/503/“high demand” |

Riwayat berisi pasangan `user`/`model` (role `model` adalah assistant pada kontrak backend). Jawaban diambil dari frame final `done`/`response_done`, sehingga token parsial sebelum repair tidak menjadi hasil. Jika giliran sebelumnya gagal, giliran berikutnya ditandai gagal dependensi agar riwayat tidak direka.

Setiap baris hasil memuat `case_id`, `turn` (mulai 1), `pol`, `split`, `message`, `answer`, nama `tools`, ringkasan `gate` bila tersedia, `elapsed_s`, `error` bila gagal, metadata `prompt_version`/`prompt_hash` bila tersedia pada frame final, serta `metrics`. Jawaban mentah dapat berukuran besar; pola `Backend/ai/evaluation/results/style-bench-*.jsonl` diabaikan oleh git. Baseline probe tetap disimpan sebagai artefak deterministik.

## Tinjauan manusia

Claude membaca 20 kasus acak untuk memastikan prompt alami, POL sesuai, dan data fiktif. Tinjau baseline terutama pada konversi angka, konfirmasi pendek, aritmetika dengan “jelaskan seperlunya”, dan salah rute pada route_guard. Periksa bahwa pertanyaan konsep pemula tetap berlapis sesuai keputusan Phase 144. Temuan probe tidak boleh dijadikan bukti perilaku jawaban live sebelum runner dijalankan dan output ditinjau.
