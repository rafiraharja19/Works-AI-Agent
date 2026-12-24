# Hasil uji pustaka Office (34.19a)

Tanggal uji: 25 Desember 2026. Rencana acuan: [rencana-office-asli-edit.md](rencana-office-asli-edit.md) §3 sampai §6.

## 1. Ringkasan

**Uji ini baru selesai untuk satu dari tiga pustaka.** Sesi worker mencapai batas dua kali compact.

| Pustaka | Kegunaan | Status | Rekomendasi |
|---|---|---|---|
| `@silurus/ooxml` 0.91.2 | Tampilan Word, Excel, CSV, PowerPoint | Sudah diuji | **Pakai dengan syarat** (§6) |
| `@docx-editor.dev/react` + `core` 2.46.0 | Edit Word | **Belum diuji di Electron** | Belum ada |
| `@extend-ai/react-xlsx` 0.27.0 | Edit Excel | **Belum diuji di Electron** | Belum ada |

## 2. Cara uji

- Electron 44.9.2, Node 24.19.0, React 19.2.0, dibangun dengan Vite 8.3.4.
- Skema `app://`, `csp.mjs`, dan `static-files.mjs` diambil dari Works tanpa diubah.
- Pembanding: Microsoft Office 16 yang sudah ada di komputer (ekspor PDF/PNG). Berkas contoh dibuat sendiri. Berkas pribadi tidak dibuka.
- Harness ada di branch `uji-34-19a-office` (commit `574a9af6`), folder `uji/office-34-19a/`. Branch itu tidak di-merge.
- Harness dijalankan dari folder sementara di luar repo. Salinan di repo belum dijalankan ulang dari lokasi repo.

## 3. Pemasangan dan lisensi (ketiga pustaka)

Dipasang di folder baru di luar repo dengan `--ignore-scripts`. Tidak ada paket calon yang punya skrip pemasangan. Paket `pro`, `editor-api`, `docx-to-pdf`, dan `telemetry` tidak terpasang. Pemasangan pertama menambah 68 paket (termasuk React). `npm audit`: 0 kerentanan pada paket calon dan turunannya.

| Paket | Lisensi | Ukuran setelah dibuka (byte) |
|---|---|---|
| `@silurus/ooxml` 0.91.2 (tanpa dependensi) | MIT | 22.646.301 |
| `@docx-editor.dev/react` 2.46.0 | Apache-2.0 | 2.141.870 |
| `@docx-editor.dev/core` 2.46.0 | Apache-2.0 | 14.565.336 |
| `@extend-ai/react-xlsx` 0.27.0 | MIT | 75.572.928 |

Lisensi turunan: MIT (radix, floating-ui, prosemirror, fast-xml-parser, fflate, harfbuzzjs, React), Apache-2.0 (`@docx-editor.dev/i18n`, `class-variance-authority`, `emf-converter`), `(MIT AND Zlib)` (`pako` 1.0.11), 0BSD (`tslib`). `silurus` membawa `THIRD_PARTY_NOTICES` (MathJax Apache-2.0, Natural Earth). `yjs` dan `pdf-lib` adalah peer opsional `core` dan tidak dipasang.

Integritas (sha512 dari registry):

```
@silurus/ooxml          sha512-S8CUhBWrWrEcfOOBbmL2SqUbfZkwqiZ8sH4fjgd+TLKp6lAOCFrr0R88lT6RTGf8duwOs7CkdPuTF+8TosrGig==
@docx-editor.dev/react  sha512-fBsDhoa4Ymh82OFUQp4yMqi3pPde8BBhdltSov3Np8fz3/14amXg9VN7lDw2MuyNqslPmCoYzlPdhrePnO9JsQ==
@docx-editor.dev/core   sha512-g4+Sx7uLhDcktzqGAVq48/0SvoOOBPrlOqngTKdZXR+E6y/16/9qQDKgkVdik0UogM0Dk3Y4i4qO9A5YLsVvKA==
@extend-ai/react-xlsx   sha512-xx/ae7ZbsW351T5apb3Del7fdvaFzRRXqu0cBQF6sLqKtv0EQjX4bSETOjzSi2pylVN7g8FteATSAP8/fijbSQ==
```

