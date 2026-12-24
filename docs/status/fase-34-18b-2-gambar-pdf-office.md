# Fase 34.18b-2: gambar, PDF, dan Office di tab berkas

Status (24 Des 2026): **belum selesai.** Kode langkah 1 sampai 7 ada dan tesnya hijau. Verifikasi Electron, pengukuran ukuran, screenshot, dokumen keamanan, dan PR belum dikerjakan. Berhenti di sini karena sesi worker sudah 2 kali compact.

Branch `fase-34-18b-2-gambar-pdf-office`. Belum ada PR. JANGAN merge tanpa audit terpisah.

## Sudah ada

- Proses utama (commit `9debd97d`): `apps/desktop/src/file-media.mjs` menentukan jenis dari ekstensi DAN isi; byte hanya untuk PNG, JPEG, GIF, WebP, AVIF, BMP, PDF, DOCX, XLSX, PPTX. Zip diperiksa (zip64, data di depan, lebih dari 5000 entri, metode selain 0/8, ukuran mengembang). IPC `file:revoke` hanya mencabut.
- UI: `ImageViewer` dan `PdfViewer` di `file-preview/viewers.tsx` dipakai tab dan modal; Office lewat `ChatOfficePreview` (prop baru `errorText`, `initialSheet`, `onSheetChange`, default sama dengan perilaku lama); bilah zoom gambar; "Stop showing this file"; byte yang diingat dibatasi 100 MB.

## Hasil verifikasi

| Pemeriksaan | Hasil |
|---|---|
| `node --test test/file-preview-media.test.mjs test/file-preview.test.mjs` | 27 tes: 26 lulus, 1 dilewati (symlink berkas butuh Developer Mode) |
| `rtk vitest run` folder `file-preview`, `office-preview.test.ts`, tes modal pratinjau dan Office | 47 dari 47 lulus |
| `npm run typecheck -w @works/ui` | Lulus (sempat gagal: mock `revoke` kurang di `file-tab.test.tsx`; sudah diperbaiki, tesnya 21 dari 21) |
| `rtk lint` (apps/ui) | 0 error, 86 peringatan `react-refresh/only-export-components` |

`office-preview.test.ts` lulus sebelum ada perubahan kode: pustaka yang terpasang sudah tidak mengambil gambar internet DOCX dan hanya membaca nilai tersimpan XLSX. Jadi itu tes pengunci, bukan tes yang gagal dulu.

## Temuan PDF (Electron 44.9.2, CSP aplikasi, iframe URL blob)

- Penampil bawaan punya halaman dan zoom sendiri. Tidak perlu dependensi baru.
- JavaScript di dalam PDF tidak berjalan.
- OpenAction URI dan `/AA` halaman tidak bereaksi sendiri (ditunggu 25 detik).
- Klik tautan meminta jendela utama berpindah; `will-navigate` di `apps/desktop/src/main.mjs` membatalkannya dan hanya meneruskan `https://` ke `shell.openExternal`.

## Sisa pekerjaan

1. Ukur memori dan waktu untuk 5, 25, 50 MB, lalu tetapkan `MEDIA_LIMITS` (sekarang 50 MB, Office 25 MB) dan `MAX_ZIP_EXPANDED` (200 MB). Angka ini MASIH SEMENTARA. Teks batas di `file-tab.tsx` harus ikut berubah. `MAX_REMEMBERED_BYTES` juga.
2. `apps/desktop`: jalankan seluruh unit. `apps/ui`: jalankan `rtk vite build`.
3. Skrip interaksi Electron (contoh: `apps/desktop/test/34-18b-tab-teks-interaksi.mjs`) dengan `WORKS_DATA_DIR` sementara: gambar, PDF berisi JavaScript dan tautan, Word, Excel, PowerPoint, berkas rusak, muat ulang otomatis, hapus, cabut izin. Periksa bilah zoom dan tinggi PDF/Office di jendela nyata, belum pernah dilihat.
4. Screenshot terang dan gelap 1280, terang 720, di `docs/design/screenshots/34-18b-2/`; 720x600 tanpa gulir horizontal.
5. `docs/security-model.md` §22 (jenis byte, batas, cek zip, cabut izin, temuan PDF). Pertimbangkan `works-design.md` Lampiran A.
6. PR ke `main`, kawal `ci-ok`.

## Catatan

- `.avif` tidak ada di daftar `OPENABLE`, jadi AVIF rusak menawarkan "Show in File Explorer".
- Rencana menyebut "daftar dan tombol cabut izin"; tugas hanya meminta baris menu, itu yang dibuat.
