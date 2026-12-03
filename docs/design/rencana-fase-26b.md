# Rencana Fase 26b: Gemini Decision 1 + Gemini Embedding 2

## Konteks

Pemilik melihat dua model baru di Google AI Studio dan ingin tahu apakah keduanya berguna untuk pipeline backend Works. Brainstorm pemilik sudah dicek ke dokumen resmi Google, lalu dicocokkan dengan kode yang ada.

Keputusan pemilik (2026-12-03):
- Embedding 2 dipakai untuk teks dan berkas pilihan.
- Decision 1 dipakai di empat titik: smart approval, penyaring input kanal, pemilihan skill, dan routing model.
- Pekerjaan ini menjadi fase sendiri sesudah Fase 26.

## 1. Cek fakta brainstorm

Sumber: blog Google, `aistudio.google.com/docs/decisions-api`, dan `aistudio.google.com/docs/embeddings`.

| Klaim brainstorm | Hasil |
|---|---|
| Decision 1: 255 opsi, ≤1.000 pertanyaan, 150–250 ms, $0,10/1M input, output $0 | Benar. Tipe pertanyaannya bernama `noul`/`choice`/`score`. Nilai `noul` berkisar 0,01–0,99, dan tiap jawaban punya `confidence`. |
| Decision 1 tanpa caching, tanpa multi-turn, tanpa Batch | Benar. Riwayat chat harus diserialisasi menjadi teks. |
| Safety block berupa HTTP 400 | Benar. Kode galatnya `safety`, `prohibited_content`, `blocklist`, `image_safety`, atau `content_blocked`. |
| Decision 1 butuh API baru | Benar: `POST v1beta/decisions`. **Ada friksi baru:** SDK `google-genai` ≥ 3.2, sedangkan venv memakai **2.28.0**. Usulan: panggil REST lewat `httpx` (sudah ada di `requirements.txt`) supaya tidak perlu lompat versi mayor SDK yang dipakai `generate`. |
| Embedding 2: 8.192 token, MRL 128–3.072, $0,20/1M teks, Batch 50% | Benar. Vektor hasil potong dinormalisasi otomatis. `task_type` tidak didukung, jadi prefiks tugas ditulis di teks (`task: search result \| query: …`, `title: … \| text: …`). |
| Batas media Embedding 2 | Satu PDF ≤6 halaman per request (kualitas terbaik 1 halaman), ≤6 gambar PNG/JPEG, audio ≤180 dtk MP3/WAV, video ≤**120** dtk MP4/MOV dengan maksimal 32 frame. Input yang melebihi 8.192 token **dipotong diam-diam**. |
| Vector lock-in | Benar. Ruang vektor `gemini-embedding-001` dan `-2` **tidak kompatibel**, jadi semua data wajib di-embed ulang. |
| Free tier dipakai Google untuk melatih model | Benar untuk Gemini API secara umum. Pool kunci Works bisa berisi kunci gratis, dan tier kunci tidak bisa dideteksi lewat API. |

**Koreksi penting atas brainstorm:** Works **sudah** memakai embedding cloud. Memori dan peringkat skill memakai `gemini-embedding-001` 768 dim di sqlite-vec (`gemini_client.py:189-203`, `providers/gemini.py:162-164`, `agent_memory.py:59-67`, `skills_store.py:564-598`). Jadi untuk teks, K4 tidak berubah. K4 baru tersentuh ketika **isi berkas, gambar, atau audio** dikirim ke Google.

## 2. Kelebihan vs kekurangan (setelah dicocokkan dengan kode)

**Embedding 2**
- Kelebihan:
  - Mengganti model teks cukup lewat konfigurasi (`WORKS_EMBED_MODEL`), dan dimensi 768 tetap.
  - Pencarian lintas modal membuka indeks berkas, sesuatu yang belum ada sama sekali.
  - Normalisasi otomatis.
- Kekurangan:
  - Re-index penuh wajib, padahal sekarang belum ada jalur re-index: `backfill_embeddings` tidak dipanggil siapa pun.
  - Ambang jarak `DEFAULT_MAX_DISTANCE = 0.5` dikalibrasi untuk 001 dan harus diukur ulang.
  - Pemanggilan embed saat ini **tidak mencatat token atau biaya** (`provider_router.py:443-455`). Pada media, biayanya buta.
  - Media dan PDF perlu splitter.
  - Mode luring tidak mendapat vektor. FTS5 tetap jalan, jadi hasilnya turun mutu, bukan rusak.

