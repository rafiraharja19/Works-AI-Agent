# Fase 34.18b-1: isi tab berkas untuk kode, teks, Markdown, dan CSV

Cabang `fase-34-18b-1-tab-teks`. Rencana: [rencana-pratinjau-berkas-tab.md](../design/rencana-pratinjau-berkas-tab.md). Mockup: [mockup-pratinjau-berkas-tab.html](../design/mockup-pratinjau-berkas-tab.html).

Status: **serah terima** (2026-12-24, batas 2 kali compact). Fitur terpasang; verifikasi akhir, dokumen, dan PR belum.

## Sudah
- `bda21eb3`: penampil kode/Markdown dipindah ke `apps/ui/src/components/file-preview/`, dipakai modal dan tab. Tes modal 7/7.
- `ce673d28`: isi tab (`file-tab.tsx`, `remembered.ts`, `workspace-tab-viewport.tsx`).
- Sesudahnya: celah path (`gap-0`), dan pilihan Source / Preview / Table menjadi satu tombol menu (`Select`). Tes `file-preview` 21/21, `tsc --noEmit` dan `eslint src/components/file-preview` bersih.
- `npm run build -w @works/ui` lulus (sebelum perubahan menu).

## Keputusan pemilik (24 Des 2026)
- Tab juga menampilkan gambar, PDF, dan Office: irisan **34.18b-2**, sesudah ini, karena butuh cara baca byte.
- Works tidak lagi memakai tombol bersegmen: di tab berkas, pilihan tampilan adalah menu yang menampilkan nilai sekarang. Satu pilihan saja berarti tanpa menu. Modal pratinjau lama **tidak** diubah di PR ini (irisan terpisah). Ini beda dari mockup yang disetujui.

## Sisa
1. `apps/desktop/test/34-18b-tab-teks-interaksi.mjs` masih memakai selektor segmen (`role="radio"`, baris 161-172, tes panah keyboard). Ganti: tombol `[role="combobox"][aria-label="View"]`, butir `[role="option"]`.
2. Build ulang, jalankan skrip Electron, ambil ulang semua screenshot. Folder `docs/design/screenshots/34-18b/` **tidak di-commit**: isinya masih segmen. Perintah:
   `npm run build -w @works/ui`, lalu `WORKS_PYTHON=D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe node apps/desktop/test/34-18b-tab-teks-interaksi.mjs` (`FP_LOG=1` bila Electron keluar dini).
3. Dokumen: baris 34.18b di rencana §5 dipecah jadi b-1 dan b-2; T6 (daftar dan cabut izin) butuh IPC baru, masuk 34.18b-2; keputusan menu di `works-design.md` Lampiran A.
4. `npm run typecheck -w @works/ui`, `npm run lint -w @works/ui` (penuh, belum dijalankan), Vitest terkait.
5. `git merge origin/main` (main sudah maju: #1102, #1078), buka PR, kawal `ci-ok`. Jangan merge.

## Diuji
- Electron nyata, sebelum `gap-0` dan menu: 45/45. Sesudah `gap-0`: 29/30, gagal `timeout CDP Page.captureScreenshot` (belum diulang). Sesudah menu: belum dijalankan.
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

## Belum diperiksa
Pembaca layar, jendela popout, perangkat web/remote (hanya tes unit), lepas pemantau di Electron (hanya tes unit), klik "Show in File Explorer" dan "Open with default app" di Electron.
