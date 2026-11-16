# Status audit 14b: penutup L9.5 (N14b-1 s.d. N14b-94)

- Status: selesai (penutup); ID yang masih terbuka dicatat di bagian "Masih terbuka"
- Diperbarui: 2026-11-17 (sesi l9-5-dokumen, Sonnet 5.5)
- Branch / worktree: `claude/fase-14b-l9-5-penutup-288c5b`
- Langkah berikutnya: tidak ada di alur ini; sisa tindak lanjut ada di bagian "Masih terbuka" dan [fase-14b.md](fase-14b.md)
- Rencana: [rencana-14b-lanjutan.md](../design/rencana-14b-lanjutan.md) baris "L9.5 Penutup"
- Bahan: [inventaris-n14b-1-39.md](inventaris-n14b-1-39.md) (status per 2026-11-06), laporan `komparasi/`, tabel [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md), [fase-14b.md](fase-14b.md) bagian "Revisi audit 14b", `docs/status/keputusan-l8/`

Cara memverifikasi: nomor PR diambil dari `gh pr list --state merged` (644 PR sampai PR 650) dan dari tabel sub-phase yang sudah ada; ID yang buktinya hanya berupa kode di `main` tanpa nomor PR dicatat dengan commit. **DIPERBAIKI** = ada PR di `main`. Pemeriksaan per ID memakai catatan dan judul PR, bukan membuka tiap diff.

## N14b-1 s.d. N14b-39

| ID | Status | PR / bukti |
|---|---|---|
| 1 | DIPERBAIKI | 81c7c3c (B2a) |
| 2 | DIPERBAIKI | 555 (L1.7 WebAppFrame Electron), 566 (L5.6) |
| 3 | DITUTUP tanpa kode | pemilik 2026-11-06 |
| 4 | DIPERBAIKI | 229 |
| 5 | DIPERBAIKI | 546 (L1.2), 596 (L5.2), 614 (L5.2b) |
| 6, 7 | DIPERBAIKI | 277 (G3) |
| 8, 9 | DIPERBAIKI | 630 (L9.1) |
| 10, 11 | DIPERBAIKI | 227 |
| 12 | DIPERBAIKI | 228 (catatan), 582 (L5.1: usage di action row, frame `done` membawa token dan `cost_usd`) |
| 13, 15 | DIPERBAIKI | 16e974d (audit B3, PR 228) |
| 14 | DIPERBAIKI | 547 (L1.1), 554 (L2.9), 559 (L3.1) |
| 16 | DIPERBAIKI | 593 (L3.11 "No price set"), 582 |
| 17 | **TERBUKA** | lihat bagian "Masih terbuka" |
| 18, 20 | DIPERBAIKI | 229 |
| 19 | DITUTUP tanpa kode | pemilik 2026-11-04 (afa236f, e6c743d) |
| 21 | DIPERBAIKI | 232, 234–238, 244 |
| 22 | DIPERBAIKI | 633–641 (L8.5–L8.8), integrasi 642 |
| 23 | DIPERBAIKI | 627 (L8.1), 631 (L8.2), 632 (L8.4); 322 (4.8, 19a/19b) |
| 24, 25, 36 | DIPERBAIKI | 278 (G1) |
| 26 | DIPERBAIKI | 276 (G2) |
| 27 | DIPERBAIKI | 263 (R8) |
| 28 | DIPERBAIKI | 233 |
| 29 | DIPERBAIKI | Export: 595 (L3.15), 608 (L3.15b PDF). Globe/Folder: toolbar mockup di 263 (R8) dan Folder kerja pasca-audit (295, 304, 308, 311); tidak diperiksa ulang di kode |
| 30, 31 | DIPERBAIKI | 253 |
| 32, 33, 34 | DIPERBAIKI | 253 |
| 35 | DIPERBAIKI | 628 (L8.3, kontras 3,14 → 6,48:1) |
| 37, 38, 39 | tidak dipakai | |

## N14b-40 s.d. N14b-94 (laporan audit retroaktif A, B, C dan komparasi)

ID 58, 59, 71–79 tidak pernah dipakai.

