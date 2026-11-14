# p14bl-l2-2-tool-list

- **Judul:** 14b-L L2.2 ToolList
- **Branch:** `fase-14b-l2-2-tool-list`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 2b (2026-11-15), setelah L2.1 merge

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §2, §5 L2 (L2.2); `docs/design/rencana-14b-l-paralel.md`; seksi daftar tool di `docs/design/mockup-14b-spec/settings-lanjutan.md` (acuan L0.2) dan `docs/status/uji-14b-l/l0-2/laporan.md`; `docs/design/apple-design.md`.

Kerjakan: komponen `ToolList` di `apps/ui/src/components/ui/tool-list.tsx` memakai `ListToolbar` (L2.1) untuk cari/filter. Deskripsi tool dari `apps/ui/src/lib/tool-descriptions.ts` (baru; nama tool dari backend/UI yang ada, teks Inggris singkat sentence case). Nama tool panjang dipotong ellipsis di 120 karakter. Pakai komponen P4 (hairline, Switch, IconButton) bila mockup memakainya. Belum dipasang ke pane (pemakaian = L3.x).

Selesai bila: vitest (cari, filter, tinggi/ellipsis, aksesibilitas) hijau; `npm run lint` (apps/ui) tanpa galat baru; laporan `docs/status/uji-14b-l/l2-2/laporan.md` (berkas, teks deskripsi baru, Belum/Tidak dicek); PR terbuka. Tanpa uji Electron.

Batas: `components/ui/tool-list.tsx` (+ tes), `lib/tool-descriptions.ts` (+ tes). Jangan menambah token di `styles.css` (token belum ada: berhenti). Ingat aturan lint token (radius, tipografi bertoken; tanpa `text-sm` dsb.).

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual/teks di luar mockup (deskripsi yang maknanya tidak jelas: tulis daftar di laporan, jangan menebak); berkas di luar batas; lebih dari 8 berkas.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan; tanpa force push. Bila PR bentrok dengan `main`: `git merge origin/main`, bukan rebase.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Pemilik (2026-11-15) meminta sisa 14b-L dijalankan paralel semaksimal mungkin. Mockup adalah sumber kebenaran; pemilik memutuskan setiap pilihan visual. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
