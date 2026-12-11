# Rencana Fase 26b: Gemini Decision 1 + Gemini Embedding 2

## Konteks

Pemilik melihat dua model baru di Google AI Studio dan ingin tahu apakah keduanya berguna untuk pipeline backend Works. Brainstorm pemilik sudah dicek ke dokumen resmi Google, lalu dicocokkan dengan kode yang ada.

Keputusan pemilik (2026-12-03):
- Embedding 2 dipakai untuk teks dan berkas pilihan.
- Decision 1 dipakai di dua titik aktif: smart approval dan penyaring input kanal (pemilihan skill ditunda; routing dibuang, lihat bagian 4).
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
| 26b.9 | Audit fase: `securitymaxxing:diff`, `llm`, dan `secrets`. Dokumen diperbarui (`security-model.md`, `tools-and-permissions.md`). Kasus `uji-kapabilitas.md` ditambahkan. | dokumen | Temuan tinggi sudah ditutup |

Pemangkasan 2026-12-03 (keputusan pemilik):
- Irisan aktif: 26b.0, 26b.1, 26b.2, 26b.3, 26b.9.
- Ditunda ke Cadangan `rencana-fase-25-34.md` §9: 26b.4 (pemilihan skill), 26b.6–26b.8 (Embedding 2; dikerjakan hanya bila nanti perlu pencarian berkas).
- Dibuang: 26b.5 (routing giliran), karena menambah latensi 200–300 ms per giliran.

Urutan: 26b.0 → 26b.1 → 26b.2 ∥ 26b.3 → 26b.9.
- 26b.1 berjalan paralel dengan Fase 32 (berkas berbeda).
- 26b.2 menunggu 26.2 merge, karena 26.2 menyentuh `approval_policy`.

Nomor rilis ditentukan pemilik.

## 5. Keputusan sesudah 26b.0 (pemilik, 2026-12-03)

Rincian: [ADR §14](../ARCHITECTURE.md). Bila bertentangan dengan bagian di atas, bagian ini yang berlaku.

- 26b.1: bukan REST `httpx`; `google-genai` dinaikkan ke ≥ 3.2 (suite penuh dan uji live `generate`/embed/`decide`). Bila tidak lolos, berhenti dan bertanya.
- 26b.2: penilai dipilih lewat baris "Judge" (bawaan Fast model); ambang preset 0,95 / 0,85 (bawaan) / 0,75, bukan angka bebas.
- 26b.3: sakelar per kanal; kirim pengirim, subjek, dan teks terpotong saja, sesudah `secret_redaction`. Redaksi juga berlaku di 26b.2.
- Biaya hanya di Usage. Folder terindeks digambar di mockup tetapi tetap ditunda.


## Verifikasi

- Tiap irisan backend: `run_offline_tests.py` 0 gagal, dengan klien Decision dan embedder palsu (tanpa kunci nyata).
- Uji live per irisan memakai kunci Gemini milik pemilik, dijalankan oleh pemilik:
  - 26b.1: satu panggilan `decide`.
  Kunci tidak pernah dicetak.
- UI: Electron nyata, terang dan gelap.
- Tidak menyentuh `%APPDATA%\Works\works.db`. Re-index diuji di folder data sementara (`WORKS_DATA_DIR`).
