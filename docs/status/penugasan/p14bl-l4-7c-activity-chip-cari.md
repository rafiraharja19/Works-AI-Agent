# p14bl-l4-7c-activity-chip-cari

- **Judul:** 14b-L L4.7c Activity: chip kategori + cari
- **Branch:** `fase-14b-l4-7c-activity-chip-cari`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 3c-5 (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git merge --ff-only origin/main`.

Baca: `docs/design/rencana-14b-lanjutan.md` §5 L4 (L4.7); laporan L4.7a (`docs/status/uji-14b-l/l4-7a/laporan.md`, PR 588: elemen mockup Activity yang belum dibuat); mockup seksi Tasks › Activity.

Kerjakan:
- Chip kategori dan kolom cari di segmen Activity sesuai mockup (pola cari L3.6/L3.7a: "N of M", "No results").
- Kategori diambil dari `kind` item Activity yang sudah ada; tanpa endpoint baru.

Selesai bila:
- vitest: chip per kategori, cari, gabungan chip + cari, tidak ada hasil; vitest `components/tasks` hijau; lint bersih;
- uji Electron terang + gelap 1280 (seed L4.7a) (PNG di `docs/status/uji-14b-l/l4-7c/`);
- laporan `docs/status/uji-14b-l/l4-7c/laporan.md`;
- PR terbuka.

Batas: komponen Activity di `components/tasks/*`, `routes/tasks.tsx` bila perlu, tes. Jangan ubah segmen lain Tasks, Notifications, backend.

**Titik berhenti:** label chip/teks tidak ada di mockup; kategori butuh data yang belum ada di API.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- maks. 3 sesi uji Electron bersamaan di mesin ini (batch 3c-5 punya 5 sesi): bila uji Electron gagal karena beban/port, tunggu dan ulangi, jangan longgarkan tes;
- **uji bertahap (wajib):** jangan jalankan suite penuh lokal; uji per berkas yang diubah, lalu vitest per folder dengan `--maxWorkers=2`, satu per satu; suite penuh = CI. Uji Electron per skenario satu jendela. Catat + commit+push tiap fase uji (laptop pemilik pernah mati VIDEO_TDR_FAILURE karena beban uji);
- aturan lint token UI: tanpa `text-sm`/`text-xs` dsb., radius arbitrer, `shadow-lg`, `bg-secondary`/`bg-muted`/`bg-white`, cincin fokus manual, `duration-<angka>` (pakai token motion); jalankan `design-tokens.test.ts`, `motion.test.ts`, dan `npm run lint` (apps/ui) sebelum push;
- **setiap teks UI baru atau keputusan visual di luar mockup**: berhenti dan lapor ke main chat dengan opsi (rekomendasi pertama) + tangkapan layar; jangan memutuskan sendiri;
- tes supervisor/backend lokal: matikan proses `python -m supervisor.process` yang tertinggal dari sesi Anda sendiri setelah selesai; jangan sentuh proses di `D:\actions-runner\...`;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan dan selesaikan sampai push dalam satu giliran; tanpa force push. Bila PR bentrok dengan `main`: `git merge origin/main`, bukan rebase.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Batch 3c-5 disiapkan 2026-11-15: L4.4a, L3.7b, L6.2, L5.5, L4.7c, berkas terpisah. Mockup `docs/design/mockup-14b.html` sumber kebenaran; pemilik memutuskan setiap pilihan visual/teks di luar mockup. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
