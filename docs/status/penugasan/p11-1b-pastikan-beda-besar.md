# p11-1b-pastikan-beda-besar

- **Judul:** 14b 11.1b Pastikan beda Besar sweep 11.1
- **Branch:** `fase-14b-p11-1b-pastikan-beda-besar`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P11 (keputusan pemilik 2026-11-13: lengkapi gerbang dan pastikan dulu, perbaikan direncanakan sesudahnya)

## Brief

Laporan sweep `docs/status/uji-14b/p11-1/laporan.md` (PR 445) mencatat beda Besar **B1, B2, S1, S2, I1**. Sub-phase terkait sudah merge: 7.2–7.4 kartu, 5.3 sidebar kanal, 8.4/8.5 Inbox. Karena itu tiap beda bisa berupa bug UI nyata, **atau** artefak:
- seed tidak memicu jalur UI;
- selector gerbang salah;
- gerbang memotret komponen lama.

Tugas: pastikan masing-masing. **Jangan memperbaiki kode UI.**

Untuk tiap beda (B1, B2, S1, S2, I1, dan B3/I2 bila sebabnya sama):
1. Baca kode komponen yang disebut laporan dan PR sub-phase asalnya (`gh pr view <n>`). Apakah UI mockup sudah ada di kode (header, kotak kode bernomor, pil kedaluwarsa, grup kanal, filter, tombol keputusan)?
2. Bila sudah ada, cari kenapa foto gerbang tidak menampilkannya:
   - data seed `seed_ui_audit.py` kurang atau beda bentuk;
   - selector `SECTIONS` di `apps/desktop/scripts/gerbang-mockup.mjs` menunjuk elemen lain;
   - flag atau keadaan tidak aktif.

   Buktikan dengan menjalankan Works (Electron, `WORKS_DATA_DIR` sementara) ke keadaan itu dengan data yang benar, lalu potret di 1280, terang + gelap.
3. Bila belum ada, catat sebagai bug UI nyata, beserta berkas penyebab dan sub-phase yang seharusnya mengerjakannya.

Hasil:
- `docs/status/uji-14b/p11-1b/laporan.md` dengan tabel `beda | putusan (nyata / artefak seed / artefak gerbang) | bukti (berkas:baris, PNG) | usulan sub-phase perbaikan`;
- PNG bukti di folder yang sama;
- PR, lalu lapor ke main chat. **Jangan merge.**

Baca:
- `CLAUDE.md`;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/status/uji-14b/p11-1/laporan.md`;
- `docs/design/gerbang-mockup.md`.

Aturan:
- Audit saja: tidak mengubah kode UI, skrip gerbang, atau seed. Sesi 11.1c berjalan paralel dan mengubah skrip gerbang serta seed; jangan bentrok.
- Skrip potret sekali pakai disimpan di luar repo atau di `docs/status/uji-14b/p11-1b/`.
- Pakai `WORKS_DATA_DIR` sementara; DB nyata tidak disentuh.
- Prasyarat worktree baru: `node node_modules/electron/install.js`.
- Aturan giliran:
  - jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor);
  - commit + push tiap kemajuan;
  - akhiri dengan laporan akhir atau laporan hambatan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

**Titik berhenti:** PR laporan terbuka.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit, gerbang akhir P11. Sweep 11.1 (PR 445) menemukan 7 beda Besar, 11 Sedang, dan 8 Kecil. Pemilik memilih memastikan dulu beda Besar dan melengkapi gerbang (11.1c), baru merencanakan perbaikan. Main chat (Opus) memeriksa dan merge. Balas bahasa Indonesia, ringkas.
