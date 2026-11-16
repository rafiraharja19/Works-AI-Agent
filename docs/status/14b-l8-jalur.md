# 14b-L L8 end-to-end (2 jalur, cabang integrasi)
- Status: selesai (L8 dan L9.2–L9.4 merge; rilis 1.10.0)
- Diperbarui: 2026-11-17 (L9.5)
- Branch / worktree: `fase-14b-l8-integrasi` (cabang integrasi); main chat di `.claude/worktrees/fase-14b-works-lanjutan-15334e`
- Langkah terakhir selesai: cabang integrasi dibuat dari `main` `5c2fb4e4`
- Langkah berikutnya: jalur I L8.6c → L8.8 tanpa jeda; setelah L8.8 merge, L9.2 (sapuan penuh) langsung dimulai oleh sesi jalur K dari cabang integrasi ini (pemilik 2026-11-16: "langsung lanjutkan"), tanpa menunggu revisi; merge integrasi → `main` tetap hanya atas izin pemilik
- Menunggu: tidak ada (revisi pemilik setelah semua antrean selesai)
- Rencana disetujui: [docs/design/rencana-l8-jalur.md](../design/rencana-l8-jalur.md)
- Bahan: keputusan `docs/status/keputusan-l8/<id>.md`; laporan `docs/status/uji-14b-l/<id>/laporan.md`
- Aturan khusus alur: PR ke integrasi, bukan `main`; keputusan pakai rekomendasi + dicatat; 2 sesi tetap; uji bertahap

| Jalur | Sesi | Sub-fase berjalan | PR |
|---|---|---|---|
| K | — | L8.1 | — |
| I | local_competent-bhabha | L8.8 (L8.5-L8.7 PR 633-640) | lihat laporan `docs/status/uji-14b-l/l8-8` |

## Arahan pemilik 2026-11-16 (L9 end-to-end)
- "Jalankan pekerjaan hingga L9.4 selesai dan saya memencet update di Works. Saya izinkan merge. Khusus untuk yang bukan perubahan UI atau Design. Jalankan secara end to end. Berhenti saat terbit R2."
- Penerapan: PR non-UI (skrip uji, dokumen, backend, rilis) di-merge main chat saat `ci-ok` hijau, termasuk integrasi → `main`. Perubahan UI/desain tidak di-merge tanpa pemilik.
- Cacat UI nyata dari L9.3b dicatat sebagai tindak lanjut pasca-1.10.0, tidak memblokir rilis. Uji tangan yang butuh pemilik ditunda.
- Titik berhenti: 1.10.0 terbit di R2 (PLAN §7.2 langkah 4). PR rilis tidak di-merge dan tag tidak dibuat sebelum pemilik memastikan auto-update.
- Status: L9.2 ☑ (PR 644), L9.3 hasil ☑ (PR 646, 90/133 lulus), L9.3b triase berjalan, L9.4 tahap A ☑ (draf catatan rilis lokal).

## L9.4 rilis 1.10.0 (2026-11-17)
- Branch `rilis-1-10-0`: versi 1.10.0, catatan `docs/releases/1.10.0.md`. dist, `test:packaged`, `test:update-feed` lulus; 1.10.0 terbit di R2 (latest.yml publik memuat sha512 installer baru, installer HTTP 200). `test:installed` tidak dijalankan (pasang ke Windows; aturan memori jebakan build).
- **PR 650 di-merge** (`d1915ba5`), **tag `v1.10.0` dipush** (2026-11-17), dan pemilik memastikan auto-update 1.9.8 → 1.10.0 berhasil.
- **Insiden DB (2026-11-17):** setelah update, DB lama pemilik ternyata sudah rusak sejak sebelum 17 Nov (bukan karena migrasi 1.10.0); dipulihkan manual. Bug backup pra-migrasi 0 byte diperbaiki di PR 651 (`docs/status/insiden-db-1-10-0.md` bila sudah di main).
- **Penutup L9.5:** status audit di [audit-14b-status.md](audit-14b-status.md), [fase-14b.md](fase-14b.md) selesai. Jalur ini selesai.
