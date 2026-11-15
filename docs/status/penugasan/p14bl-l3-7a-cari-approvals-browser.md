# p14bl-l3-7a-cari-approvals-browser

- **Judul:** 14b-L L3.7a Cari/filter aturan Approvals + Browser sites/Vault
- **Branch:** `fase-14b-l3-7a-cari-daftar`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 3c-4 (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git merge --ff-only origin/main`.

Baca: `docs/design/rencana-14b-lanjutan.md` §5 L3 (L3.7), §7; baris `13e` di `docs/design/rencana-14b.md`; mockup seksi Settings › Approvals & safety dan Browser; pola cari + filter yang sudah dipakai L3.6 (`Search servers…` + segmented) bila cocok.

Kerjakan (L3.7a saja; Skills/Plugins/Webhooks/Tool hooks/Tasks = L3.7b/c, bukan di sini):
- Kolom cari (dan filter bila datanya punya kategori) pada daftar aturan Approvals, daftar Browser sites, dan Vault.
- Kolom cari hanya tampil bila daftar > 10 baris (aturan 13e); hitungan "N of M" seperti L3.6 bila dipakai.
- Keadaan "tidak ada hasil" memakai teks yang sudah ada ("No results", keputusan pemilik L3.8).

Selesai bila:
- vitest: cari per daftar, ambang > 10 baris, tidak ada hasil; vitest lain di folder terkait hijau; lint bersih;
- uji Electron terang + gelap 1280 dengan seed > 10 aturan/situs (PNG di `docs/status/uji-14b-l/l3-7a/`);
- laporan `docs/status/uji-14b-l/l3-7a/laporan.md`;
- PR terbuka.

Batas: `components/settings/approvals-section.tsx`, `components/settings/browser-section.tsx`, tes. Jangan ubah `routes/settings.tsx`, pane lain, backend.

**Titik berhenti:** mockup tidak menggambar kolom cari di pane ini (kirim usulan + PNG); butuh komponen cari baru bersama (lapor, jangan buat di sini).

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- maks. 3 sesi uji Electron bersamaan di mesin ini (batch 3c-4 punya 5 sesi): bila uji Electron gagal karena beban/port, tunggu dan ulangi, jangan longgarkan tes;
- **uji bertahap (wajib):** jangan jalankan suite penuh lokal; uji per berkas yang diubah, lalu vitest per folder dengan `--maxWorkers=2`, satu per satu; suite penuh = CI. Uji Electron per skenario satu jendela. Catat + commit+push tiap fase uji (laptop pemilik pernah mati VIDEO_TDR_FAILURE karena beban uji);
- aturan lint token UI: tanpa `text-sm`/`text-xs` dsb., radius arbitrer, `shadow-lg`, `bg-secondary`/`bg-muted`/`bg-white`, cincin fokus manual, `duration-<angka>` (pakai token motion); jalankan `design-tokens.test.ts`, `motion.test.ts`, dan `npm run lint` (apps/ui) sebelum push;
- **setiap teks UI baru atau keputusan visual di luar mockup**: berhenti dan lapor ke main chat dengan opsi (rekomendasi pertama) + tangkapan layar; jangan memutuskan sendiri;
- tes supervisor/backend lokal: matikan proses `python -m supervisor.process` yang tertinggal dari sesi Anda sendiri setelah selesai; jangan sentuh proses di `D:\actions-runner\...`;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan dan selesaikan sampai push dalam satu giliran; tanpa force push. Bila PR bentrok dengan `main`: `git merge origin/main`, bukan rebase.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Batch 3c-4 disiapkan 2026-11-15: L3.7a, L3.11, L3.15, L5.2, L5.4, berkas terpisah. Mockup `docs/design/mockup-14b.html` sumber kebenaran; pemilik memutuskan setiap pilihan visual/teks di luar mockup. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
