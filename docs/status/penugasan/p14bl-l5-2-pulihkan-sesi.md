# p14bl-l5-2-pulihkan-sesi

- **Judul:** 14b-L L5.2 Pulihkan keadaan sesi
- **Branch:** `fase-14b-l5-2-pulihkan-sesi`
- **Model / effort:** claude-sonnet-5-5 / high
- **Batch:** 14b-L gelombang 3c-4 (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git merge --ff-only origin/main`.

Baca: `docs/design/rencana-14b-lanjutan.md` §5 L5 (L5.2) dan L1.2 (endpoint `GET /api/conversations/{id}/session-state`); laporan/PR L1.2 (cari `session-state` di `services/agent` dan `apps/ui/src/lib`).

Kerjakan:
- Saat percakapan dibuka (termasuk muat ulang dengan `?c=`), UI membaca `session-state` dan memulihkan data yang dikembalikan endpoint (subagen, tugas latar, todos, goal, preferensi, sesuai yang tersedia).
- Data yang tidak ada di endpoint tidak dipalsukan; catat di laporan.
- Jangan merusak perbaikan L6.1b (PR 590): `?c=` hanya dianggap tak dikenal bila backend 404 tanpa pesan.

Selesai bila:
- vitest: pemulihan tiap jenis data dari respons tiruan, respons kosong, galat endpoint (tetap bisa chat); `not-found.test.tsx` dan `chat-slash-hint.test.tsx` tetap lulus (per berkas); lint bersih;
- uji Electron terang + gelap 1280: buat keadaan (mis. todos/goal), muat ulang, keadaan kembali; lalu `node apps/desktop/test/activity-interaksi.mjs` sekali (PNG di `docs/status/uji-14b-l/l5-2/`);
- laporan `docs/status/uji-14b-l/l5-2/laporan.md`;
- PR terbuka.

Batas: `routes/chat.tsx` (hanya pemanggilan pemulihan saat buka percakapan), store/klien API terkait, tes. Backend hanya bila endpoint L1.2 belum ada atau rusak: berhenti dan lapor dulu. Sesi lain batch ini tidak memegang `routes/chat.tsx`.

**Titik berhenti:** endpoint L1.2 tidak ada/tidak memuat data yang dibutuhkan; perlu migrasi atau skema baru (keputusan pemilik).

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
