# Rencana: tampilan asli dan edit berkas Word/Excel di tab (34.19)

Status: **disetujui pemilik 2026-12-24**; belum ada kode, irisan pertama 34.19a. Mockup: [mockup-office-asli-edit.html](mockup-office-asli-edit.html). Lanjutan dari [rencana-pratinjau-berkas-tab.md](rencana-pratinjau-berkas-tab.md) (34.18).

## 1. Tujuan

Berkas Word, Excel, CSV, dan PowerPoint di tab tampil semirip mungkin dengan aplikasi aslinya. Word dan CSV juga bisa diedit dan disimpan; edit Excel ditunda (OE-7). Tidak ada pustaka yang menjamin hasil 100% sama dengan Microsoft Office.

## 2. Keadaan sekarang (`apps/ui/src/lib/office-preview.ts`)

| Jenis | Cara sekarang | Yang hilang |
|---|---|---|
| Word | `mammoth` mengubah isi menjadi HTML bertema Works | halaman, margin, font, header/footer, tata letak |
| Excel | `read-excel-file`, nilai sel saja, maksimal 500 baris | warna, format angka, lebar kolom, sel gabungan, grafik, gambar |
| CSV | tabel sendiri | tidak ada gaya yang hilang |
| PowerPoint | teks slide saja | gambar dan tata letak |

Bisa dipakai ulang: baca, pantau, dan izin berkas (`apps/desktop/src/file-preview-ipc.mjs`, `file-media.mjs`), cadangan (`services/agent/store/checkpoints.py` `snapshot()`), pemulihan (`rollback.py`). CSP sudah mengizinkan WASM (`'wasm-unsafe-eval'`). Jalur tulis berkas dari tab belum ada.

## 3. Pustaka

