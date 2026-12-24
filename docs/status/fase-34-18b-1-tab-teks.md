# Fase 34.18b-1: isi tab berkas untuk kode, teks, Markdown, dan CSV

Cabang `fase-34-18b-1-tab-teks`. Rencana: [rencana-pratinjau-berkas-tab.md](../design/rencana-pratinjau-berkas-tab.md). Mockup: [mockup-pratinjau-berkas-tab.html](../design/mockup-pratinjau-berkas-tab.html).

Status: **PR dibuka, menunggu `ci-ok` dan izin merge** (2026-12-24).

## Sudah
- `bda21eb3`: penampil kode/Markdown dipindah ke `apps/ui/src/components/file-preview/`, dipakai modal dan tab. Tes modal 7/7.
- `ce673d28`: isi tab (`file-tab.tsx`, `remembered.ts`, `workspace-tab-viewport.tsx`).
- Sesudahnya: celah path (`gap-0`), dan pilihan Source / Preview / Table menjadi satu tombol menu (`Select`). Tes `file-preview` 21/21, `tsc --noEmit` dan `eslint src/components/file-preview` bersih.
- `npm run build -w @works/ui` lulus (sebelum perubahan menu).

## Keputusan pemilik (24 Des 2026)
- Tab juga menampilkan gambar, PDF, dan Office: irisan **34.18b-2**, sesudah ini, karena butuh cara baca byte.
- Works tidak lagi memakai tombol bersegmen: di tab berkas, pilihan tampilan adalah menu yang menampilkan nilai sekarang. Satu pilihan saja berarti tanpa menu. Modal pratinjau lama **tidak** diubah di PR ini (irisan terpisah). Ini beda dari mockup yang disetujui.

## Diuji
- `34-18b-tab-teks-interaksi.mjs` di Electron nyata, sesudah menu dan merge `origin/main`: 46/46. Screenshot: `docs/design/screenshots/34-18b/`.
- Waktu gambar berkas besar (Electron, buka sampai 2 frame):

| Ukuran | Tanpa potong | Potong 200.000 |
|---|---|---|
| 200 ribu | 230 ms | 388 ms |
| 1 juta | 2.520 ms | 267 ms |
| 5 juta | 12.748 ms | 237 ms |

Jadi potongan 200.000 karakter dengan "Show more" dipertahankan.

## Beda dari mockup (untuk PR)
- Menu tampilan, bukan segmen (keputusan pemilik).
- Markdown Preview memakai `ChatMarkdown` aplikasi (judul serif).
- CSV tanpa kolom nomor baris; ada kaki `ChatTablePreview`.
- Kode membungkus baris; belum ada Find, Word wrap, Front matter, Outline (34.18d).
- Nama tab berkas terhapus tidak dicoret (34.18c).
- "Show in File Explorer" membuka folder induk tanpa menyorot berkas.
- Berkas rahasia tanpa tombol "Open with default app".
- Teks berkas biner disesuaikan: belum menyebut gambar dan dokumen (34.18b-2).
- Markdown besar tidak dialihkan ke Source di atas 600 KB; semua teks dipotong 200.000 karakter dengan "Show more".

## Belum diperiksa
Pembaca layar, jendela popout, perangkat web/remote (hanya tes unit), lepas pemantau di Electron (hanya tes unit), klik "Show in File Explorer" dan "Open with default app" di Electron.
