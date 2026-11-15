# p14bl-l3-7b-cari-webhooks-hooks

- **Judul:** 14b-L L3.7b Cari/filter Webhooks + Tool hooks
- **Branch:** `fase-14b-l3-7b-cari-webhooks`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 3c-5 (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git merge --ff-only origin/main`.

Baca: `docs/design/rencana-14b-lanjutan.md` §5 L3 (L3.7); baris `13e` di `docs/design/rencana-14b.md`; hasil L3.7a (PR 592: kolom cari + "N of M" + filter, muncul hanya bila > 10 baris, teks "No results"; pola teks "Search rules…" disetujui pemilik).

Kerjakan:
- Pola L3.7a dipakai ulang untuk daftar Webhooks dan Tool hooks: kolom cari bila > 10 baris, hitungan "N of M", filter bila datanya punya kategori.
- Placeholder mengikuti pola L3.7a: "Search webhooks…", "Search hooks…" (pola sudah disetujui; teks lain baru → tanya).

Selesai bila:
- vitest: ambang 10 vs 11, cari, tidak ada hasil, filter (bila ada) per daftar; vitest folder settings hijau; lint bersih;
- uji Electron terang + gelap 1280 dengan data > 10 baris (PNG di `docs/status/uji-14b-l/l3-7b/`);
- laporan `docs/status/uji-14b-l/l3-7b/laporan.md`;
- PR terbuka.

Batas: `components/settings/webhooks-card.tsx`, `components/settings/tool-hooks-card.tsx`, tes. Jangan ubah `developer-section.tsx` (L4.4a), backend.

**Titik berhenti:** daftar ini tidak pernah > 10 baris di data nyata (lapor, tetap kerjakan bila murah); filter butuh teks kategori baru.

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
