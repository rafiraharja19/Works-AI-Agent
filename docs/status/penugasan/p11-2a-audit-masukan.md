# p11-2a-audit-masukan

- **Judul:** 14b 11.2a Audit masukan demo pemilik (audit saja)
- **Branch:** `fase-14b-p11-2a-audit-masukan`
- **Model / effort:** claude-sonnet-5-5 / high (audit, Electron, banyak kasus)
- **Batch:** P11 11.2 ([rencana-perbaikan-pasca-audit-14b.md](../../design/rencana-perbaikan-pasca-audit-14b.md)), masukan pemilik 2026-11-14

## Brief

Pemilik menguji demo 11.2 dan mengirim masukan beserta 10 foto. Semuanya ada di `docs/design/foto-11-2-pemilik/masukan.md`, berisi teks asli dan tabel foto → butir. Pemilik minta **audit dulu**. **Audit saja: jangan ubah kode, mockup, seed, atau gerbang.**

Untuk tiap butir, tulis:
- **Keadaan sekarang:** lihat langsung di Electron 1280, terang + gelap, lewat `npm run demo:semua -- --reset` (data demo) atau `npm run gerbang:mockup`. Simpan PNG.
- **Akar di kode:** berkas dan baris (komponen, kelas, token).
- **Mockup** `docs/design/mockup-14b.html`: mengatur butir ini atau tidak, dan apakah masukan pemilik **bertentangan** dengan mockup atau keputusan tercatat. Keputusan tercatat ada di `docs/status/perbaikan-pasca-audit-14b.md`, `docs/design/apple-design.md` §11, dan rencana `docs/design/rencana-14b-lanjutan.md` (mis. L0.1/L4.1 landing masih memuat chip saran). Pertentangan dicatat sebagai **pertanyaan untuk pemilik** dalam bentuk pilihan ganda dengan rekomendasi pertama. Jangan diputuskan sendiri.
- **Usulan perbaikan:** sub-phase kecil (berkas, kriteria selesai). Berkas sama berarti berurutan; berkas terpisah boleh paralel.

Butir:
1. **Jawaban AI berkotak (foto 1):** cari latar/border jawaban di kolom chat. Bandingkan dengan mockup `chat-stream`/`chat-changes`.
2. **Code font (foto 2):** sekarang input teks. Pemilik minta pilihan berbentuk list/accordion seperti "Interface font" (foto 3). Catat sumber daftar font yang tersedia: font terpasang via Electron/OS, atau daftar tetap. Bila butuh IPC baru, tandai **keputusan keamanan pemilik**.
3. **Settings: inventaris inkonsistensi** terhadap contoh benar foto 3 (Appearance › General). Telusuri **semua** pane Settings dan catat tiap kartu/baris yang:
   - (a) berlatar biru/abu, bukan tanpa latar (foto 4);
   - (b) bersudut tajam, bukan melengkung seperti foto 3 (foto 5);
   - (c) ukuran font judul/deskripsi berbeda dari foto 3 (foto 6);
   - (d) segmented/switch berisi teks terpotong (foto 7);
   - (e) pilihan list yang tidak memakai pola dropdown foto 3;
   - (f) tanpa deskripsi di bawah judul;
   - (g) tanpa garis pemisah antar baris.

   Ukur nilai CSS foto 3 di Electron (radius, border, padding, font-size/weight, warna) sebagai **acuan**, lalu buat tabel: pane | kartu/baris | jenis (a–g) | nilai sekarang | nilai acuan | komponen. Satukan akar umum bila ada, mis. satu komponen kartu yang dipakai berbeda-beda.
4. **Halaman awal chat (foto 8):** kartu "What I can help with"/"Limits", chip saran, dan teks "No conversation yet…". Komponen dan rujukan L4.1 di `rencana-14b-lanjutan.md`.
5. **Bug sidebar:** sidebar riwayat tidak bisa dilipat ke rail, dan tombol lipat tidak berfungsi. Reproduksi di Electron dan demo: tombol, `Ctrl+\`, lebar 1280/1712. Cari akar, terutama perubahan 11.1f (tombol tutup header, 280 px) dan T10. Bila tidak bisa direproduksi, catat langkah yang dicoba.
6. **Tombol folder (foto 9) dan terminal (foto 10)** di toolbar chat. Sekarang keduanya nonaktif tanpa folder kerja, dengan tooltip "Choose a work folder". Pemilik minta:
   - tanpa environment, tombol membuka file manager / terminal OS;
   - dengan environment, tombol membuka folder kerja / terminal dengan `cd` ke folder itu.

   Catat IPC yang ada (`openFolder`/`openPath` 3.9, terminal), titik awal tanpa environment (folder home? pemilik belum menyebut), dan dampak keamanannya. Ini **keputusan pemilik**: tulis sebagai pertanyaan.

Hasil:
- laporan `docs/status/uji-14b/p11-2a/laporan.md`: per butir keadaan → akar → mockup/konflik → usulan, tabel inventaris Settings, daftar pertanyaan pemilik, dan usulan pemecahan sub-phase;
- PNG di folder yang sama;
- commit + push, PR, lapor ke main chat. **Jangan merge.**

Baca:
- `CLAUDE.md`;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/gerbang-mockup.md`;
- `docs/design/apple-design.md`;
- `docs/design/foto-11-2-pemilik/masukan.md` beserta fotonya.

Aturan:
- `WORKS_DATA_DIR` sementara atau folder demo bawaan; DB nyata tidak disentuh.
- Prasyarat worktree baru: `npm ci`, `node node_modules/electron/install.js`, `npm run build` di `apps/ui`.
- Bila demo dari sesi lain masih berjalan, pakai port/folder sendiri. Jangan menutup proses milik sesi lain.
- Aturan giliran:
  - jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor);
  - commit + push tiap kemajuan, lalu periksa commit ada di remote;
  - akhiri dengan laporan akhir atau laporan hambatan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

**Titik berhenti:** PR laporan audit terbuka.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit, gerbang akhir P11. Semua sub-phase 11.1 sudah merge. Demo 11.2 (daftar uji PR 471/472) memunculkan masukan baru dari pemilik. Pemilik memutuskan semua pilihan visual. Mockup adalah sumber kebenaran, kecuali pemilik memutuskan lain. Hasil audit ini dipakai main chat untuk menyusun sub-phase perbaikan 11.2b dst. Main chat (Opus) memeriksa dan merge. Balas bahasa Indonesia, ringkas.
