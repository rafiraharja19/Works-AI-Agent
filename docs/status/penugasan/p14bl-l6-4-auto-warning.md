# p14bl-l6-4-auto-warning

- **Judul:** 14b-L L6.4 Peringatan Auto ke `app_settings`
- **Branch:** `fase-14b-l6-4-auto-warning`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 3c-1 (2026-11-15), setelah CI-1 merge

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §2, §5 L6 (L6.4), §6 baris "14b.12 / 45 Auto"; baris `B3d` di `docs/design/rencana-14b.md`; `services/agent/routers/ui_settings.py` dan `services/agent/store/app_settings.py` (field `auto_mode_warning_ack` sudah ada); `services/agent/docs/api-endpoints.md`.

Kerjakan: `apps/ui/src/lib/work-mode.ts` — `autoWarningSeen`/`markAutoWarningSeen` tidak lagi memakai `localStorage` sebagai sumber. Sumber = `auto_mode_warning_ack` di endpoint UI settings (B3d). Migrasi sekali: bila `localStorage["works.auto-mode-warned"] === "1"` dan server masih false, tulis `true` ke server, lalu hapus kunci lokal. Kunci lokal dihapus juga bila server sudah true. Tanpa migrasi DB. Pemanggil (`chat-mode-picker.tsx` dll.) disesuaikan bila fungsi menjadi async; perilaku tampilan peringatan sama.

Selesai bila: vitest (server false → peringatan tampil; ack → server ditulis; kunci lokal "1" → dipindah ke server + dihapus; server tak terjangkau → peringatan tetap tampil dan tidak crash) hijau; vitest lain hijau; `npm run lint` tanpa galat; laporan `docs/status/uji-14b-l/l6-4/laporan.md`; PR terbuka. Tanpa uji Electron (cukup vitest).

Batas: `lib/work-mode.ts`, pemanggilnya (hanya penyesuaian panggilan), klien API settings di `lib/` bila perlu, tes. Jangan ubah backend (field dan endpoint sudah ada; bila ternyata belum bisa ditulis → titik berhenti), `styles.css`, teks peringatan.

**Titik berhenti (berhenti dan lapor ke main chat):** endpoint B3d tidak menerima `auto_mode_warning_ack` atau butuh perubahan backend; perubahan async memaksa mengubah alur UI peringatan; lebih dari 6 berkas.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri;
- aturan lint token UI: tanpa `text-sm`/`text-xs` dsb., radius arbitrer, `shadow-lg`, `bg-secondary`/`bg-muted`/`bg-white`, cincin fokus manual; jalankan `design-tokens.test.ts` + `npm run lint` (apps/ui) sebelum push;
- `apps/ui/src/lib/api.ts` memicu CI backend + UI (berkas lintas lapisan); hindari mengubahnya bila klien settings sudah ada di berkas lain;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan; tanpa force push. Bila PR bentrok dengan `main`: `git merge origin/main`, bukan rebase.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Pemilik (2026-11-15) memilih batch kecil 3c-1 (L3.2, L4.3, L6.4) untuk menguji alur CI-1 (path filter, job `ci-ok`). Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
