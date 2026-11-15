# p14bl-l3-15-dialog-export

- **Judul:** 14b-L L3.15 Dialog Export percakapan
- **Branch:** `fase-14b-l3-15-dialog-export`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 3c-4 (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git merge --ff-only origin/main`.

Baca: `docs/design/rencana-14b-lanjutan.md` §5 L3 (L3.15) dan L0.7 (`export`: Markdown/PDF/HTML, "Use chapters as headings", rentang pesan, modal kecil 480px); keputusan K13; berkas yang sudah ada: `lib/chat-export.ts`, `components/chat-export-dialog.tsx`, `components/conversation-menu.tsx`.

Kerjakan:
- Audit dulu: bandingkan dialog yang ada dengan acuan L0.7 dan mockup; tulis selisihnya di laporan sebelum mengubah kode.
- Tutup selisih: format, opsi chapters menjadi heading (chapters pasca-audit 3.4), rentang pesan, ukuran modal.
- Item Export di menu ⋯ percakapan (K13), bila belum ada.

Selesai bila:
- vitest `chat-export` (chapters → heading, rentang) dan dialog; vitest lain di folder terkait hijau; lint bersih;
- uji Electron terang + gelap 1280: buka dari menu ⋯, ekspor Markdown ke folder sementara (PNG di `docs/status/uji-14b-l/l3-15/`);
- laporan `docs/status/uji-14b-l/l3-15/laporan.md`;
- PR terbuka.

Batas: `lib/chat-export.ts`, `components/chat-export-dialog.tsx`, `components/conversation-menu.tsx`, tes. Jangan ubah `routes/chat.tsx` (L5.2 batch ini), backend. Ekspor PDF yang butuh backend baru: titik berhenti.

**Titik berhenti:** selisih dengan L0.7 yang butuh keputusan visual/teks; format butuh backend baru; item menu ⋯ ada di `routes/chat.tsx`.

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