**Decision 1**
- Kelebihan:
  - Pas untuk `smart_approval.py`. Penilai sekarang meminta JSON bebas `{"risk":…}` ke role `light` dengan anggaran 1.000 token output, dan bila parse gagal dianggap `high`. Decision 1 memberi probabilitas terkalibrasi, tidak ada parse JSON, latensi sekitar 300 ms, dan lebih murah.
  - Penyaring kanal saat ini hanya regex (`supervisor/injection_scan.py`). Telegram dan WhatsApp sama sekali belum punya pemindai. Tidak ada klasifikasi urgensi.
- Kekurangan:
  - Butuh jalur adapter baru (REST) dan pencatatan usage tanpa `usage_metadata` (formatnya `usage.total_input_tokens`).
  - HTTP 400 untuk input berbahaya justru muncul di penyaring.
  - Setiap panggilan menambah latensi sekitar 200–300 ms, sangat terasa bila dipasang di routing per giliran.
  - Hasilnya probabilistik, jadi **tidak pernah** menggantikan `permissions.py` atau `approval_policy.py`. Urutan hard block → deny → allow → session tetap di depan.
  - Hanya tersedia di cloud.

## 3. Prinsip desain (berlaku di semua irisan)

1. Decision 1 hanya **menambah** sinyal. Kegagalan apa pun (jaringan, 400 safety, kuota, tidak ada kunci) harus jatuh ke perilaku aman yang ada sekarang:
   - smart approval → `high` (kartu izin tetap muncul);
   - penyaring → "tidak dinilai", lalu regex tetap jalan;
   - skill → peringkat yang ada;
   - routing → `agent_step`.
2. Semua fitur cloud baru **mati secara default** dan dinyalakan per fitur di Settings. Teks di UI memperingatkan soal kunci free tier.
3. Role baru **`decide`** di `role_routes`, dengan nilai bawaan `gemini-decision-1` bila ada kunci Gemini. Pola ini sama dengan `light` dan `vision`, dan memakai `provider_router.models_for_role`.
4. Isi untrusted dikirim sebagai `input`, bukan sebagai `instructions`.
5. Biaya tercatat di `usage_calls` lewat `_record_model_tokens` (`provider_router.py:332-352`). Harga $0,10/1M dimasukkan ke `catalog/curated.json`. Embedding mulai ikut mencatat token.

## 4. Irisan (satu irisan = satu worktree = satu PR)

