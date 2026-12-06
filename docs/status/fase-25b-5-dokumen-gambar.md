# Status: fase 25b.5 Dokumen dan gambar
- Status: selesai (ditutup batch hygiene 2026-12-06)

- Diperbarui: 2026-12-02
- Branch: `fase-25b-5-dokumen-gambar` · Worktree: `D:\Works-AI-Agent\fase-25b-5-dokumen-gambar`
- Keadaan: implementasi dan uji lokal selesai; PR ke `main`. Jangan merge tanpa izin pemilik.
- Langkah berikutnya: CI `ci-ok` hijau, lalu laporan ke main chat.

## Yang berubah

- Document (mockup tab `doc`): "Copy" secondary kecil + `IconButton` ⋯ di kepala kartu (Download as Markdown / PDF / Word, garis, Request revision). Selama ekspor, item menu nonaktif dengan pemutar. Prosa kartu disamakan dengan mockup.
- Image (tab `image`): sekarang berbingkai inline di chat, gambar radius 8 + garis rambut, tinggi maks 320, "Download" di kepala kartu.
- Panel pratinjau: tanpa `ChatBlock` (tidak ada bingkai atau kepala ganda); aksi tampil sebagai baris kecil di atas isi.
- Bug lama diperbaiki: "Request revision" memfokuskan `textarea` yang tidak ada; sekarang `[data-composer-input]`.

## Berkas di luar daftar irisan (disetujui main chat)

`apps/ui/src/components/chat-artifact-block.tsx`: cabang `document` dan `image` memanggil komponennya dengan `onExpand` (tanpa `frame()`, `FeatureBoundary` tetap), dan `"image"` masuk `INLINE_ARTIFACT_TYPES`.

Akibatnya artefak gambar tidak lagi membuka panel otomatis di chat; panel dibuka lewat tombol Expand.

## Susulan (tidak dikerjakan di irisan ini)

- `ImageThumbnailCard` di `chat-artifact-card.tsx` tidak lagi dipakai jalur blok artefak (tesnya tetap).

## Beda piksel dari komponen/token bersama (diputuskan pemilik 2026-12-02: pertahankan app)

| Bagian | Mockup | App |
|---|---|---|
| Button sm: font / tebal | 13px / 400 | 12px / 600 |
| Button sm dan IconButton secondary: latar | --bg | surface-2 |
| Target sentuh di 720px | 28px | 40px |
| Tinggi baris prosa | 20.3px | 21px |
| Tebal teks tebal di prosa | 700 | 600 (aturan repo: tanpa weight 700, `design-tokens.test.ts`) |
| DropdownMenu: latar | terang #fff, gelap rgb(28,28,30) | terang rgb(242,242,247), gelap rgb(17,17,19) |
| DropdownMenu: padding / padding item / font item | 4 / 6x10 / 13px | 3 / 5x8 / 12px |

Terlihat tetapi tidak diukur: item unduh dari `SaveMenuItems` berikon (mockup teks saja); aksi kepala `ChatBlock` muncul saat hover/fokus (perilaku 25b.0), mockup menampilkannya selalu.

## Verifikasi

- typecheck dan lint lulus (0 galat).
- Vitest per berkas lulus: chat-artifact-document, chat-media-blocks, content-blocks-gate, chat-artifact-card, chat-block, controls-gate, settings/primary-buttons.
- Electron nyata `apps/desktop/test/25b-5-dokumen-gambar-interaksi.mjs`: 51 cek lulus (terang/gelap, 1280/720, keyboard dan klik, ekspor md/pdf/docx, unduh gambar, panel pratinjau). Diulang setelah `main` digabung: dua run gagal acak (hover, klik menu "Request revision"), run berikutnya 51/51; dugaan masukan mouse nyata pada jendela uji, belum dipastikan.
- Bukti: `docs/status/komparasi/bukti/fase-25b-5/` (nilai ukur di `hasil-25b-5.json`).
