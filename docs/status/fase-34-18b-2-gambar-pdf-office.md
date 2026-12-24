# Fase 34.18b-2: gambar, PDF, dan Office di tab berkas

Status (24 Des 2026): **belum selesai.** Batas sudah diukur dan diterapkan, uji Electron nyata lulus, screenshot sudah dibuat dan dilihat. Dokumen keamanan, satu cacat tampilan, gerbang akhir, dan PR belum dikerjakan. Sesi worker penutup berhenti karena sudah 2 kali compact.

Branch `fase-34-18b-2-gambar-pdf-office`. Belum ada PR. JANGAN merge tanpa audit terpisah.

## Sudah ada

- Proses utama: `apps/desktop/src/file-media.mjs` menentukan jenis dari ekstensi DAN isi; byte hanya untuk PNG, JPEG, GIF, WebP, AVIF, BMP, PDF, DOCX, XLSX, PPTX. Zip diperiksa (zip64, data di depan, lebih dari 5000 entri, metode selain 0/8, ukuran mengembang). IPC `file:revoke` hanya mencabut.
- UI: `ImageViewer` dan `PdfViewer` di `file-preview/viewers.tsx` dipakai tab dan modal; Office lewat `ChatOfficePreview`; bilah zoom gambar; "Stop showing this file"; byte yang diingat dibatasi 100 MB.
- origin/main sudah di-merge (`8e7f4572`).
- `11a6ee30`: batas XML Office yang diurai di renderer, plus teks dan tombol "Open with default app" di tampilan "terlalu besar".
- `1798a9b6`: gambar di atas 120 megapiksel ditolak.
- `7c4d6c86`: skrip Electron `apps/desktop/test/34-18b-2-media-interaksi.mjs` dan 22 screenshot di `docs/design/screenshots/34-18b-2/`. Generator berkas uji: `34-18b-2-media-berkas.py`.

## Batas yang dipakai

| Hal | Batas |
|---|---|
| Gambar dan PDF (ukuran berkas) | 50 MB |
| Word, Excel, PowerPoint (ukuran berkas) | 25 MB |
| Isi zip setelah mengembang | 200 MB, 5000 entri |
| Word: `word/document.xml` | 2 MB |
| Excel: XML lembar + `sharedStrings.xml` | 6 MB |
| PowerPoint: XML slide | 2 MB |
| Gambar | 120 megapiksel |

Keputusan yang harus disebut di PR:

- Dokumen asli yang sangat padat teks di atas batas XML ditolak, dengan tombol "Open with default app".
- Batas XML dan piksel hanya mencegah jendela beku. Bagian XML yang diganti nama atau header gambar yang tidak lazim melewatinya (komentar `shortcut:` di kode).

## Pengukuran

Satu berkas per aplikasi. Kolom: ukuran berkas MB, waktu tampil ms, beku renderer ms, jeda proses utama ms, tambahan memori private MB, tambahan working set MB, memori bebas terendah MB. Angka beku naik beberapa kali lipat saat memori bebas rendah.

Sebelum batas XML dan piksel:

| Uji | MB | Tampil | Beku | Utama | +Private | +Working | Bebas |
|---|---|---|---|---|---|---|---|
| png-5 | 5,3 | 452 | 153 | 22 | 106 | 128 | 2240 |
| png-25 | 26,4 | 857 | 283 | 59 | 176 | 208 | 1409 |
| png-47 | 49,6 | 1251 | 392 | 83 | 301 | 305 | 1673 |
| pdf-5 | 5,0 | 319 | 176 | 18 | 162 | 292 | 1842 |
| pdf-25 | 24,9 | 545 | 166 | 22 | 328 | 500 | 1804 |
| pdf-49 | 48,9 | 1074 | 364 | 91 | 465 | 635 | 1270 |
| docx-gambar-5 | 5,3 | 4444 | 208 | 152 | 204 | 298 | 1648 |
| docx-gambar-23 | 24,1 | 12722 | 269 | 292 | 439 | 513 | 714 |
| docx-gambar-25 | 26,2 | ditolak | - | - | 19 | 24 | - |
| xlsx-1 (XML 4,7 MB) | 0,8 | 1602 | 621 | 14 | 85 | 92 | 1755 |
| xlsx-5 (XML 23,5 MB) | 4,0 | 4923 | 2577 | 14 | 242 | 235 | 2177 |
| docx-teks-1 | 0,1 | 1900 | 628 | 23 | 195 | 283 | 1568 |
| docx-teks-5 | 0,5 | 4227 | 2686 | 46 | 410 | 492 | 1625 |
| pptx-teks-1 | 0,2 | 1025 | 1059 | 9 | 136 | 141 | 1784 |
| pptx-teks-5 | 0,6 | 2328 | 5294 | 38 | 377 | 378 | 1103 |
| docx-word-4 | 0,1 | 3135 | 1796 | 12 | 247 | 331 | 797 |
| pptx-word-2 | 0,1 | 1267 | 732 | 17 | 123 | 124 | 740 |
| xlsx-1.7 | dihentikan pengaman | - | - | - | - | - | 426 |

Dekat batas:

