# p14bl-l3-8-search-settings

- **Judul:** 14b-L L3.8 Search settings
- **Branch:** `fase-14b-l3-8-search-settings`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 3c-3 (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §5 L3 (L3.8), §7; baris `13f` di `docs/design/rencana-14b.md`; mockup seksi Settings (sidebar pane).

Kerjakan:
- Kolom "Search settings" di atas daftar pane di modal Settings.
- `apps/ui/src/lib/settings-index.ts` (baru): indeks label pane, kartu, dan opsi (diambil dari struktur pane yang ada, bukan daftar manual yang mudah basi bila bisa).
- Memilih hasil: pindah ke pane, gulir ke target, sorot sebentar (token motion, hormati reduced motion). Keyboard: panah + Enter, Esc mengosongkan.

Selesai bila:
- vitest indeks (pane/kartu/opsi ditemukan, tidak ada entri yatim) dan navigasi; vitest lain hijau; lint bersih;
- uji Electron nyata terang + gelap 1280: cari, pilih, sorot (PNG di `docs/status/uji-14b-l/l3-8/`);
- laporan `docs/status/uji-14b-l/l3-8/laporan.md`;
- PR terbuka.

Batas: `routes/settings.tsx`, `lib/settings-index.ts`, penanda id/anchor minimal di pane bila diperlukan (catat), tes. Jangan ubah isi pane lain selain anchor; jangan ubah `access-section`/pane MCP (L3.6).

**Titik berhenti:** mockup tidak menggambar kolom pencarian/sorotan (kirim usulan + PNG); butuh mengubah > 10 berkas pane untuk anchor.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- maks. 3 sesi uji Electron bersamaan di mesin ini (batch 3c-3 punya 5 sesi): bila uji Electron gagal karena beban/port, tunggu dan ulangi, jangan longgarkan tes;
- aturan lint token UI: tanpa `text-sm`/`text-xs` dsb., radius arbitrer, `shadow-lg`, `bg-secondary`/`bg-muted`/`bg-white`, cincin fokus manual, `duration-<angka>` (pakai token motion); jalankan `design-tokens.test.ts`, `motion.test.ts`, dan `npm run lint` (apps/ui) sebelum push;
- **setiap teks UI baru atau keputusan visual di luar mockup**: berhenti dan lapor ke main chat dengan opsi (rekomendasi pertama) + tangkapan layar; jangan memutuskan sendiri;
- tes supervisor/backend lokal: matikan proses `python -m supervisor.process` yang tertinggal dari sesi Anda sendiri setelah selesai; jangan sentuh proses di `D:\actions-runner\...`;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan dan selesaikan sampai push dalam satu giliran; tanpa force push. Bila PR bentrok dengan `main`: `git merge origin/main`, bukan rebase.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Batch 3c-3 dipilih pemilik 2026-11-15: L3.6, L3.8, L4.7a, L6.1, L6.3, lima sesi paralel dengan berkas terpisah. Mockup `docs/design/mockup-14b.html` sumber kebenaran; pemilik memutuskan setiap pilihan visual/teks di luar mockup. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