| # | Isi | Berkas utama | Selesai bila |
|---|---|---|---|
| 26b.0 | ADR dan dokumen. K4 diamandemen: isi berkas boleh dikirim ke Google hanya untuk folder yang dinyalakan pemilik. Peringatan free tier. Mockup Settings: sakelar per fitur, folder terindeks, estimasi biaya. Semua pilihan visual ditanyakan ke pemilik. | `docs/ARCHITECTURE.md`, `docs/design/rencana-fase-26b.md`, mockup | Pemilik menyetujui ADR dan mockup |
| 26b.1 🔒 | Adapter Decision. `decide(model, input, questions)` memanggil REST `v1beta/decisions` lewat `httpx` dengan kunci dari `key_pool` (ikut cooldown dan metrik). Galat 400 safety dipetakan ke `DecisionBlocked`. Role `decide`, usage, dan harga katalog. | `providers/gemini.py` (atau `providers/gemini_decide.py`), `provider_router.py`, `key_pool.py`, migrasi role | Uji HTTP palsu lulus: sukses, 400 safety, 429 rotasi kunci, usage tercatat dengan output 0 |
| 26b.2 🔒 | Smart approval memakai `choice` low/medium/high. Hasil `low` diterima hanya bila `confidence ≥ 0,85` (dapat diatur). Selain itu, atau bila galat, hasilnya `high`. Bila role `decide` kosong, jalur `light` lama tetap dipakai. | `smart_approval.py` | Uji: injeksi di argumen tidak menurunkan risiko, galat menjadi `high`, urutan `approval_policy` tidak berubah |
| 26b.3 🔒 | Penyaring kanal Gmail, Telegram, dan WhatsApp. `noul` mendeteksi injeksi, `choice` menilai urgensi. Hasil di atas ambang menjalankan `mark_tainted` dan memberi label di Inbox. HTTP 400 menjadi "dicurigai". Pesan tidak pernah dibuang otomatis. | `email_gateway.py`, gateway Telegram dan WhatsApp, `untrusted.py`, Inbox | Uji per kanal. Regex `injection_scan` tetap jalan. Fitur mati secara default. |
| 26b.4 | Pemilihan skill. `choice` atas nama dan ringkasan skill (≤255; bila lebih, prapilih dulu dengan peringkat yang ada), lalu probabilitasnya digabung ke peringkat. | `skills_store.py`, `capabilities.py` | Skill yang tepat masuk 5 besar pada set uji. Fallback ke peringkat lama. |
| 26b.5 | Routing giliran. `choice` antara `light` (jawaban sederhana tanpa tool) dan `agent_step`, dengan ambang confidence. Mati secara default. Overhead latensi diukur, dan rute tercatat di aktivitas. | `provider_router.py` (`_role_for_turn`, sekitar :186-201), `chat_pipeline` | Turn bergambar tetap ke `vision`. Turn yang butuh tool tidak pernah ke `light`. Latensi p50 dilaporkan. |
| 26b.6 | Migrasi Embedding 2 untuk teks: default `gemini-embedding-2` 768 dim, prefiks tugas, kolom atau meta `embed_model`. Re-index penuh berjalan otomatis bila model berubah (memanfaatkan `backfill_embeddings`). Ambang jarak dikalibrasi ulang. Token embed dicatat ke `usage_calls`. | `gemini_client.py`, `agent_memory.py`, `skills_store.py`, migrasi | Memori lama dapat dicari kembali setelah re-index. Ambang baru tercatat beserta datanya. Biaya embed tampil di Usage. |
| 26b.7 🔒 | Indeks berkas di backend. Tabel `file_chunks` + vec0 `float[768]`, incremental berbasis hash. Splitter: PDF per halaman, gambar ≤6, audio ≤180 dtk, video ≤120 dtk tumpang-tindih. Estimasi biaya dan batas harian. Hanya folder yang dinyalakan yang diindeks. Berkas yang dihapus ikut menghapus vektornya. | modul baru `file_index.py`, migrasi, `providers/base.py` (`embed` menerima Part) | Uji splitter. Folder mati tidak terkirim. Tidak ada byte berkas di log. |
| 26b.8 | UI Settings dan tool `search_files`. Mencakup sakelar fitur 26b.2–26b.7, daftar folder terindeks, progres, estimasi biaya, dan peringatan free tier. | renderer Settings, `tools_*` | Uji Electron terang dan gelap, lebar 720/1280/1920 |
| 26b.9 | Audit fase: `securitymaxxing:diff`, `llm`, dan `secrets`. Dokumen diperbarui (`security-model.md`, `tools-and-permissions.md`). Kasus `uji-kapabilitas.md` ditambahkan. | dokumen | Temuan tinggi sudah ditutup |

Urutan: 26b.0 → 26b.1 → (26b.2 ∥ 26b.4 ∥ 26b.6) → (26b.3 ∥ 26b.5 ∥ 26b.7) → 26b.8 → 26b.9.
- 26b.2 menunggu Fase 26 merge, karena 26.2 menyentuh `approval_policy`.
- 26b.5 dikerjakan terakhir di antara pemakaian Decision karena berdampak ke setiap giliran.

Nomor rilis ditentukan pemilik.

## Verifikasi

- Tiap irisan backend: `run_offline_tests.py` 0 gagal, dengan klien HTTP Decision dan embedder palsu (tanpa kunci nyata).
- Uji live per irisan memakai kunci Gemini milik pemilik, dijalankan oleh pemilik:
  - 26b.1: satu panggilan `decide`;
  - 26b.6: re-index lalu pencarian memori;
  - 26b.7: satu folder kecil.
  Kunci tidak pernah dicetak.
- 26b.5: ukur p50/p95 latensi giliran dengan dan tanpa routing.
- UI: Electron nyata, terang dan gelap.
- Tidak menyentuh `%APPDATA%\Works\works.db`. Re-index diuji di folder data sementara (`WORKS_DATA_DIR`).