Tarball disimpan di folder sementara `D:\Works-AI-Agent\_tmp-uji-office-34-19a\tarball\`.

**Temuan di luar cakupan:** Vite 8.3.4 (alat bangun, sama dengan yang terpasang di Works) masuk rentang advisory kritis `GHSA-p4f5-76q4-ffq7` (8.3.0 sampai 8.3.6, server dev yang terbuka ke jaringan; diperbaiki di 8.4.6). Harness hanya memakai `vite build`.

## 4. Hasil `@silurus/ooxml`

### 4.1 Kemiripan dengan Microsoft Office

| Jenis | Benar | Berbeda atau hilang |
|---|---|---|
| Word | 3 halaman, pemisah halaman sama. Heading, rata kiri-kanan, font pengganti, daftar bertingkat, tabel gabungan, gambar, grafik, header, footer "Halaman X dari Y", catatan kaki | Bawaan menampilkan hasil akhir: teks terhapus tersembunyi, sisipan tidak ditandai, komentar tidak tampil. Dengan `showTrackedChanges` dan `comments` keduanya tampil. Judul grafik otomatis "Chart Title" hilang |
| Excel | Sel gabungan, warna, garis, format bersyarat, penanda komentar, tautan, dua grafik, gambar, baris beku, tab lembar, gaya tabel, pivot | Format angka mengikuti bahasa Electron ("Rp 1,562,500"); beres dengan `regionalFormat: "id-ID"`. Format 38 negatif "(31.250)" (Excel "-31.250"). Sumbu grafik kolom mulai dari 0 (Excel 1.520.000). Total pivot tampil "2E+06" karena kolom agak sempit. Warna ikon lebih terang. Cacat kecil di bingkai grafik pai |
| PowerPoint | 4 slide, gambar, poin, tabel gabungan, bentuk, grafik | Tidak terlihat perbedaan berarti |
| CSV | Nilai tetap teks (`00127`, `=SUM(A1)`, `1.234,50`), BOM dan huruf beraksen benar | Pemisah `;` **tidak dideteksi otomatis**; aplikasi harus mengirim `delimiter`. Lebar kolom tidak menyesuaikan isi |

Berkas bertanda tangan dan `.xlsm` terbuka. Pustaka hanya membaca, jadi makro tidak dijalankan dan berkas tidak diubah. Gambar digambar di canvas. Pembaca layar belum diuji.

### 4.2 CSP dan jaringan

- **CSP: 0 pelanggaran** di semua kasus (utas utama, mode worker, tampilan markup, tema gelap). CSP Works tidak dilonggarkan.
- **Jaringan: 0 permintaan keluar** di semua kasus, dicatat oleh `session.webRequest` dan proxy paksa. Permintaan pancingan ke `canary.invalid` tercatat di keduanya, jadi penyadapnya hidup. `googleFonts` tidak diaktifkan.

### 4.3 Memori dan waktu beku

"Muat" = dari mulai muat sampai tergambar. "Beku" = tugas terpanjang di utas utama. "Memori" = puncak working set proses renderer. Halaman kosong: 67 MB.

| Berkas | Muat (ms) utama / worker | Beku (ms) utama / worker | Memori (MB) utama / worker |
|---|---|---|---|
| Word contoh, 3 halaman | 602 / 759 | 209 / 69 | 227 / 246 |
| Excel contoh | 304 / 448 | 67 / 66 | 210 / 224 |
| PowerPoint contoh | 307 / 297 | 60 / 0 | 162 / 164 |
| CSV contoh | 122 / 255 | 93 / 62 | 129 / 145 |
| Word 111 halaman | 3.910 / 3.933 | 213 / 59 | 517 / 513 |
| Word 474 halaman (41 KB) | 15.502 / 15.362 | 363 / 60 | 1.339 / 1.387 |
| PowerPoint 60 slide | 423 / 456 | 61 / 0 | 214 / 233 |
| Excel 50 ribu baris (batas dinaikkan) | 422 / 540 | 195 / 202 | 318 / 464 |
| CSV 100 ribu baris (batas dinaikkan) | 1.455 / 2.021 | 736 / 731 | 457 / 531 |

- Dengan batas bawaan, Excel 50 ribu baris dan CSV 100 ribu baris **ditolak** (`cells 250001 > 250000`). Batas dinaikkan lewat `xlsxWorksheetLimits`: `maxRows: 200000`, `maxCells: 2000000`, `maxOwnedUtf8Bytes: 134217728`, `maxJsonBytes: 268435456`.
- Mode worker tidak membantu CSV besar (tetap beku sekitar 0,7 detik).

### 4.4 Berkas rusak dan zip bom

Semua berkas bom (bom XML, sel jauh, gambar raksasa) **lolos** pemeriksaan `file-media.mjs`. XML rusak juga lolos; ZIP terpotong sudah ditolaknya (`mismatch`).

| Berkas | Hasil dengan batas bawaan |
|---|---|
| ZIP terpotong (docx, xlsx, pptx) | Ditolak cepat (`OoxmlError`, ≤100 ms) |
| XML rusak (docx, xlsx, pptx) | **Tidak melempar error**; muncul kartu error bawaan berbahasa Inggris. Deteksi lewat `partFailures` / `onPartFailure` |
| Bom XML docx (3 header × 50 MB) | **Memori lewat 1.500 MB**, proses dimatikan harness |
| Bom XML xlsx dan pptx (150 MB) | Ditolak (`declared-inflated-bytes` > 128 MiB), memori sekitar 115 MB |
| Sel di `XFD1048576` | Tampil normal (324 ms, 205 MB) |
| Gambar 16000×16000 piksel | Ditolak (`OoxmlDecodedImageLimitError`) |

Dengan `resourceLimits: { maxArchiveEntryBytes: 33554432, maxTotalInflatedBytes: 100663296 }`, bom docx ditolak di bawah 150 ms (sekitar 140 MB) dan Word 474 halaman tetap terbuka.

`file-media.mjs` yang sekarang **menolak** Excel 50 ribu baris (`expands_too_much`). CSV dan `.xlsm` tidak diperiksa olehnya.

### 4.5 Ukuran

Hasil bangun produksi berisi penampil docx, xlsx, dan pptx.

- Tambahan bundel: sekitar 85 sampai 90 berkas, **17,4 MB** mentah.
- Perkiraan tambahan installer: **sekitar 4,4 MB** (kompresi LZMA). Installer asli tidak dibangun.
- Terbesar: worker docx 3,06 MB, wasm docx 2,40 MB, wasm pptx 2,06 MB, wasm xlsx 1,99 MB.

Yang dimuat saat tab dibuka (KB di atas halaman kosong):

| Format | Utas utama | Worker |
|---|---|---|
| Word | 5.856 | 8.846 |
| Excel | 5.469 | 7.298 |
| PowerPoint | 5.525 | 7.394 |
| CSV | 3.532 | 5.343 |

Harness mengimpor ketiga penampil dari satu modul. Muat malas per format di Works seharusnya lebih kecil, tetapi belum diukur.

### 4.6 Tema gelap dan "Preview theme"

Halaman dan sel tetap warna asli di kertas putih (sesuai rencana §5). Yang bisa mengikuti tema hanya latar di sekeliling (opsi `background`) dan bilah gulir. Kepala kolom/baris dan bilah tab Excel tetap terang; opsi tema gelap untuk itu tidak ditemukan. "Preview theme" per tab bisa untuk latar saja.

### 4.7 Simpan ulang

Tidak berlaku: pustaka ini tidak bisa menyimpan.

## 5. `@docx-editor.dev` dan `@extend-ai/react-xlsx`: belum diuji

Keduanya hanya sampai **bisa dibangun**. Belum ada hasil kemiripan, CSP, jaringan, memori, simpan ulang, atau tema. Jangan anggap lolos.

Temuan dari membaca paket dan hasil bangun (belum dibuktikan saat jalan):

- docx-editor: potongan bundel 2.391 kB (gzip 743 kB) ditambah data font sekitar 0,7 sampai 1 MB. README menyarankan paket tambahan `@docx-editor.dev/fonts`, yang **tidak ada di daftar versi terkunci**. Google Fonts harus diaktifkan sendiri. API: `save()`, mode edit/view/suggesting, `colorMode` light/dark/system.
- react-xlsx: potongan bundel internal 648 kB. API: `useXlsxViewerController` (`readOnly`, `useWorker`, `maxFileSizeBytes` bawaan 25 MB), `setCellValue`, `getXlsxBytes()`, prop `isDark`.

## 6. Rekomendasi untuk `@silurus/ooxml`: pakai dengan syarat

Syarat untuk 34.19b:

1. Kirim `resourceLimits` yang ketat (32 MiB per entri, 96 MiB total sebagai awal). Batas bawaan membiarkan bom docx menghabiskan memori. Batas ketat sudah diuji pada bom docx dan Word 474 halaman, belum pada Excel dan PowerPoint besar.
2. Naikkan `xlsxWorksheetLimits` untuk berkas 50 ribu sampai 100 ribu baris.
3. Set `regionalFormat` dari lokal pengguna.
4. Pakai `partFailures` untuk kembali ke tampilan lama; jangan hanya menangkap error.
5. Deteksi pemisah CSV di aplikasi lalu kirim `delimiter`.
6. Putuskan apakah lacak perubahan dan komentar ditampilkan (`showTrackedChanges`, `comments`). Saran: tampilkan, supaya pengguna tahu isinya ada.
7. Pakai mode worker untuk Word besar.
8. Muat malas per format.

Word ratusan halaman tetap memakai sekitar 1,4 GB. Pada komputer dengan memori terbatas, 34.19b perlu batas tambahan (misalnya jumlah halaman atau ukuran XML).

## 7. Dampak pada irisan

| Irisan | Dampak |
|---|---|
| 34.19a | **Belum selesai.** Sisa: uji docx-editor dan react-xlsx |
| 34.19b | Bisa jalan dengan `silurus` dan syarat di §6. Batas 34.18b-2 perlu diukur ulang karena Excel 50 ribu baris ditolak sekarang |
| 34.19c | Tidak bergantung pada pustaka tampilan |
| 34.19d | Tunggu uji docx-editor, terutama simpan ulang |
| 34.19e | Tetap ditahan. Keputusan pemilik butuh uji react-xlsx dulu |
| 34.19f | Tidak berubah |

## 8. Tidak diuji

- docx-editor dan react-xlsx di Electron (semua ukuran pada §5 rencana).
- Simpan ulang Word dan Excel.
- Beku saat menggulir berkas besar.
- Pembaca layar.
- Installer asli dan muat malas per format.
- Font di luar contoh, teks kanan-ke-kiri dan CJK, berkas berkata sandi, gambar EMF/WMF.
- Tes repo, lint, dan suite penuh: tidak dijalankan karena tidak ada kode produk yang berubah.

## 9. Hasil `@docx-editor.dev` 2.46.0 (sesi 2)

Electron, skema, dan CSP sama dengan §2. Suntingan diketik lewat `webContents.insertText`. Word 16 yang ada di komputer dijalankan sebagai instans sendiri dengan `OpenAndRepair: false`, peringatan dimatikan, dan makro dinonaktifkan.

### 9.1 Simpan ulang

Contoh: `contoh.docx` (komentar, lacak perubahan, catatan kaki, header/footer, grafik dan buku kerja tersemat, gambar, penomoran, gaya), `kaya.docx` (5 kontrol isi, daftar isi, tautan, bookmark, persamaan, kotak teks, bentuk, WordArt, SmartArt, bagian melintang dua kolom, catatan akhir, font tersemat, `customXml`, glossary), `makro.docm` (proyek VBA sungguhan dari `Zotero.dotm`), `ttd.docx` (tanda tangan **palsu**), `besar.docx` (111 halaman), `raksasa.docx` (474 halaman).

**Simpan tanpa mengubah (6 berkas): lulus.**

- Tidak ada bagian yang hilang atau ditambah. Jumlah elemen, atribut, dan teks XML sama.
- Media, font tersemat, buku kerja grafik, dan `vbaProject.bin` sama.
- Byte XML **tidak** sama: deklarasi `<?xml ...?>` dibuang dan prefix namespace ditulis ulang. Hanya 3 dari 31 bagian `contoh.docx` yang identik per byte.
- Ekspor PDF Word: jumlah halaman sama dan **0 halaman berbeda piksel** (3, 2, 3, 111, dan 474 halaman).

**Sesudah satu kata diketik (6 berkas):**

- Satu-satunya beda isi XML adalah teks yang diketik.
- **Temuan: berkas `.rels` milik bagian biner dibuang.** `word/_rels/vbaProject.bin.rels` hilang dari `.docm` (`vbaData.xml` jadi yatim). `_xmlsignatures/_rels/origin.sigs.rels` hilang dari berkas bertanda tangan. Word tetap membuka keduanya tanpa dialog, tetapi ikatan data makro (dan tanda tangan proyek VBA bila ada) putus. `.rels` milik grafik dan `customXml` selamat.
- Halaman berbeda piksel sesuai suntingan (halaman 1 saja; pada `besar` dan `raksasa` teks mengalir ulang ke semua halaman).

**Buka di Word:** `contoh`, `kaya`, `makro`, `besar`, `raksasa` (asli, simpan ulang, suntingan) terbuka tanpa dialog perbaikan. Jumlah komentar, revisi, catatan kaki, kontrol isi, dan bentuk sama. Kontrol positif: `rusak-xml.docx` ditolak Word. `ttd.docx` asli dan hasil simpan ulangnya ditolak Word ("Command failed") karena tanda tangannya palsu; hasil suntingannya terbuka karena ikatan tanda tangan hilang. **Tanda tangan asli belum diuji**: XML ditulis ulang, jadi tanda tangan pasti tidak sah lagi.

`save()` memakan 33 sampai 80 ms (111 dan 474 halaman termasuk), 230 sampai 280 ms untuk `kaya.docx`.

### 9.2 Suntingan dasar

Masukan lewat kejadian tetikus dan papan ketik Electron. Tiap langkah disimpan lalu XML-nya diperiksa.

| Uji | Hasil |
|---|---|
| Ketik huruf beraksen dan emoji (`é ñ 😀`, keluarga ZWJ, bendera 🇮🇩) | Tersimpan utuh |
| Backspace atas emoji | Satu tekan menghapus satu grafem utuh |
| Ketik tombol per tombol | Lulus. Papan ketik Indonesia memakai tata letak US; tata letak lain dan IME tidak diuji |
| Undo 3 kali, redo 3 kali (Ctrl+Z, Ctrl+Y) | Kembali ke asli, lalu pulih. Ketikan beruntun digabung dalam satu langkah |
| Tebal (Ctrl+B), daftar berpoin, tabel 2×3 dengan Tab | Lulus (daftar dan tabel lewat API `exec`, bukan klik bilah alat) |
| Sisip gambar PNG | Lulus lewat `executeImageCommand` (perlu `mime`, `widthPoints`, `heightPoints`). Dialog berkas dari menu tidak diuji |
| Tempel HTML berbahaya (kejadian `paste` buatan; papan klip komputer tidak disentuh) | Tebal, miring, daftar, dan tabel dipertahankan. `script`, `img` luar, `onerror`, `iframe`, `style`, dan tautan `javascript:` dibuang (teksnya tinggal). Tautan `https` tetap jadi tautan. `window.__pwn` tidak terisi |
| Sunting di catatan kaki, header (klik ganda), kontrol isi, kotak teks, halaman dua kolom | Masuk ke bagian yang benar. Kotak teks diperbarui di `mc:Choice` dan `mc:Fallback` |
| Sunting di dalam rentang komentar dan di paragraf berisi lacak perubahan | Komentar, `w:ins`, dan `w:del` tetap ada. Suntingan baru tidak dilacak (mode edit) |

Word membuka hasil-hasil ini tanpa dialog, dengan jumlah komentar, revisi, catatan kaki, dan kontrol isi yang sama.

**Batas penting pustaka bebas:** sisipan terlacak ditandai, tetapi **teks terhapus disembunyikan dan komentar tidak ditampilkan** (tombol komentar mati; fitur itu ada di paket `@docx-editor.dev/pro`, tidak diuji). Pengguna bisa menyunting dokumen tanpa tahu ada komentar.

### 9.3 CSP dan jaringan

- **0 pelanggaran CSP dan 0 permintaan keluar** di semua kasus (tampil, simpan ulang, suntingan, tempel HTML berbahaya), dengan CSP Works tanpa diubah. Pancingan `canary.invalid` tercatat di kedua penyadap.
- Tidak ada galat atau peringatan konsol.
- `googleFonts()` tidak dipakai. Klik pada tautan di dalam dokumen tidak diuji.
