# p14bl-l2-3-reorder-list

- **Judul:** 14b-L L2.3 ReorderList
- **Branch:** `fase-14b-l2-3-reorder-list`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 2b (2026-11-15), setelah L2.4 dan L2.8 merge

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §2, §5 L2 (L2.3); `docs/design/rencana-14b-l-paralel.md`; seksi urutan/reorder di `docs/design/mockup-14b-spec/settings-lanjutan.md` (acuan L0.2) dan `docs/status/uji-14b-l/l0-2/laporan.md`; `docs/design/apple-design.md` (motion, reduced motion).

Kerjakan: komponen `ReorderList` di `apps/ui/src/components/ui/reorder-list.tsx`:
- seret (pointer events) + keyboard (Space ambil, panah pindah, Space lepas, Esc batal);
- pengumuman `aria-live` tiap langkah;
- simpan otomatis lewat callback `onReorder` (pola L2.4, `lib/use-dirty.ts` bila cocok) + toast Undo dari Toaster L2.8 (Undo 5 dtk);
- motion 4.7 dan reduced motion.
Belum dipasang ke pane (pemakaian = L3.11).

Selesai bila: vitest (keyboard penuh, Esc batal, aria-live, Undo memulihkan urutan) hijau; `npm run lint` tanpa galat baru; laporan `docs/status/uji-14b-l/l2-3/laporan.md` (berkas, teks pengumuman, Belum/Tidak dicek); PR terbuka. Tanpa uji Electron.

Batas: `components/ui/reorder-list.tsx` (+ tes). Tanpa dependensi npm baru (bila terasa perlu pustaka: berhenti dan tanya). Jangan menambah token di `styles.css`. Ingat aturan lint token (radius, tipografi bertoken).

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual/teks di luar mockup (teks pengumuman aria-live: tulis Inggris singkat dan catat di laporan); dependensi baru; berkas di luar batas; lebih dari 8 berkas.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan; tanpa force push. Bila PR bentrok dengan `main`: `git merge origin/main`, bukan rebase.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Pemilik (2026-11-15) meminta sisa 14b-L dijalankan paralel semaksimal mungkin. Mockup adalah sumber kebenaran; pemilik memutuskan setiap pilihan visual. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
