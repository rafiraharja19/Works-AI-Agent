# Fase 34.18d: alat baca di tab berkas

Acuan: `docs/design/rencana-pratinjau-berkas-tab.md` (§4, baris 34.18d di §5) dan `docs/design/mockup-pratinjau-berkas-tab.html`.
Branch `fase-34-18d-alat-baca`. Sesi 1 (kode dan tes) dan sesi 2 (Electron, screenshot, PR #1118) selesai. Menunggu `ci-ok` dan persetujuan merge dari pemilik.

## Sesi 1: yang selesai

| Butir | Commit | Isi |
|---|---|---|
| 1. Cari di berkas | `03294602` | `Ctrl+F`, `Enter`, `Shift+Enter`, `Esc`, jumlah hasil; Source, Preview, Table, Changes; `file-preview/find-in-file.tsx`, `browser/find-bar.tsx` (`inFile`) |
| 2. Outline | `454a2973` | Tombol di bar tab, judul h1 sampai h3 di Preview; mengambang pada tab sempit; `file-preview/outline.tsx` |
| 3. Tautan dan gambar relatif | `0b4a9eca` | `resolveDocLink` di `lib/file-link.ts`, `file-preview/doc-markdown.tsx`; gambar hanya lewat `files.read` |
| 4. Front matter, Word wrap, `Ctrl+Shift+V` | `c8d75d1f` | Dua centang di menu titik tiga, diingat di `localStorage` untuk semua tab berkas |

Tidak ada IPC baru.

## Verifikasi

- Tes ditulis lebih dulu dan gagal sebelum perbaikan (butir 1: 5 dari 6; butir 2: 2; butir 3: 4; butir 4: 3). Tes "garis pemisah bukan front matter" adalah penjaga dan sudah lulus sejak awal.
- Vitest `components/{file-preview,chat*,browser,code-view}`, `lib/file*`, `design-tokens`, `text-sweep`: 792/792, 88 berkas.
- Satu tes lama di `file-tab.test.tsx` diubah: tautan relatif kini tombol pembuka tab, bukan `<a>` yang diblokir.
- `npm run typecheck` di `apps/ui`: exit 0.
- ESLint berkas yang diubah: 0 galat, 3 peringatan lama `react-refresh/only-export-components` di `chat-markdown.tsx` dan `chat-diff-view.tsx`.
- `npm run build` di `apps/ui`: exit 0. Lightning CSS memberi 3 peringatan `::highlight` (`explain-note` lama, `file-find` dan `file-find-active` baru); ketiga aturan tetap ada di CSS hasil build.
- Electron, screenshot, CI: tidak dijalankan.

## Keputusan yang perlu diketahui

- Keputusan koordinator (sesi 2): **tautan** relatif dengan `..` boleh keluar folder dokumen (tidak melewati akar drive atau share) dan tunduk pada aturan akses 34.18a. **Gambar** tetap hanya dari folder dokumen atau di bawahnya. UNC, jalur perangkat, dan skema lain tetap ditolak.
- Tautan ke folder atau berkas tanpa ekstensi (`LICENSE`) tampil sebagai teks.
- Gambar yang jalur aslinya (sesudah junction atau symlink) keluar dari folder dokumen tidak ditampilkan.
- Word wrap mati secara bawaan, sesuai mockup. Sebelumnya Source dan kode di tab selalu membungkus baris. Modal pratinjau tidak berubah.
- Front matter tersembunyi di Preview sampai dinyalakan. Blok yang baris sesudah `---` pertamanya kosong dianggap garis pemisah dan tetap tampil.

## Batas yang diketahui

- Cari hanya mencakup isi yang sudah tampil: berkas besar perlu "Show more" dulu. Hasil dibatasi 1000.
- Saat Word wrap mati, nomor baris ikut tergulir ke samping.
- Modal pratinjau di chat masih memuat gambar internet dari Markdown (perilaku lama, di luar cakupan). Diagram Mermaid belum diperiksa soal pemuatan sumber luar.

## Sesi 2: hasil

- `..` pada tautan: tes gagal dulu (2), lalu lulus. Vitest terkait 793/793 (88 berkas), typecheck exit 0, ESLint 0 galat (3 peringatan lama), build UI exit 0.
- Electron: `apps/desktop/test/34-18d-alat-baca-interaksi.mjs`, 63/63 LULUS. Berkas sekitar 195 ribu karakter (Source, Preview, Table) memberi hasil di bawah 3 detik.
- Screenshot gelap dan terang diperiksa terhadap mockup; gambar tidak di-commit.
- Tidak diperiksa di Electron: cari di tampilan Changes (tercakup Vitest), gulir samping Changes saat Word wrap mati.
