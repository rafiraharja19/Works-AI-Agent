# p14bl-l5-4-menu-side-chat

- **Judul:** 14b-L L5.4 Menu tata letak side chat
- **Branch:** `fase-14b-l5-4-menu-side-chat`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 3c-4 (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git merge --ff-only origin/main`.

Baca: `docs/design/rencana-14b-lanjutan.md` §5 L5 (L5.4) dan L0.6 (`side-chat-tata-letak`); mockup seksi side chat; berkas `components/side-chat-layout-menu.tsx`, `components/side-chat-layout.tsx`.

Kerjakan:
- Visual menu tata letak side chat dan posisi kontrol lain disesuaikan ke gaya v3 sesuai acuan L0.6 dan mockup.
- Perilaku tidak berubah (pilihan tata letak, shortcut, penyimpanan pilihan tetap sama).

Selesai bila:
- vitest `side-chat-layout.test.tsx` dan tes menu lulus (per berkas), tanpa mengubah assertion perilaku; lint bersih;
- uji Electron terang + gelap 1280: menu terbuka, tiap pilihan tata letak (PNG di `docs/status/uji-14b-l/l5-4/`);
- laporan `docs/status/uji-14b-l/l5-4/laporan.md` dengan perbandingan mockup vs hasil;
- PR terbuka.

Batas: `components/side-chat-layout-menu.tsx`, `components/side-chat-layout.tsx`, tes. Jangan ubah `chat-side-chat.tsx` kecuali posisi kontrol menu (catat), `routes/chat.tsx`, jendela OS side chat (L5.5).

**Titik berhenti:** mockup/L0.6 diam atau bertentangan soal visual menu (kirim opsi + PNG); penyesuaian butuh mengubah perilaku.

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
