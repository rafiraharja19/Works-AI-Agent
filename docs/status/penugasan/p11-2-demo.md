# p11-2-demo

- **Judul:** 14b 11.2 Demo dari main terbaru + daftar uji pemilik
- **Branch:** `fase-14b-p11-2-demo`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P11 ([rencana-perbaikan-pasca-audit-14b.md](../../design/rencana-perbaikan-pasca-audit-14b.md) §11.2)

## Brief

Semua sub-phase 11.1 sudah merge. Yang terakhir 11.1o, PR 469, `4512a21a`. Sub-phase ini menyiapkan demo untuk uji ulang pemilik. **Tidak mengubah kode.**

Kerjakan:
1. Worktree dari `origin/main` terbaru. Jalankan `npm ci` di `apps/desktop` dan `apps/ui`, lalu `node node_modules/electron/install.js` di `apps/desktop`.
2. Susun `docs/status/uji-14b/p11-2/daftar-uji.md`, satu tabel dengan kolom: # | Yang diuji | Cara melihat di demo | Hasil yang diharapkan (mockup/keputusan) | Lulus/Gagal (diisi pemilik). Isinya:
   - **11 revisi bernomor** (nomor N = foto N) dan **4 temuan** pemilik. Sumber: bagian Context dan judul sub-phase "(Revisi N)" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`, dan `docs/status/perbaikan-pasca-audit-14b.md`. Sebut sub-phase/PR yang memperbaikinya.
   - Bagian "Untuk 11.2" di `docs/status/uji-14b/p11-1k/laporan.md`. Keadaan yang tidak bisa difoto gerbang ditulis sebagai langkah manual. Keputusan sengaja yang perlu dikonfirmasi ulang dicatat juga.
   - Beda yang diperbaiki sesudah 11.1k (11.1m PR 467, 11.1n PR 466, 11.1o PR 469) cukup satu baris masing-masing.
   - Bila sumber tidak cukup untuk mengenali satu revisi atau temuan, tulis "perlu konfirmasi pemilik". Jangan menebak.
3. Commit + push dokumen, buka PR (dokumen saja), lalu periksa commit ada di remote.
4. Jalankan `npm run demo:semua -- --reset` di `apps/desktop` di latar. Data ada di `D:\VSCode\Works-demo-data`, dengan pengaman bawaan skrip. Jangan pakai folder lain.
   - Tunggu sampai jendela Electron terbuka dan backend siap.
   - Pastikan tidak ada galat di log.
   - **Jangan tutup jendela demo.**
5. Lapor ke main chat:
   - tautan PR;
   - status demo (jalan/gagal, dengan log singkat bila gagal);
   - jumlah baris daftar uji;
   - butir "perlu konfirmasi".

   Lalu akhiri giliran. Demo boleh tetap jalan sebagai proses latar sesudah laporan; ini pengecualian aturan giliran, karena pemilik memakainya.

Batas:
- Tidak mengubah kode, seed, atau gerbang.
- Bila demo gagal start, catat galatnya dan lapor. Jangan perbaiki kode.

Baca:
- `CLAUDE.md`;
- §11.2 di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/status/uji-14b/p11-1k/laporan.md`.

Aturan:
- DB nyata tidak disentuh (skrip demo menolak `%APPDATA%\Works`).
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

**Titik berhenti:** demo terbuka + PR daftar uji terbuka. Pemilik menguji dan mengisi kolom hasil.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit, gerbang akhir P11. 11.2 adalah demo dan uji ulang oleh pemilik. Sesudahnya 11.3 laporan akhir, lalu gerbang §3.6 / `rencana-14b-lanjutan.md`. Main chat (Opus) memeriksa dan merge. Balas bahasa Indonesia, ringkas.