| Uji | MB | Tampil | Beku | Utama | +Private | +Working | Bebas |
|---|---|---|---|---|---|---|---|
| xlsx-1.6 (XML 7,8 MB) | 1,3 | 2666 | 1110 | 31 | 109 | 119 | 2793 |
| xlsx-1.25 | 1,0 | 624-628 | 152-173 | 5-8 | 117-121 | 124-127 | 1042-1452 |
| docx-word-1.9 (XML 1,99 MB) | 0,1 | 815 | 235 | 24 | 170 | 198 | 887 |
| pptx-word-1.9 (XML 1,62 MB) | 0,1 | 479 | 117 | 18 | 127 | 32 | 1450 |
| docx-teks-1.2 | 0,2 | 755 | 180 | 4 | 245 | 325 | 832 |
| piksel-8000 (64 MP) | 0,2 | 90 | 233 | 11 | 49 | 146 | 1011 |
| piksel-12000 (144 MP) | 0,4 | 68 | 524 | 5 | 559 | 492 | 2290 |

`xlsx-1.6` membuat batas Excel diturunkan ke 6 MB. `piksel-12000` membuat batas 120 MP.

## Temuan PDF (Electron, CSP aplikasi, iframe URL blob)

- Penampil bawaan punya halaman dan zoom sendiri. Tidak perlu dependensi baru.
- JavaScript di dalam PDF tidak berjalan. Membuka berkas tidak memunculkan dialog atau navigasi.
- Klik tautan `http` meminta jendela utama berpindah; `will-navigate` di `apps/desktop/src/main.mjs` membatalkannya dan hanya meneruskan `https://` ke `shell.openExternal`. Jendela tetap.
- Klik tautan `file:` tidak menghasilkan navigasi.
- PDF rusak menampilkan pesan bawaan penampil ("Failed to load PDF document.", panel gelap, judul berupa UUID blob).

## Hasil verifikasi

| Pemeriksaan | Hasil |
|---|---|
| Skrip Electron | 57 dari 57, tiga kali berturut-turut |
| `node --test` media + file-preview (setelah batas piksel) | 28 lulus, 0 gagal |
| `rtk vitest run src/components/file-preview` (setelah batas XML) | 34 dari 34 |
| `npm run build` apps/ui (setelah teks baru) | Lulus |
| `npm test` apps/desktop (SEBELUM perubahan kode sesi penutup) | 336: 335 lulus, 1 dilewati. Ulangi |
| Typecheck, lint, Vitest terkait (SEBELUM perubahan kode) | Lulus; lint 0 error, 86 peringatan; 47 dari 47. Ulangi |

Satu kali jalan skrip Electron gagal menunggu popover New tab terbuka (`document.activeElement` bukan INPUT). Tidak terulang di tiga jalan berikutnya, sebabnya belum diketahui. `FP_FAIL=<folder>` menyimpan screenshot saat gagal.

## Screenshot (sudah dilihat semua)

Bilah zoom, tinggi PDF/Office, tab lembar Excel, 720 px, dan teks galat baik. Lima terbaik: `gambar-terang-1280`, `pdf-gelap-1280`, `word-terang-1280`, `excel-terang-1280`, `powerpoint-terang-1280`.

Catatan tampilan:

- **Cacat:** `word-gelap-1280` menampilkan scrollbar putih. `documentThemeCss()` di `apps/ui/src/components/chat-office-preview.tsx` tidak menyetel `color-scheme` untuk iframe.
- Sel tabel Word tinggi (margin paragraf bawaan); tidak diubah.
- PDF di 720 px: panel thumbnail memakan setengah lebar dan halaman perlu gulir horizontal di dalam penampil. Ini perilaku penampil Chromium.

## Sisa pekerjaan

1. Perbaiki scrollbar Word di tema gelap: tulis tes yang gagal dulu, lalu tambahkan `color-scheme` sesuai tema induk di `documentThemeCss()` (induk menyetel `documentElement.style.colorScheme` di `apps/ui/src/lib/theme.ts`; contoh pola iframe di `chat-artifact-webapp.tsx` `readThemeCss`). Jalankan ulang skrip Electron dan lihat `word-gelap-1280`.
2. `docs/security-model.md` §22 (baris 250): jenis byte, batas di atas, cek zip, cabut izin, temuan PDF. Pertimbangkan `works-design.md` Lampiran A.
3. Gerbang akhir, satu per satu: `npm test` apps/desktop, Vitest terkait (`--maxWorkers=2`), typecheck, lint (dari apps/ui), build, skrip Electron.
4. Merge origin/main bila main bergerak, lalu PR ke `main`, kawal `ci-ok` pada SHA terakhir. Jangan merge.

## Belum diperiksa

- Klik tautan `https://` sungguhan (akan membuka browser pemilik) dan klik "Open with default app" di aplikasi nyata.
- `.avif` tidak ada di daftar `OPENABLE`, jadi AVIF rusak menawarkan "Show in File Explorer".
- Rencana menyebut "daftar dan tombol cabut izin"; tugas hanya meminta baris menu, itu yang dibuat.
- Folder sementara `%TEMP%\works-fpm-ui-VcsVZK` tertinggal dari satu jalan yang gagal (EPERM); aman dihapus.
