# p14bl-l6-1-notfound

- **Judul:** 14b-L L6.1 NotFound + errorComponent per route
- **Branch:** `fase-14b-l6-1-notfound`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 3c-3 (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §5 L6 (L6.1), §7; baris `12d` di `docs/design/rencana-14b.md`; komponen `EmptyState` (L2.6) dan FeatureBoundary 14b.5b.

Kerjakan:
- `NotFoundPage`: ikon, satu kalimat, tombol "Go to Chat" (teks dari rencana 12d; teks lain baru → tanya).
- `errorComponent` per route (TanStack Router) memakai pola galat yang ada.
- Percakapan tak dikenal (`?c=<id tak ada>`) → landing, dan parameter `c` dibersihkan (`replace`).

Selesai bila:
- vitest: rute tak dikenal → NotFound, `c` tak dikenal → landing + URL bersih, errorComponent menangkap galat route; vitest lain hijau; lint bersih;
- uji Electron nyata terang + gelap 1280: rute acak dan `c` acak (PNG di `docs/status/uji-14b-l/l6-1/`);
- laporan `docs/status/uji-14b-l/l6-1/laporan.md`;
- PR terbuka.

Batas: `routes/*` (router, `chat.tsx` hanya penanganan parameter `c`), komponen NotFound, tes. Sesi lain batch ini tidak memegang `routes/chat.tsx`; jangan ubah bagian lain berkas itu.

**Titik berhenti:** kalimat NotFound/galat route tidak ada di rencana/mockup; perubahan router memengaruhi Electron deep link (`apps/desktop`).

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
