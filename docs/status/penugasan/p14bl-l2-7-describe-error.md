# p14bl-l2-7-describe-error

- **Judul:** 14b-L L2.7 describeError + errorFrom 422
- **Branch:** `fase-14b-l2-7-describe-error`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 3a (2026-11-15), setelah L1.4 merge

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §2, §5 L2 (L2.7), §6 baris 14b.12/84, §7; `services/agent/docs/kode-galat.md` (dari L1.4); `docs/status/uji-14b-l/l1-4/laporan.md`; kartu/kotak galat di `docs/design/mockup-14b-spec/` (L0.4 keadaan).

Kerjakan:
1. `apps/ui/src/lib/describe-error.ts`: satu peta `code` → `{ title, hint }` untuk semua kode di `kode-galat.md`; jatuh ke kode mentah (atau pesan aslinya) bila tak dikenal.
2. `errorFrom` untuk respons 422 FastAPI: `detail[]` dipetakan per kolom (`loc` → pesan), dipakai form.
3. Pakai di toast (Toaster L2.8) dan titik galat bersama yang kini menampilkan pesan mentah: cari pemakai `ApiError`/pesan galat di `lib/api.ts`; ganti hanya di titik bersama (jangan menyapu semua pane; L6.3 menangani kotak galat chat).
4. Teks judul/saran: Inggris sentence case singkat. Teks yang tidak ada di mockup: tulis tabel lengkap di laporan sebagai "perlu persetujuan pemilik".

Selesai bila: vitest per kode + 422 + fallback hijau; `npm run lint` tanpa galat; laporan `docs/status/uji-14b-l/l2-7/laporan.md` (tabel kode → judul → saran, pemakai yang diganti, Belum/Tidak dicek); PR terbuka. Tanpa uji Electron (pemakaian penuh = L6.3).

Batas: `lib/describe-error.ts` (+ tes), `lib/api.ts` (hanya `errorFrom`), satu titik pakai toast bersama. Jangan sentuh kotak galat chat (L6.3) atau `services/agent`.

**Titik berhenti (berhenti dan lapor ke main chat):** kode di dokumen tidak cocok dengan backend; perlu mengubah backend; lebih dari 8 berkas.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh;
- aturan lint token UI: tanpa `text-sm`/`text-xs` dsb., radius arbitrer, `shadow-lg`, `bg-secondary`/`bg-muted`/`bg-white`; jalankan `design-tokens.test.ts` + `npm run lint` (apps/ui) sebelum push;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan; tanpa force push. Bila PR bentrok dengan `main`: `git merge origin/main`, bukan rebase.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Pemilik (2026-11-15) meminta sisa 14b-L dijalankan paralel semaksimal mungkin; L0–L2 lain sudah merge. Mockup sumber kebenaran; pemilik memutuskan setiap pilihan visual/teks di luar mockup. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
