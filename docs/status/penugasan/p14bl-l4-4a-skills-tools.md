# p14bl-l4-4a-skills-tools

- **Judul:** 14b-L L4.4a Halaman Skills & tools: kerangka + Installed
- **Branch:** `fase-14b-l4-4a-skills-tools`
- **Model / effort:** claude-sonnet-5-5 / high
- **Batch:** 14b-L gelombang 3c-5 (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git merge --ff-only origin/main`.

Baca: `docs/design/rencana-14b-lanjutan.md` §5 L4 (L4.4) dan L0.3 (acuan halaman); baris `11a` di `docs/design/rencana-14b.md`; mockup seksi Skills & tools; komponen `ToolList` (L2.2) dan `ListToolbar` (L2.1).

Kerjakan (L4.4a saja; tab Catalog/Waiting/Sources = L4.4b, bukan di sini):
- Halaman Skills & tools dengan tab Installed / Catalog / Waiting / Sources; hanya tab Installed yang diisi. Tab lain: kerangka kosong memakai `EmptyState` yang ada, tanpa teks baru (bila butuh teks baru: titik berhenti).
- Installed menggabungkan isi Developer › Tools, Knowledge › Skills, dan Settings › Plugins & skills (memakai `ToolList`/`ListToolbar`).
- Tautan lama dialihkan ke halaman baru (route redirect + alias section Settings bila ada), tidak ada tautan mati.

Selesai bila:
- vitest: halaman + tab, Installed memuat tiga sumber, pengalihan tiap tautan lama; vitest per folder terkait hijau; lint bersih;
- uji Electron terang + gelap 1280: buka halaman, tab Installed, buka tautan lama (PNG di `docs/status/uji-14b-l/l4-4a/`);
- laporan `docs/status/uji-14b-l/l4-4a/laporan.md` (daftar tautan lama + tujuan);
- PR terbuka.

Batas: `routes/knowledge.tsx`, `components/knowledge/*`, route halaman baru, `components/settings/plugins-section.tsx`, bagian Tools di `components/settings/developer-section.tsx`, alias di `routes/settings.tsx`, sidebar nav bila perlu, tes. Jangan ubah `webhooks-card.tsx`/`tool-hooks-card.tsx` (L3.7b), `access-section.tsx`, `routes/chat.tsx`, backend.

**Titik berhenti:** mockup tidak menggambar halaman/tab ini; teks baru; perlu menghapus fitur yang tidak punya padanan di halaman baru (lapor dulu).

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
