# Fase 25b.19: Diagram (irisan P4 audit 25b.13)
- Status: menunggu pemilik
- Diperbarui: 2026-12-03 (sesi worktree f2c70c65, Sonnet 5.5)
- Branch / worktree: `fase-25b-19-diagram` di `D:/Works-AI-Agent/fase-25b-19-diagram`
- Langkah terakhir selesai: A4 dan A11 diperbaiki, uji lokal lulus, PR ke `main` dibuka.
- Langkah berikutnya: CI hijau, lalu merge atas izin pemilik.
- Menunggu: izin merge
- Rencana disetujui: `docs/design/rencana-fase-25-34.md` baris 25b.13
- Bahan: `origin/fase-25b-13-audit:docs/status/fase-25b-13-audit.md` (A4, A11, P-3); bukti `docs/status/komparasi/bukti/fase-25b-19/`
- Aturan khusus alur: berhenti di PR; jangan merge, jangan rilis.

## Yang berubah

- A11: judul dialog layar penuh tanpa `font-display`.
- A4 (P-3a): padding bawah kanvas = padding lama (inline 18, panel 12) + tinggi grup zoom yang diukur (28,8; 44 di 720 karena target sentuh). "Fit to screen" ikut menghitung ruang itu.

## Verifikasi

- Electron `25b-7` (terang/gelap, 1280/720): 88 cek lulus, tanpa error konsol. Cek baru: node terbawah dan semua node tidak menyentuh grup zoom (tiga kartu, panel, layar penuh), kanvas digulir ke dasar.
- Selisih mockup: tidak ada yang baru dibanding bukti 25b.7.
- Vitest `src/components` `--maxWorkers=2`: 1334 lulus. Diagram + `design-tokens`, `controls-gate`, `primary-buttons`: 163 lulus. `tsc --noEmit` bersih.

## Batas

- Kontrol zoom tetap melayang: pada diagram yang digulir (tinggi atau diperbesar), node di tengah gulir masih bisa lewat di bawahnya. Jaminan berlaku untuk diagram yang muat dan di dasar gulir.
