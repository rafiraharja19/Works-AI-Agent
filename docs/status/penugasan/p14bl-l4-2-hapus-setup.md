# p14bl-l4-2-hapus-setup

- **Judul:** 14b-L L4.2 Hapus wizard setup
- **Branch:** `fase-14b-l4-2-hapus-setup`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 3c-2 (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §5 L4 (L4.2), §7; baris `3b` di `docs/design/rencana-14b.md`; komponen kartu peringatan L2.5.

Kerjakan:
- Hapus route `/setup`, `setup-page.tsx`, `lib/setup-flag.ts`, dan pemakainya. `routes/index.tsx` selalu ke `/chat`.
- `SetupBanner` di landing memakai kartu peringatan L2.5 dan membuka Settings › Models & keys (id section saat ini; lihat L3.2 PR 573).
- Tautan lain ke `/setup` (sidebar, Inbox, notifikasi, Electron `apps/desktop`): alihkan ke Settings › Models & keys; daftar di laporan.
- Uji Electron lama yang membuka `/setup` (`apps/desktop/test/*.mjs`, grep `setup`): perbarui, jangan dihapus tanpa alasan.

Selesai bila:
- vitest: tanpa kunci → banner tampil, dengan kunci → tidak; `/` → `/chat`; vitest lain hijau; lint bersih;
- uji Electron nyata terang + gelap 1280: landing tanpa kunci (banner), klik banner membuka Models & keys (PNG di `docs/status/uji-14b-l/l4-2/`);
- laporan `docs/status/uji-14b-l/l4-2/laporan.md`;
- PR terbuka.

Batas: berkas setup, `routes/index.tsx`, `setup-banner.tsx`, tautan ke `/setup`, tes. Jangan ubah `chat-landing-state.tsx` selain pemasangan banner, `routes/chat.tsx`, backend.

**Titik berhenti:** backend atau Electron bergantung pada flag setup; teks banner berubah dari yang ada (tanya pemilik lewat main chat).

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
