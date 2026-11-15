# p14bl-l3-2-alias-section

- **Judul:** 14b-L L3.2 Alias section Settings dan section tak dikenal
- **Branch:** `fase-14b-l3-2-alias-section`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 3c-1 (2026-11-15), setelah CI-1 merge

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §2, §5 L3 (L3.2), §7; baris `4f` di `docs/design/rencana-14b.md` (§ tabel 4); `docs/design/apple-design.md`.

Kerjakan:
- `apps/ui/src/routes/settings.tsx`: alias `?section=keys` dihapus (komentar baris ±67 menjelaskan alias itu). `section` yang tidak dikenal (termasuk `keys`) → pane pertama, dan URL dinormalkan (`replace`, bukan entri riwayat baru).
- Semua pemanggil yang masih memakai `section=keys` (Inbox, notifikasi, wizard/SetupBanner, dll.; cari dengan `rg "section=keys|section: \"keys\"|'keys'" apps/ui/src`) diganti ke id section Models & keys yang sekarang. Daftar pemanggil dicatat di laporan.
- `apps/ui/src/routes/chat.tsx`: shortcut `mod+shift+o` dihapus beserta entrinya di daftar shortcut/bantuan bila ada. Ubah hanya bagian shortcut itu.

Selesai bila: vitest baru (section dikenal, `keys` dan section acak → pane pertama + URL dinormalkan, `mod+shift+o` tidak lagi terdaftar) hijau; vitest lain hijau; `npm run lint` tanpa galat; laporan `docs/status/uji-14b-l/l3-2/laporan.md` (daftar pemanggil yang diubah); PR terbuka. Tanpa uji Electron (perilaku routing; cukup vitest).

Batas: `routes/settings.tsx`, `routes/chat.tsx` (hanya shortcut), berkas pemanggil `section=keys` (hanya tautan), tes. Jangan ubah `styles.css`, backend, `components/settings/**` selain tautan.

**Titik berhenti (berhenti dan lapor ke main chat):** id section yang benar untuk Models & keys tidak jelas; ada pemanggil dari luar UI (Electron `apps/desktop`, backend, Telegram) yang memakai `section=keys`; lebih dari 10 berkas.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- aturan lint token UI: tanpa `text-sm`/`text-xs` dsb., radius arbitrer, `shadow-lg`, `bg-secondary`/`bg-muted`/`bg-white`, cincin fokus manual; jalankan `design-tokens.test.ts` + `npm run lint` (apps/ui) sebelum push;
- tes supervisor/backend lokal: matikan proses `python -m supervisor.process` yang tertinggal dari sesi Anda sendiri setelah selesai;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan; tanpa force push. Bila PR bentrok dengan `main`: `git merge origin/main`, bukan rebase.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Pemilik (2026-11-15) memilih batch kecil 3c-1 (L3.2, L4.3, L6.4) untuk menguji alur CI-1 (path filter, job `ci-ok`). Mockup sumber kebenaran; pemilik memutuskan setiap pilihan visual/teks di luar mockup. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
