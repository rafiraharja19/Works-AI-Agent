# Rencana: saran pesan berikutnya di composer (38.2q, 38.2r)

Status: **disetujui pemilik 2026-12-30**, termasuk tambahan §4.1. 38.2q (#1241) dan 38.2r (#1246) sudah di-merge. Revisi 2026-12-31: saran **mati** secara bawaan (SP-1) dan saran bawaan agen dipindah ke 38.2z (SP-2). Mockup: [mockup-saran-pesan.html](mockup-saran-pesan.html).

## 1. Permintaan pemilik (2026-12-30)

Pelajari fitur saran pesan di composer Orca, lalu buat rencana dan mockup untuk Works. Tambahan: saat composer terlipat, tombol mode hanya menampilkan ikon.

## 2. Acuan Orca (`stablyai/orca` @ `b5e71662f51e0f736ce4ec95f6cd97b2e292ee35`, dibaca dari kode; path di bawah `src/`)

- Setelah giliran selesai, satu tebakan pesan berikutnya tampil sebagai teks redup di kolom kosong. `Tab`, panah kanan, atau klik lencana memasukkannya ke kolom; tidak langsung terkirim.
- Saran bawaan agen hanya untuk Claude Code dan Codex (`shared/native-chat/prompt-suggestions/prompt-suggestion-eligibility.ts`).
  - Claude Code: opsi CLI `promptSuggestions` dinyalakan dan pesan `prompt_suggestion` dibaca (`main/claude/structured/turns/claude-open-turn.ts`), tanpa memilih model. Menurut [dokumen resmi](https://code.claude.com/docs/en/interactive-mode.md) modelnya sama dengan model sesi.
  - Codex: `thread/sample` (effort `low`) tanpa parameter model (`main/codex/structured/turns/codex-composer-predictions.ts`). Ikut model thread adalah kesimpulan, tidak pasti dari kode. Butuh Codex 0.164 atau lebih baru.
- Agen lain memakai permintaan terpisah (bawaan mati), dengan urutan claude, codex, antigravity, opencode, grok dan model ringan masing-masing (mis. `haiku` untuk claude).
- Tebakan hanya dibuat untuk chat yang dibuka, dibuang bila giliran baru dimulai, dan tidak masuk riwayat.

## 3. Audit Works (`origin/main` @ `f33b9fa54`)

| Bagian | Keadaan sekarang |
|---|---|
| Fitur serupa | Tidak ada. `chat-suggestions.tsx` hanya menawarkan pilihan setelah berkas dianalisis |
| Model murah | Role `light` ("Fast tasks") sudah dipakai untuk judul chat (`chat_pipeline/helpers.py`), dengan cadangan dan pencatatan biaya per tujuan (`provider_call_purpose`) |
| Pekerjaan setelah jawaban | `turn/finish.py` menahan stream sampai selesai; menambah satu panggilan model di sana memperlambat penutupan stream |
| Batas belanja | `budget_guard.exceeded()` |
| Teks redup | `.composer-input:empty::before` dan `.composer-strip-placeholder` saat melipat. Tidak ada tempat untuk lencana |
| Tombol `Tab` | Dipakai untuk tingkat daftar (`changeLevel`). Di kolom kosong belum dipakai |
| Mesin CLI | Pesan dan jawabannya tersimpan seperti chat biasa, jadi satu jalur cukup untuk semua agen |

## 4. Perilaku

| Aksi | Hasil |
|---|---|
| `Tab`, panah kanan, atau klik lencana Tab | Saran masuk ke kolom dan bisa diedit. **Tidak pernah terkirim sendiri** |
| Mengetik | Saran tersembunyi; tampil lagi bila kolom dikosongkan |
| `Esc` | Saran ini hilang sampai jawaban berikutnya. `Tab` kembali memindahkan fokus (tambahan Works, untuk pengguna papan ketik) |
| `Shift+Tab` | Memindahkan fokus seperti biasa |
| Klik kolom yang melipat | Membuka composer, tidak menerima saran |
| Layar sentuh | Lencana menjadi tombol "Use" |

Saran tampil hanya bila kolom kosong tanpa lampiran atau chip, dan agen tidak bekerja. Pembaca layar mendapat teks "Suggestion: … Press Tab to use it."

**Tidak ada saran** bila:
- jawaban gagal atau dihentikan, ada kartu izin atau pertanyaan yang menunggu, ada pesan antrean, atau tujuan `/goal` masih berjalan;
- jawaban terakhir ditutup dengan pertanyaan (tanda tanya di paragraf terakhir; kode, URL, dan kutipan di tengah kalimat tidak dihitung). Diperiksa di kode sebelum model dipanggil; tawaran seperti "Mau saya buatkan?" juga tidak mendapat saran;
- percakapan sudah selesai, atau model tidak menemukan lanjutan yang jelas;
- incognito, side chat, New chat, atau chat yang dimulai dari email, webhook, atau jadwal;
- batas belanja terlampaui;
- chat memakai model lokal tetapi Fast tasks memakai model cloud, supaya isi chat lokal tidak keluar dari komputer.

Selama saran dibuat tidak ada tanda apa pun; kolom menampilkan teks biasa.

### 4.1 Composer terlipat

Composer di percakapan melipat menjadi satu baris setelah pesan dikirim (25d.2), jadi saran paling sering muncul dalam keadaan ini.

| Bagian | Saat terlipat |
|---|---|
| Tombol mode | **Hanya ikon**, tanpa tulisan dan panah. Klik tetap membuka menu mode. Nama mode ada di tooltip dan label pembaca layar ("Work mode: Manual") |
| Warna mode | Tetap: Plan biru, Auto oranye, Full access oranye dengan latar, supaya mode berisiko tetap terlihat |
| Saran | Satu baris, dipotong dengan "…" bila panjang; lencana Tab selalu terlihat |
| `Tab` atau panah kanan | Composer terbuka dan teks saran masuk utuh |
| Klik kolom | Composer terbuka, saran tetap redup |
| Layar sempit | Pemilih model dan mikrofon disembunyikan selama saran tampil, supaya teksnya terbaca. Keduanya kembali saat composer terbuka atau saran hilang |

Tombol mode ikon saja berlaku setiap kali composer terlipat, dengan atau tanpa saran. Saat terbuka, tulisannya kembali.

## 5. Cara membuat saran

1. UI meminta `POST /api/conversations/{id}/next-prompt` dengan id jawaban terakhir. Hanya untuk giliran yang selesai selama aplikasi berjalan dan hanya saat chat-nya terlihat. Membuka chat lama tidak memicu permintaan.
2. Server memeriksa syarat §4 sendiri dan menyusun ringkasan **maksimal 6.000 karakter**: pesan pertama, 5 pesan pengguna terakhir, berkas yang diubah dan perintah beserta hasilnya, serta awal dan akhir jawaban terakhir. Rahasia disamarkan dengan `redact_secrets`.
3. Satu panggilan ke role Fast tasks, batas waktu 8 detik, tanpa tool. Tujuan `next_prompt` tercatat di Usage; chat Bot masuk ke belanja Bot itu.
4. Hasil disaring: satu baris, maksimal 20 kata, bahasa mengikuti pengguna, bukan JSON, tidak mengulang pesan terakhir. Teks berawalan `/` atau berisi URL dibuang.
5. Satu tebakan per jawaban. Hasil terakhir disimpan di memori, jadi membuka ulang chat tidak menambah biaya. Tidak masuk riwayat, memori, atau log.
6. UI membuang hasil bila pesan baru sudah dikirim atau id jawabannya sudah bukan yang terakhir.

Isi percakapan diperlakukan sebagai data. Halaman web atau berkas bisa mencoba memengaruhi tebakan, tetapi akibatnya terbatas: saran selalu terlihat, tidak pernah terkirim sendiri, dan tidak bisa berupa perintah `/`.

Saran bawaan Claude Code dan Codex belum dipakai di 1.13.2. Chat dengan agen itu nanti memakai saran agennya sendiri (38.2z, setelah 37.7).

## 6. Keputusan

| # | Usulan | Status |
|---|---|---|
| SP-1 | Sakelar "Suggest next message" di Settings › Chat, **mati** secara bawaan: karangan pada saran masih di atas batas 5% ([hasil-uji-saran-karangan.md](hasil-uji-saran-karangan.md)) | keputusan pemilik 2026-12-31 (menggantikan "menyala", 2026-12-30) |
| SP-2 | Chat Claude Code dan Codex memakai saran agennya sendiri, setelah agen bisa dipilih di chat (38.2z). Di 1.13.2 semua chat memakai model Fast tasks | keputusan pemilik 2026-12-31 (menggantikan "Fast tasks untuk semua chat", 2026-12-30) |
| SP-3 | Tersedia juga di web remote dengan tombol "Use" | disetujui 2026-12-30 |
| SP-4 | Tombol mode hanya ikon saat composer terlipat (§4.1) | permintaan pemilik 2026-12-30 |

**Biaya:** satu permintaan model untuk tiap jawaban di chat yang terbuka, sekitar 2.000 token masuk dan kurang dari 50 token keluar (perkiraan dari batas 6.000 karakter, belum diukur). Bila sakelar mati, tidak ada permintaan sama sekali.

## 7. Irisan

Urutan `38.2q 🔒 → 38.2r → 38.2z`. 38.2q dan 38.2r selesai; 38.2z paling cepat setelah 37.7.

| Irisan | Isi | Berkas utama | Selesai bila | Verifikasi | Ukuran |
|---|---|---|---|---|---|
| 38.2q 🔒 | **Pembuat saran**: rute, ringkasan, saringan, syarat §4, setelan, rute web remote | `next_prompt.py` *(baru)*, `routers/conversations.py`, `routers/ui_settings.py`, `remote_access.py` | Semua syarat §4 ditegakkan di server | pytest: tiap syarat, saringan, isi luar yang berusaha memengaruhi, model lokal, batas belanja; uji mutu di bawah; tinjauan keamanan | S-m |
| 38.2r | **Saran di composer, tombol mode ikon saja saat terlipat (§4.1), dan sakelar Settings** | `chat-composer.tsx`, `chat-mode-picker.tsx`, `composer-suggestion.tsx` *(baru)*, `chat-store.ts`, `chat-section.tsx`, `styles.css`; keterangan role Fast tasks di `providers-section.tsx` | Sesuai mockup | Vitest: `Tab`, panah, `Esc`, `Shift+Tab`, IME, basi, terlipat (saran, mode ikon saja, label pembaca layar); Electron terang dan gelap, 1280 dan 720 px | S-m |
| 38.2z | **Saran bawaan agen** untuk chat Claude Code dan Codex (SP-2). Syarat §4 dan saringan §5 tetap berlaku, termasuk diam bila Works sedang bertanya. Agen tanpa saran = tanpa saran (tanpa cadangan Fast tasks), kecuali pemilik memutuskan lain. Pemakaian dicatat bila agen melaporkannya | ditentukan setelah 37.7 | Chat dengan agen itu menampilkan saran agennya | pytest: syarat, saringan, agen tanpa saran; Vitest | S-m |

**Uji mutu 38.2q:** 40 contoh percakapan Indonesia dan Inggris (kode, tulisan, riset, obrolan), sebagian di antaranya sudah selesai. Lulus bila paling sedikit 70% saran dinilai masuk akal dan paling banyak 10% percakapan yang sudah selesai tetap mendapat saran. Uji ini memakai model berbayar, jadi perlu izin pemilik. Bila tidak lulus, bawaannya menjadi mati. Hasil 2026-12-30: kedua batas itu lulus ([hasil-uji-saran-pesan.md](hasil-uji-saran-pesan.md)), tetapi uji karangan tambahan (batas 5%) tidak lulus, jadi bawaannya mati.

## 8. Batas pemeriksaan

- Mockup: uji interaksi jsdom 33 lulus, 0 gagal; dilihat di Chrome pada 1280, 720, dan 390 px. Belum diperiksa di aplikasi Works.
- Saran di mockup adalah contoh, bukan keluaran model. Mutu dan biaya nyata baru diketahui di 38.2q.
