# Audit penutup Fase 31c (31c.9)

Basis: `main` `0f803f3e`. Auditor, bukan penulis: tidak ada kode produk yang diubah. Semua uji memakai lingkungan `run_offline_tests.py`, penjaga jaringan, data sementara, dan model tiruan. Tidak ada panggilan model nyata. Acuan: [ADR 31c](../design/adr-31c-konteks-prompt.md) (tabel tes ada di §4, bukan §3).

## Putusan

**Layak ditutup, dengan satu sisa yang diputuskan pemilik (A3).** Putusan awal pada `0f803f3e` adalah "belum layak ditutup" karena A1 dan A2. Keenam temuan diperbaiki di 31c.10, dalam PR yang sama; A1, A2, A4, A5, A6 tertutup, A3 tertutup **sebagian**.

Sisa A3: prompt dasar ditambah tool masih lebih besar dari jendela 8.000, dan itu di luar cakupan 31c.10 (butuh tugas terpisah). Jendela 32.000 dengan 50 tool dan instruksi proyek maksimum juga masih di atas jendela: dari angka tabel A3, sekitar 35.000 token (hitungan, tidak diukur ulang).

## Temuan

| ID | Tingkat | Cara | Bukti (pada `0f803f3e`) | Perbaikan |
|---|---|---|---|---|
| A1 | Sedang | diuji | `services/agent/conversation_summary.py:145-159,186-210` | `4aa382c7` |
| A2 | Sedang | diuji | `services/agent/chat_pipeline/auto_compact.py:27-38` | `7d5a6410` |
| A3 | Sedang | diuji | `services/agent/project_instructions.py:24`, `chat_pipeline/stream_response.py:574-696` | `942facb5` (sebagian) |
| A4 | Rendah | diuji | `services/agent/conversation_summary.py:290-340`, `context_manager.py:8` | `ccaaf2f6` |
| A5 | Rendah | diuji | `services/agent/response_planner.py:1553-1615`, `response_profile.py:199-217` | `310579e9` |
| A6 | Rendah (hanya tes) | diuji | `services/agent/account_memory.py:38-73` | `a6e94b94` |

Rincian di bawah adalah keadaan **sebelum** perbaikan. Yang berbeda dari saran auditor:

- A1: selain batas 2.500 karakter (sisanya dihitung di ringkasan, "N older decisions not listed"), kompaksi yang gagal tidak dicoba lagi sampai ada 10 pesan atau 1.200 token baru. Jeda ini disimpan di memori proses; `/compact` manual tidak pernah dijeda.
- A4: ringkasan bertahap, 200 pesan tertua dulu. Percakapan yang batasnya **sudah terlanjur melompat** tidak dimasukkan ulang: tidak ada catatan pesan mana yang benar-benar diringkas, jadi tidak bisa dideteksi dengan murah. Pesannya tetap ada di database.
- A5: dipasang sebagai saringan terpisah (penyangkalan Inggris dan Indonesia, serta "arti 'brief'" dan "ringkas dokumen"), dengan tabel 27 kalimat.
- A6: cache dibuang di `db.reset` (`db.on_reset`), bukan di `setUp` satu berkas tes. Cache jeda A1 ikut dibuang.

### A1. Percakapan padat keputusan gagal diringkas di setiap giliran, selamanya

- Skenario: 300 pesan, tiap pesan memuat satu kalimat keputusan ("Kita pakai opsi N ..."). Tiga giliran berturut-turut: masing-masing 2 panggilan model ringan (sekitar 291.000 karakter per panggilan), event `failed`, dan `compact_upto` serta ringkasan tetap kosong.
- Sebab: pemeriksaan retensi mewajibkan setiap kalimat keputusan/unknown dari semua pesan tertunda ada di ringkasan yang dibatasi 3.500 karakter. Pesan tertunda hanya bertambah, jadi begitu kalimat terlindungi melebihi batas, tidak ada ringkasan yang bisa lolos. Peringkas tiruan yang dipakai menyalin kalimat persis, terbaru dulu (hasil terbaik yang mungkin).
- Dengan satu kalimat keputusan tiap 4 pesan: berhasil pada giliran pertama.
- Dampak: biaya, jeda sampai 20 detik, dan peringatan tiap giliran. Riwayat asli tidak rusak. Refresh ringkasan latar memakai fungsi yang sama (dibaca, tidak diuji).
- Perbaikan terkecil: batasi butir terlindungi ke yang terbaru yang muat (misalnya 2.500 karakter) sebelum `check_retention`.

### A2. Overhead besar membuat kompaksi jalan di setiap giliran

