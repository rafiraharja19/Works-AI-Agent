# p14bl-l5-1-ringkasan-giliran

- **Judul:** 14b-L L5.1 Ringkasan giliran Worked for Ns
- **Branch:** `fase-14b-l5-1-ringkasan-giliran`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 3c-2 (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §5 L5 (L5.1), §7; keputusan tabel 6 baris 92 di `docs/design/rencana-14b.md`; pasca-audit 7.5 (tooltip `.usage` action row) di `docs/design/rencana-perbaikan-pasca-audit-14b.md`; mockup seksi activity/action row.

Kerjakan:
- Ringkasan giliran hanya "Worked for Ns" bila grup aktivitas ada (tanpa grup: tidak ada ringkasan).
- Token dan biaya pindah ke tooltip `.usage` di action row. Bila `cost_usd` NULL: "$0" + "Price not set for this model" (teks sudah diputuskan).
- Durasi dari angka backend (bukan hitungan klien).
- Komponen ringkasan/action row pesan (cari `Worked for` dan `usage` di `apps/ui/src/components`).

Selesai bila:
- vitest: dengan/tanpa grup aktivitas, `cost_usd` NULL, durasi backend; vitest lain hijau; lint bersih;
- uji Electron nyata terang + gelap 1280 (percakapan seed dengan aktivitas): ringkasan + tooltip (PNG di `docs/status/uji-14b-l/l5-1/`); `npm run test:activity-interaksi` tetap hijau;
- laporan `docs/status/uji-14b-l/l5-1/laporan.md`;
- PR terbuka.

Batas: komponen ringkasan giliran + action row + tes. Jangan ubah `routes/chat.tsx`, `chat-dock.tsx` (L6.5), backend.

**Titik berhenti:** backend tidak mengirim durasi/biaya per giliran; tata letak tooltip tidak digambar mockup.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- maks. 3 sesi uji Electron bersamaan di mesin ini (batch 3c-2 punya 5 sesi): bila uji Electron gagal karena beban/port, tunggu dan ulangi, jangan longgarkan tes;
- aturan lint token UI: tanpa `text-sm`/`text-xs` dsb., radius arbitrer, `shadow-lg`, `bg-secondary`/`bg-muted`/`bg-white`, cincin fokus manual, `duration-<angka>` (pakai token motion); jalankan `design-tokens.test.ts`, `motion.test.ts`, dan `npm run lint` (apps/ui) sebelum push;
- **setiap teks UI baru atau keputusan visual di luar mockup**: berhenti dan lapor ke main chat dengan opsi (rekomendasi pertama) + tangkapan layar; jangan memutuskan sendiri;
- tes supervisor/backend lokal: matikan proses `python -m supervisor.process` yang tertinggal dari sesi Anda sendiri setelah selesai; jangan sentuh proses di `D:\actions-runner\...`;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan dan selesaikan sampai push dalam satu giliran; tanpa force push. Bila PR bentrok dengan `main`: `git merge origin/main`, bukan rebase.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Batch 3c-2 dipilih pemilik 2026-11-15: L3.3, L5.1, L4.2, L6.5, L7.4, lima sesi paralel dengan berkas terpisah. Mockup `docs/design/mockup-14b.html` sumber kebenaran; pemilik memutuskan setiap pilihan visual/teks di luar mockup. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
