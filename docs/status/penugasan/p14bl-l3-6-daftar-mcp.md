# p14bl-l3-6-daftar-mcp

- **Judul:** 14b-L L3.6 Daftar MCP ringkas + filter
- **Branch:** `fase-14b-l3-6-daftar-mcp`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 3c-3 (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §5 L3 (L3.6), §7; baris `13d` di `docs/design/rencana-14b.md`; mockup seksi Settings › Connectors/Access (server MCP) bila ada; komponen kit Settings (`PaneCard`/`Row`) dan daftar L2.1.

Kerjakan:
- Server MCP di Settings tampil sebagai daftar ringkas: nama, titik status, satu lencana. Detail (env, tool, galat) pindah ke sheet yang dibuka dari baris.
- Filter: Connected / Needs sign-in / Error / Pending (segmented atau komponen filter yang sudah ada).
- Berkas utama: pane yang menampilkan server MCP (`access-section.tsx` atau `connectors`; cari dengan grep `mcp` di `components/settings`).

Selesai bila:
- vitest: daftar, filter tiap status, sheet detail; vitest lain hijau; lint bersih;
- uji Electron nyata terang + gelap 1280 dengan seed berisi beberapa server MCP berbagai status (PNG di `docs/status/uji-14b-l/l3-6/`);
- laporan `docs/status/uji-14b-l/l3-6/laporan.md`;
- PR terbuka.

Batas: pane server MCP + tes. Jangan ubah `routes/settings.tsx` (L3.8), backend, form MCP (L4.5, belum).

**Titik berhenti:** mockup tidak menggambar daftar/sheet ini (kirim usulan + PNG ke main chat); status "Pending"/"Needs sign-in" tidak ada di data.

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