- Skenario: model jendela 8.000, riwayat pendek (8 pesan), instruksi proyek 2 berkas pada 16.000 karakter. Empat giliran: masing-masing satu panggilan ringkas dan event `compacted` (4, lalu 2, 2, 2 pesan).
- Sebab: pemicu A menghitung seluruh perkiraan konteks (prompt, tool, instruksi) ≥ 80% jendela. Kompaksi hanya mengecilkan riwayat, jadi pemicunya tetap benar.
- Dampak: satu panggilan model tambahan per giliran, dan riwayat verbatim selalu dipangkas ke 4 pesan.
- Perbaikan terkecil: pemicu A dilewati bila pesan yang bisa diringkas kurang dari `MIN_TOKENS_TO_SUMMARIZE` (1.200 token).

### A3. Prompt terburuk tidak menyisakan ruang jawaban di jendela kecil

Token perkiraan (`estimate_tokens`), jendela 8.000 dan 32.000 memberi angka yang sama:

| Giliran | System | Tool | Total | Tanpa instruksi proyek |
|---|---|---|---|---|
| Chat biasa (50 tool) | 25.101 | 11.323 | 36.424 | 27.273 |
| Chat Bot (2 tool) | 24.368 | 642 | 25.010 | 15.873 |

- Prompt dikirim utuh ke model tiruan. Tidak ada pemangkasan atau penjaga terhadap jendela. Provider nyata akan menolak (36k > 32k). Galatnya dikenali (`providers/errors.py:178-219`): pindah ke model cadangan, atau pesan "the conversation is too long for this model" (dibaca, tidak diuji). Ollama dapat memotong diam-diam (dugaan, tidak diuji).
- Anggaran riwayat 31c.1 hanya mengatur riwayat. Pagar instruksi 31c.5 (32.000 karakter) tidak diskalakan ke jendela model.
- Porsi 31c: sekitar 9.100 token dari instruksi maksimum. Sebelum 31c.5 batasnya 24.000 karakter. Model 8.000 sudah tidak muat tanpa instruksi proyek sama sekali.
- SOUL, memori, dan persona pada uji ini pendek, jadi angka di atas batas bawah.
- Perkiraan pemicu A lebih rendah dari yang dikirim pada chat biasa (25.958 vs 36.424) karena `context_usage.py:114-140` mengukur giliran kosong tanpa kebijakan Bot.
- Perbaikan terkecil: pagar total instruksi = minimum dari 32.000 dan sekitar 25% jendela terkecil rantai model. Prompt dasar di model 8.000 perlu tugas terpisah.

### A4. Pesan di luar 200 terakhir ditandai terangkum tanpa pernah diringkas

- Skenario: 300 pesan, ringkasan pertama. "pesan 0." tidak ada di prompt ringkasan, tetapi `compact_upto` dan `summary_upto` maju melewatinya. Pesan 0 sampai 99 hilang dari konteks model, juga sesudah pindah ke model besar. Data di database tetap ada.
- Terjadi hanya bila ada lebih dari 200 pesan belum terangkum (percakapan lama).
- Perbaikan terkecil: ambil pesan mulai dari `summary_upto`, bukan 200 terakhir, atau ringkas bertahap.

### A5. Penyangkalan dibaca sebagai permintaan jawaban singkat

- "Don't be brief", "don't keep it short", "Apa arti 'brief' dalam hukum?", "Ringkas dokumen ini secara lengkap" menghasilkan `short`, dan mengalahkan setelan Bot/Team/akun `detailed`. "Jangan jawab singkat, jelaskan semuanya" benar (`detailed`).
- Regex-nya sudah ada sebelum 31c.4, tetapi sekarang menentukan seluruh gaya jawaban.
- Perbaikan terkecil: tambahkan penyangkalan bahasa Inggris ke `_RICH_SHORT_NEGATION_RE`.

### A6. `test_b3_data` gagal sesudah `test_answer_style`: isolasi tes, bukan cacat produk

- Sebab: `account_memory._block_cache` (cache modul, TTL 60 detik) tidak dibuang oleh `db.reset(":memory:")`. `test_answer_style` menyetel `response_length`, lalu `ContextTests` membaca blok preferensi basi (146 token) sebagai `before`, lebih besar dari nilai tiruan `after` (7).
- Reproduksi: `AI_CANARY_MODE` tidak diset (bawaan produksi `all`). Di lingkungan CI (`off`) lolos, karena memori akun mati. Dengan `ACCOUNT_MEMORY_CACHE_TTL_SECONDS=0`: 24 tes lolos.
- Produk: semua penulisan preferensi lewat `AccountMemory`, yang membuang cache. Tidak ada `db.reset` di jalur produk.
- Perbaikan terkecil: `account_memory.invalidate_preferences_cache()` di `ApiCase.setUp` (`test_b3_data.py`).

