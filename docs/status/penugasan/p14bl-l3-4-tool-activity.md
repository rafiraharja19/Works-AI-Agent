# p14bl-l3-4-tool-activity

- **Judul:** 14b-L L3.4 Tool activity Collapsed/Expanded
- **Branch:** `fase-14b-l3-4-tool-activity`
- **Model / effort:** claude-sonnet-5-5 / high
- **Batch:** 14b-L gelombang 3b (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §2, §5 L3 (L3.4); `docs/status/uji-14b-l/l0-2/laporan.md` (permukaan 10 Tool activity) + `docs/design/mockup-14b-spec/settings-lanjutan.md` (`data-st="act-collapsed"`, `act-expanded`); accordion activity dari pasca-audit 7.1 (cari komponen accordion aktivitas giliran di `apps/ui/src/components/activity/`); `docs/design/apple-design.md`.

Kerjakan: setelan "Tool activity" (Collapsed/Expanded, kontrol sesuai mockup, mis. Segmented P4) di pane Settings yang ditunjuk mockup; disimpan di `app_settings` lewat endpoint/pola setelan yang sudah ada (tanpa migrasi; bila kunci baru butuh migrasi: berhenti). Setelan mengatur keadaan awal accordion activity giliran (pesan baru dan saat percakapan dibuka); pengguna tetap bisa membuka/menutup per giliran. Simpan otomatis (pola L2.4).

Selesai bila: vitest (default, ubah setelan, keadaan awal accordion mengikuti, toggle per giliran tetap jalan) hijau; tes backend bila menambah kunci setelan (`run_offline_tests.py` 0 gagal); `npm run lint` tanpa galat; uji Electron nyata (1 slot) terang + gelap; tangkapan di `docs/status/uji-14b-l/l3-4/`; laporan `docs/status/uji-14b-l/l3-4/laporan.md`; PR terbuka.

Batas: satu pane Settings, komponen accordion activity (hanya keadaan awal), validasi kunci setelan di backend bila perlu. Jangan sentuh `delegation-rows.tsx` (L5.3), `chat-artifact-webapp.tsx` (L5.6), `routes/chat.tsx`, `chat-composer.tsx`, `styles.css`.

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual/teks di luar mockup; perlu migrasi; lebih dari 8 berkas.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- aturan lint token UI: tanpa `text-sm`/`text-xs` dsb., radius arbitrer, `shadow-lg`, `bg-secondary`/`bg-muted`/`bg-white`; jalankan `design-tokens.test.ts` + `npm run lint` (apps/ui) sebelum push;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF; push tiap kemajuan; tanpa force push. Bila PR bentrok dengan `main`: `git merge origin/main`, bukan rebase.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Pemilik (2026-11-15) meminta sisa 14b-L dijalankan paralel semaksimal mungkin; uji Electron paling banyak 3 sesi bersamaan. Mockup sumber kebenaran; pemilik memutuskan setiap pilihan visual/teks di luar mockup. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
