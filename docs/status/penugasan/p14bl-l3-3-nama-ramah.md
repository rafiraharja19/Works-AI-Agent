# p14bl-l3-3-nama-ramah

- **Judul:** 14b-L L3.3 Nama ramah di Settings
- **Branch:** `fase-14b-l3-3-nama-ramah`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 3c-2 (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §5 L3 (L3.3), §7; baris `4g` di `docs/design/rencana-14b.md`; `docs/design/apple-design.md`; mockup seksi Settings › Models & keys bila ada.

Kerjakan:
- Kapabilitas model di Settings ditampilkan sebagai daftar terstruktur (label + nilai), bukan JSON/teks mentah.
- ID mentah (`model_id`, `provider_id`, ref `env:`, ID MCP/subagen/plugin, `worktree_id`) diganti nama ramah yang sudah ada di data (nama tampilan provider/model/server/profil). ID asli hanya di bagian detail (mis. baris detail/tooltip yang sudah ada).
- Berkas utama `components/settings/providers-section.tsx`, `usage-section.tsx`. Pane lain yang menampilkan ID mentah: catat di laporan, ubah hanya bila ≤ 3 berkas tambahan.

Selesai bila:
- vitest baru: kapabilitas terstruktur, nama ramah tampil, ID hanya di detail; vitest lain hijau; lint bersih;
- uji Electron nyata terang + gelap 1280: Models & keys dan Usage (PNG di `docs/status/uji-14b-l/l3-3/`);
- laporan `docs/status/uji-14b-l/l3-3/laporan.md` (daftar tempat ID diganti);
- PR terbuka.

Batas: `components/settings/**` pane terkait + tes. Jangan ubah backend, `routes/chat.tsx`, `styles.css`.

**Titik berhenti:** nama ramah tidak tersedia di data (butuh backend); format daftar kapabilitas tidak digambar mockup (tanya pemilik lewat main chat).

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
