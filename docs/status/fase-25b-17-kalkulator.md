# Fase 25b.17: Perbaikan kalkulator (irisan P2 audit 25b.13)
- Status: menunggu merge
- Diperbarui: 2026-12-02 (sesi worktree 834a23ab, Sonnet 5.5)
- Branch / worktree: `fase-25b-17-kalkulator` di `D:/Works-AI-Agent/fase-25b-17-kalkulator`
- Langkah terakhir selesai: A3, A10, A12, A14, bagian kalkulator A13 diperbaiki; diuji; PR dibuka ke `main`.
- Langkah berikutnya: merge PR (izin pemilik, CI hijau), lalu sesi dan worktree ditutup.
- Menunggu: izin merge
- Rencana disetujui: `docs/status/fase-25b-13-audit.md` (branch `fase-25b-13-audit`), baris P2
- Bahan: `docs/status/komparasi/bukti/fase-25b-17/`
- Aturan khusus alur: P-5(a) format angka, garis substitusi KaTeX, dan tombol "×" skenario tidak diubah. Berhenti di PR.

## Hasil
- A3: membuka solver menutup penyunting variabel, dan sebaliknya.
- A10: urutan chip variabel, chip hasil (tanpa "="), penyunting, bilah alat, tab skenario, tabel.
- A12: komponen `Input` tidak ada di repo; target solver memakai `inputClass` (`components/kit.tsx`), standar rumah. Tingginya 32 px (mockup 34,3).
- A14: chip 26,8 px / 400; "Add scenario" 28 px berlatar `--bg` dan bergaris. Di bawah 768 px tetap 40 px.
- A13 (kalkulator): `bg-accent/12`.

## Uji
- `tsc --noEmit` (apps/ui): bersih.
- Vitest `src/components` (`--maxWorkers=2`): 1333 lulus. Guard `design-tokens`, `controls-gate`, `primary-buttons`: lulus.
- Electron `25b-10` (terang + gelap, 720 + 1280): 68 cek lulus. Selisih ukuran di luar daftar wajib skrip (mis. tinggi input) hanya dicatat di `hasil-25b-10.json`.

## Tindak lanjut (di luar irisan ini)
- Latar chip hasil tidak sama dengan `--bg-accent` mockup: utilitas `bg-accent` di app memetakan ke `--accent-link`, dan tema gelap tetap .12 (mockup .18). Token global; putuskan bersama P3. Skrip tidak mewajibkan `res.bg`.
