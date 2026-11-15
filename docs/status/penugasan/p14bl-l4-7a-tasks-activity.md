# p14bl-l4-7a-tasks-activity

- **Judul:** 14b-L L4.7a Tasks segmen + Activity
- **Branch:** `fase-14b-l4-7a-tasks-activity`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 3c-3 (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §5 L4 (L4.7, bagian a), §7; baris `11e` di `docs/design/rencana-14b.md`; mockup seksi Tasks bila ada; hasil 11.2t0–t2 (Tasks sudah bergaya Settings).

Kerjakan (L4.7a saja; editor workflow + audit = L4.7b, bukan di sini):
- Segmen Tasks: Scheduled, Reminders, Workflows, Activity (≤ 5 segmen). Audit log hanya tampil di Developer mode.
- Activity memuat run subagen dan agent coding; item dibentuk dari `kind` + `summary`; detail kode di dialog.

Selesai bila:
- vitest: segmen (Audit log hanya Developer mode), Activity berisi run subagen + agent coding, dialog detail; vitest lain hijau; lint bersih;
- uji Electron nyata terang + gelap 1280 (seed punya run subagen/agent coding; lihat seed L1.1/L1.3) (PNG di `docs/status/uji-14b-l/l4-7a/`);
- laporan `docs/status/uji-14b-l/l4-7a/laporan.md`;
- PR terbuka.

Batas: `routes/tasks.tsx`, `components/tasks/*` (activity, log-tabs), tes. Backend hanya bila data run subagen/agent coding belum ada di API Activity: berhenti dan lapor dulu.

**Titik berhenti:** API Activity tidak memuat run subagen/agent coding; teks/visual baru di luar mockup.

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
