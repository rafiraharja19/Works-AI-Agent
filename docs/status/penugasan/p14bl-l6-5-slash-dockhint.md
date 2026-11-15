# p14bl-l6-5-slash-dockhint

- **Judul:** 14b-L L6.5 Umpan balik slash lewat DockHint
- **Branch:** `fase-14b-l6-5-slash-dockhint`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 3c-2 (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §5 L6 (L6.5), §7; keputusan tabel 6 baris 56 di `docs/design/rencana-14b.md`; komponen DockHint (`chat-dock.tsx` atau sekitarnya); mockup seksi dock/composer.

Kerjakan:
- Perintah `/model`, `/goal`, `/learn`, `/bg` tanpa argumen dan `/compact` saat sibuk memberi umpan balik lewat DockHint di atas composer, tanpa toast.
- Cari penangan slash (grep `"/compact"`, `"/goal"` di `apps/ui/src`). Ubah hanya jalur umpan baliknya.
- Teks hint: pakai teks yang sudah ada di kode/mockup. Bila harus menulis teks baru, berhenti dan kirim usulan ke main chat (rekomendasi pertama).

Selesai bila:
- vitest per perintah (hint tampil, tanpa toast, hilang saat mengetik/kirim sesuai pola DockHint); vitest lain hijau; lint bersih;
- uji Electron nyata terang + gelap 1280 untuk minimal `/model` dan `/compact` sibuk (PNG di `docs/status/uji-14b-l/l6-5/`);
- laporan `docs/status/uji-14b-l/l6-5/laporan.md`;
- PR terbuka.

Batas: penangan slash, DockHint, tes. Jangan ubah ringkasan giliran/action row (L5.1), `routes/chat.tsx` (bila penangan ada di sana: berhenti dan lapor), backend.

**Titik berhenti:** penangan slash ada di `routes/chat.tsx`; teks hint baru dibutuhkan.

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