| Pustaka | Lisensi | Fungsi | Keputusan |
|---|---|---|---|
| [`@silurus/ooxml`](https://github.com/yukiyokotani/office-open-xml-viewer) 0.91.2 | MIT | Tampilan Word, Excel, PowerPoint, CSV; hanya baca | Calon utama tampilan |
| [`@docx-editor.dev/react` + `core`](https://github.com/eigenpal/docx-editor) 2.46.0 | Apache-2.0 | Edit Word | Calon utama edit Word |
| [`@extend-ai/react-xlsx`](https://github.com/extend-hq/react-xlsx) 0.27.0 | MIT | Edit Excel: rumus, grafik, pivot, ekspor | Calon edit Excel, belum matang; ditunda (OE-7) |
| [SuperDoc](https://github.com/superdoc/docx-editor) | AGPL-3.0 atau berbayar | Edit Word | Cadangan. Repo Works publik tanpa lisensi, jadi AGPL perlu keputusan pemilik |
| [Univer](https://univer.ai/compare/) | Inti Apache-2.0 | Edit lembar kerja | Tidak: buka/simpan `.xlsx` hanya di versi Pro |
| ONLYOFFICE, LibreOffice WASM | AGPL / MPL | Paket kantor lengkap | Tidak: butuh server, atau paket sekitar 240 MB |

Risiko:

- **`@silurus/ooxml`:** versi 0.x dan kodenya ditulis agen AI. Karena hanya membaca, berkas pengguna tidak ikut rusak.
- **`docx-editor`:** komentar, pembuatan lacak perubahan, dan grafik lengkap hanya ada di [Pro, US$500/bulan](https://www.docx-editor.dev/pricing). Works memakai paket gratis dan tidak memasang `pro`, `editor-api`, `docx-to-pdf`, atau `telemetry`. Repo dan situs versi lamanya pernah hilang pada Juni 2026: kunci versi dan simpan salinan paket.
- **`react-xlsx`:** ada isu terbuka soal format bersyarat, warna format angka, komentar sel, dan hitung ulang saat dibuka. Ukuran terpasang ±74 MB. Ekspor menulis ulang berkas.
- **Font:** bila font dokumen tidak ada di komputer, pemenggalan baris dan halaman bisa berbeda. `googleFonts()` mengunduh dari CDN dan tidak dipakai.

Belum ada pustaka yang dijalankan di Works. Data di atas berasal dari README, npm, dan [satu uji pihak ketiga](https://benchmarks.law/editors-trial/round-trip): `docx-editor` 100%, tetapi hanya satu dokumen yang disimpan tanpa diedit.

## 4. Keputusan

| # | Keputusan | Status |
|---|---|---|
| OE-1 | Tampilan dulu, lalu edit Word, lalu edit Excel. Edit dibuka hanya bila lulus uji berkas tidak rusak | Disetujui 2026-12-24 |
| OE-2 | `Ctrl+S` menimpa berkas asli setelah versi sebelumnya dicadangkan; ditolak bila berkas berubah di aplikasi lain | Disetujui 2026-12-24 |
| OE-3 | PowerPoint: tampilan saja | Disetujui 2026-12-24 |
| OE-4 | PB-1 (tab hanya membaca) direvisi: Word, Excel, dan CSV boleh diedit. Jenis lain tetap hanya baca | Disetujui 2026-12-24 |
| OE-5 | R.3 (riset pratinjau asli) dilebur ke 34.19a | Disetujui 2026-12-24 |
| OE-6 | Deretan lembar di bawah tabel tetap seperti Excel (pengecualian N-3), karena lembar adalah bagian isi berkas dan sudah ada sekarang | Disetujui 2026-12-24 |
| OE-7 | 34.19e hanya edit CSV dengan tabel milik Works. Edit Excel ditunda; Excel tetap hanya baca. Mengganti bagian Excel di OE-1 dan OE-4 | Keputusan pemilik 2026-12-25 |

## 5. Perilaku

- **Tampilan:** warna asli di atas kertas putih, juga di tema gelap. Zoom, jumlah halaman, nomor slide, dan deretan lembar ada di bilah bawah. Batas 500 baris hilang.
- **Gagal digambar:** kembali ke tampilan sederhana yang sekarang, dengan keterangan dan tombol buka di aplikasi asli.
- **Edit:** berkas selalu terbuka dalam mode baca. Tombol Edit memuat editor dan bilah alat, dan tab tidak lagi sementara. Done kembali ke mode baca.
- **Simpan:** tombol Save atau `Ctrl+S`; tidak ada simpan otomatis. Titik di tab menandai perubahan yang belum disimpan. Menutup tab menawarkan Save, Don't save, Cancel. Keluar dari Works dengan perubahan yang belum disimpan memakai pertanyaan yang sama.
- **Previous versions:** di menu titik tiga. Restore mencadangkan versi sekarang dulu.
- **Berkas berubah di luar:** tanpa perubahan pengguna, tab dimuat ulang otomatis. Dengan perubahan pengguna, muat ulang berhenti dan pilihannya Reload, Save as copy, atau Overwrite. Overwrite tetap mencadangkan versi di disk.
- **Berkas dibuka di Word/Excel atau cadangan gagal:** tidak disimpan, perubahan tetap ada di tab, dan ada pilihan Save as copy.
- **Hanya baca:** Excel (OE-7), `.xlsm`, dan berkas bertanda tangan digital. Menekan Edit menampilkan alasannya.
- **Tidak ditampilkan:** `.doc`, `.xls`, dan berkas berkata sandi; ada tombol buka di aplikasi asli.
- **CSV:** sel tetap teks, sehingga `00127` tidak berubah. Pemisah, encoding, BOM, dan akhir baris asli dipertahankan.
- **Remote:** tidak mendapat fitur ini (sama dengan PB-5).

## 6. Irisan

Setelah 34.18d. Urutan: `34.19a → 34.19b → 34.19c 🔒 → 34.19d → 34.19e ⏸ → 34.19f`.

| Irisan | Isi | Berkas utama | Selesai bila | Ukuran |
|---|---|---|---|---|
| 34.19a | **Uji pustaka (menggantikan R.3).** Ketiga calon di Electron dengan berkas contoh: kemiripan, ukuran installer, memori, waktu beku, CSP, akses jaringan, simpan ulang | `docs/design/`, cabang percobaan yang tidak di-merge | Laporan angka dan rekomendasi | S-h |
| 34.19b | **Tampilan asli** Word, Excel, CSV, PowerPoint di tab dan modal; batas XML 34.18b-2 diukur ulang; tampilan lama menjadi cadangan | `chat-office-preview.tsx`, `lib/office-preview.ts`, `components/file-preview/*` | Sesuai mockup; tidak ada permintaan jaringan | S-h |
| 34.19c 🔒 | **Simpan aman.** IPC `file:save`, cadangan, versi sebelumnya; perbarui `security-model.md` | `file-preview-ipc.mjs`, `preload.cjs`, `store/checkpoints.py`, `routers/checkpoints.py` | Semua kasus di §7 ditolak tanpa kerusakan | S-h |
| 34.19d | **Edit Word:** mode edit, bilah alat, bentrok, tutup tab | `components/file-preview/*`, `lib/workspace/*` | Lulus uji simpan ulang; Word membukanya tanpa pesan perbaikan | S-h |
| 34.19e | **Edit CSV** dengan tabel milik Works. Edit Excel ditunda (OE-7) | `components/file-preview/*` | Sel tetap teks; pemisah, encoding, BOM, dan akhir baris asli tidak berubah | S-h |
| 34.19f | **Audit** | dokumen | Laporan | S-m |

## 7. Keamanan (34.19c)

| Ancaman | Penanganan |
|---|---|
| UI yang disusupi menulis ke path sembarang | Hanya berkas yang izinnya lolos pemeriksaan baca yang sama; ekstensi hanya `.docx`, `.csv`; isi harus cocok dengan ekstensi (`file-media.mjs`) |
| Izin baca dipakai untuk menulis | Berkas pilihan dialog hanya diberi izin baca di 34.18a. Izin tulisnya terpisah dan diminta saat Edit ditekan |
| Versi orang lain tertimpa | Hash saat dibuka dikirim bersama simpan; bila berbeda, simpan ditolak |
| Berkas rusak karena mati listrik atau disk penuh | Tulis ke berkas sementara di folder yang sama, `fsync`, lalu ganti; cadangan harus berhasil dulu |
| Symlink, junction, `..`, UNC | Pemeriksaan 34.18a berlaku lagi saat menyimpan |
| Makro, tautan luar, dan data luar | Tidak dijalankan dan tidak diambil; CSP tetap |
| Agen memakai jalur ini | Tidak: `file:save` hanya untuk UI desktop. Agen tetap lewat tool dan izin yang ada |

## 8. Verifikasi (oleh worker)

- **Berkas contoh:** rumus, sel gabungan, format bersyarat, grafik, pivot, gambar, header/footer, catatan kaki, lacak perubahan, komentar, makro, 50.000 baris.
- **Tampilan:** dibandingkan berdampingan dengan hasil Word dan Excel asli.
- **Simpan ulang:** buka, ubah satu hal, simpan, bandingkan isi zip, lalu buka di Word/Excel tanpa pesan perbaikan.
- **IPC:** hash berbeda, berkas terkunci, disk penuh, path di luar izin, cadangan gagal.
- **Electron:** terang dan gelap, 1280 dan 720, papan ketik.

## 9. Tidak termasuk

Edit Excel (ditunda, OE-7), edit PowerPoint, komentar dan lacak perubahan baru di Word, membuat makro, kolaborasi, edit di perangkat remote, serta membuka `.doc` dan `.xls`.