| ID | Status | PR / bukti |
|---|---|---|
| 40 | DIPERBAIKI | 322 (4.8 pemeriksa token `--text-*`) |
| 41, 50, 89, 90, 91 | DIPERBAIKI | 251 (R11) |
| 42, 48 | DIPERBAIKI | 256 (R1) |
| 43, 47, 51, 54, 55 | DIPERBAIKI | 264 (R6) |
| 44 | DIPERBAIKI | 252 (R4a), 257 (R4c) |
| 45 | DIPERBAIKI | 571 (L6.4 peringatan Auto ke `app_settings`), 541 (L2.5 DockHint) |
| 46, 92 | DIPERBAIKI | 582 (L5.1) |
| 49, 85, 86, 93 | DIPERBAIKI | 260 (R4d) |
| 53 | DIPERBAIKI | 316 (4.1 fokus dan tekan ikut mockup) |
| 56 | DIPERBAIKI | 581 (L6.5 slash lewat DockHint) |
| 57 | DIPERBAIKI | 644 (L9.2 sapuan penuh; bukti di `komparasi/bukti/`) |
| 60, 67 | DIPERBAIKI | 263 (R8) |
| 61 | DIPERBAIKI | 540 (L2.6 keadaan gagal satu komponen) |
| 62–66 | DIPERBAIKI | 261 (R5) |
| 68, 70 | DIPERBAIKI | 254 (R7) |
| 69 | DIPERBAIKI | 255 (R4b) |
| 80 | DIPERBAIKI | 252, 255 |
| 81 | DIPERBAIKI | 257 |
| 82 | DIPERBAIKI | 259 (R-dock) |
| 83 | DIPERBAIKI | 255 (R4b), 558 (L2.7 satu titik `describeError`) |
| 84 | DIPERBAIKI | 556 (L1.4), 558 (L2.7) |
| 87 | DIPERBAIKI | 539 (L1.3), 564 (L5.3) |
| 88 | DIPERBAIKI | 554 (L2.9), 564 (L5.3) |
| 94 | DIPERBAIKI | ikut potret teks L8.5 (633) dan perataan i18n (641); tanpa kerja sendiri |
| 52 | TERBUKA (dokumen) | `chat-composer-spec.md` tidak pernah ada; tidak ada tindak lanjut tercatat |

## Matriks cakupan §12 (audit 1, audit 2, R-, AS-)

Tiap ID di [rencana-14b.md](../design/rencana-14b.md) §12 sudah punya irisan; seluruh irisan 14b.1–14b.19 dan 14b-L L0–L8 sudah di `main` (tabel sub-phase di [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md), 14b.16/17/9/10 di [fase-14b.md](fase-14b.md)). ID matriks **tidak diperiksa satu per satu** di penutup ini; irisan penutupnya yang diverifikasi.
- AS-38 s.d. AS-44 sengaja ditunda ke Fase 14c (L10, rilis 1.11.0): belum dikerjakan.
- AS-45 s.d. AS-48 (arsitektur makro) tidak dikerjakan.
- AS-33 s.d. AS-37 ditolak (rekomendasi Opus).

## Masih terbuka (tindak lanjut pasca-1.10.0)

| Butir | Sumber | Keterangan |
|---|---|---|
| N14b-17 | [komparasi/14b-B3.md](komparasi/14b-B3.md) baris 90–101 | Kartu Context belum memisahkan ukuran percakapan (`used_tokens`) dari `input_tokens` giliran terakhir; tidak ada PR |
| N14b-52 | `komparasi/14b-10a-R.md` | `chat-composer-spec.md` tidak ada; keputusan dokumen belum ada |
| C1 | [keputusan-l8/l9-3b.md](keputusan-l8/l9-3b.md) | Popover kalender Reminders terpotong di zoom 150% (viewport 854×534). Perbaikan diusulkan di `apps/ui/src/components/ui/date-time-field.tsx:198` (`collisionPadding`, `max-h` Radix) lalu ulang `adopsi-17c-interaksi.mjs` zoom 150. Cacat UI: butuh pemilik |
| p9-9b Run | `keputusan-l8/l9-3b.md` | Bagian "Run" (Pyodide) butuh jaringan; ditunda ke pemilik (`P99B_SKIP_RUN=1` melewatinya) |
| 21 uji tangan (H) | [l9-3-uji-manual.md](l9-3-uji-manual.md) | Tidak dijalankan; toast OS, Telegram, kunci API, jendela depan butuh pemilik |
| 1 skrip usang | `keputusan-l8/l9-3b.md` | `audit-14b-c-activity.mjs` (salinan beku) tidak diperbarui; usul hapus di pembersihan |
| Fase 14c | [PLAN.md](../PLAN.md) | AS-38 s.d. AS-44 (L10), rilis 1.11.0 |
