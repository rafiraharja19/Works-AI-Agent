# p14bl-l6-3-kotak-galat

- **Judul:** 14b-L L6.3 Kotak galat chat memakai describeError
- **Branch:** `fase-14b-l6-3-kotak-galat`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 3c-3 (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §5 L6 (L6.3), §7; `describeError` (L2.7) dan kode galat L1.4; mockup seksi galat chat bila ada.

Kerjakan:
- Kotak galat jawaban chat memakai `describeError`: judul mengikuti penyebab (kode galat), bukan teks generik.
- Timeout: "Took longer than 15 min" + Retry (teks dari rencana).
- Retry yang ada tetap berfungsi.

Selesai bila:
- vitest per jenis galat (timeout, galat berkode, galat tak dikenal); vitest lain hijau; lint bersih;
- uji Electron nyata terang + gelap 1280 (seed percakapan dengan galat; tambah di folder demo sendiri bila perlu) (PNG di `docs/status/uji-14b-l/l6-3/`);
- laporan `docs/status/uji-14b-l/l6-3/laporan.md`;
- PR terbuka.

Batas: komponen kotak galat chat + tes. Jangan ubah `routes/chat.tsx` (L6.1), `describeError` kecuali menambah kode yang hilang (catat), backend.

**Titik berhenti:** judul untuk kode galat tertentu belum ada di `describeError`/mockup (kirim usulan teks); kotak galat ada di `routes/chat.tsx`.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- maks. 3 sesi uji Electron bersamaan di mesin ini (batch 3c-3 punya 5 sesi): bila uji Electron gagal karena beban/port, tunggu dan ulangi, jangan longgarkan tes;
- aturan lint token UI: tanpa `text-sm`/`text-xs` dsb., radius arbitrer, `shadow-lg`, `bg-secondary`/`bg-muted`/`bg-white`, cincin fokus manual, `duration-<angka>` (pakai token motion); jalankan `design-tokens.test.ts`, `motion.test.ts`, dan `npm run lint` (apps/ui) sebelum push;
- **setiap teks UI baru atau keputusan visual di luar mockup**: berhenti dan lapor ke main chat dengan opsi (rekomendasi pertama) + tangkapan layar; jangan memutuskan sendiri;
- tes supervisor/backend lokal: matikan proses `python -m supervisor.process` yang tertinggal dari sesi Anda sendiri setelah selesai; jangan sentuh proses di `D:\actions-runner\...`;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan dan selesaikan sampai push dalam satu giliran; tanpa force push. Bila PR bentrok dengan `main`: `git merge origin/main`, bukan rebase.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Batch 3c-3 dipilih pemilik 2026-11-15: L3.6, L3.8, L4.7a, L6.1, L6.3, lima sesi paralel dengan berkas terpisah. Mockup `docs/design/mockup-14b.html` sumber kebenaran; pemilik memutuskan setiap pilihan visual/teks di luar mockup. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