### Catatan (Info)

- "Answer style" Team Umum tidak berlaku pada chat tanpa Bot; berlaku pada chat Umum yang memakai Bot. Sesuai rantai ADR, tetapi bisa mengejutkan pemilik.
- Subagen tidak menerima gaya jawaban (`subagents.py`, dibaca). Hasilnya dirangkai lagi oleh agen utama.
- `stream_response.py:666-696` menempelkan blok wawancara, goal, plan, lingkungan, git, folder, disiplin, dan skill **sesudah** datetime; ADR §2.3 menaruh datetime paling akhir. Tidak memengaruhi cache stabil.
- Penanda `<<WORKS_CACHE_BOUNDARY>>` di dalam ringkasan percakapan menggeser titik potong cache dan ikut terkirim sebagai teks (diuji). Hanya memori Bot yang membuangnya.
- Komentar di `context_usage.py` masih menyebut auto-compact belum ada.
- Dengan gaya Lengkap, kebiasaan "ringkas" terpelajar kini diabaikan (`stream_response.py:497-502`). Disengaja, tetapi berbeda dari perilaku sebelum #1128.

## Hasil per butir tugas

| Butir | Hasil |
|---|---|
| 1. Anggaran riwayat dan kompaksi (31c.1, 31c.2) | Model kecil, besar, dan jendela tidak diketahui: lolos (tes). Kartu menunggu dan gagal meringkas tidak merusak percakapan: lolos (tes). Pesan terakhir, lampiran, hasil alat: kompaksi hanya menggeser batas dan tidak menghapus pesan (dibaca). "Tidak berputar": gagal saat audit (A1, A2), diperbaiki. 300 pesan: A4, diperbaiki. |
| 2. Lapisan dan cache (31c.3) | Urutan lapisan lolos (tes). Prefiks stabil identik bait demi bait dua giliran, chat biasa dan Team Bot: lolos. Ringkasan, digest berkas, dan memori dibungkus sebagai data (dibaca). |
| 3. Gaya jawaban (31c.4) | Rantai pesan > Bot > Team > akun, incognito, dan topik berisiko: lolos. Jadwal dan kanal memakai jalur yang sama (`scheduler.py:108`, `channels.py:67-80`), side chat juga (dibaca). Lengkap identik dengan sebelum #1128 pada `build_prompt`: 96 kombinasi (12 pesan, 2 set konteks, rich/legacy, planner hidup/mati) bait demi bait sama dengan `884e7bfc`. |
| 4. Instruksi proyek (31c.5) | Batas per berkas, pagar total, injeksi ditolak, nilai rusak, folder dicabut: lolos (22 tes). |
| 5. Gabungan terburuk | **Gagal** di jendela kecil (A3); diperbaiki sebagian, lihat Putusan. |
| 6. Tes saling memengaruhi | Penyebab ditemukan (A6), diperbaiki. |

## Verifikasi yang dijalankan

Semua `OK`: `test_history_budget` 9, `test_auto_compaction` 9, `test_compaction` 28, `test_prompt_layers` 17, `test_prompt_cache` 15, `test_answer_style` 11, `test_project_instructions` 22, `test_b3_data` 26, `test_answer_style test_b3_data` 37.

Gagal yang disengaja direproduksi: `test_answer_style test_b3_data.ContextTests` tanpa `AI_CANARY_MODE` (23 lolos, 1 gagal).

`unittest` langsung tanpa lingkungan `run_offline_tests.py` memberi galat palsu; jangan dibaca sebagai kegagalan produk.

## Verifikasi perbaikan (31c.10)

Tiap tes A1 sampai A6 ditulis lebih dulu dan gagal dengan skenario auditor sebelum perbaikan. Semua lewat runner offline dengan `WORKS_DATA_DIR` sementara dan model tiruan. Reproduksi A6 (`test_answer_style test_b3_data.ContextTests` tanpa `AI_CANARY_MODE`) kini 26 tes `OK`. Hasil gerbang sesudah merge `origin/main` ada di badan PR.

## Belum diperiksa

- Mutu ringkasan dan gaya jawaban dengan model nyata.
- Penolakan provider nyata atas prompt terlalu besar, dan pemotongan `num_ctx` Ollama.
- SOUL, memori, dan persona pada ukuran maksimum.
- Isi blok git, folder kerja, dan skill sebagai isi luar.
- UI dan Electron (tidak ada screenshot); suite penuh (diserahkan ke CI).
