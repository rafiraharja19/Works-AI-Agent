# Hasil uji pustaka Office (34.19a)

Tanggal uji: 25 Desember 2026. Rencana acuan: [rencana-office-asli-edit.md](rencana-office-asli-edit.md) §3 sampai §6.

## 1. Ringkasan

**Ketiga pustaka sudah diuji.** `@silurus/ooxml` di sesi 1, `@docx-editor.dev` di sesi 2, `@extend-ai/react-xlsx` di sesi 3.

| Pustaka | Kegunaan | Rekomendasi |
|---|---|---|
| `@silurus/ooxml` 0.91.2 | Tampilan Word, Excel, CSV, PowerPoint | **Pakai dengan syarat** (§6) |
| `@docx-editor.dev/react` + `core` 2.46.0 | Edit Word | **Pakai dengan syarat** (§9.7), hanya untuk mode edit |
| `@extend-ai/react-xlsx` 0.27.0 | Edit Excel | **Jangan pakai untuk menyunting** (§10.6) |

## Keputusan untuk pemilik

### Yang bisa dan tidak bisa dilakukan pengguna

| Pustaka | Bisa | Tidak bisa |
|---|---|---|
| silurus (tampilan) | Melihat Word, Excel, CSV, dan PowerPoint di dalam Works dengan tampilan mirip Office | Mengubah apa pun. Tema gelap hanya di latar sekitar halaman |
| docx-editor (edit Word) | Mengetik, memformat, lalu menyimpan `.docx` | Melihat grafik, komentar, dan teks terlacak di dalam editor |
| react-xlsx (edit Excel) | Mengisi sel dan rumus di buku sederhana, undo, redo | Menyisip atau menghapus baris dan kolom. Menyunting CSV |

### Risiko isi hilang

| Pustaka | Risiko |
|---|---|
| silurus | Tidak ada, karena tidak pernah menulis berkas |
| docx-editor | Rendah, dengan satu pengecualian: berkas `.docm` dan bertanda tangan kehilangan bagian penting. Jadikan keduanya hanya bisa dilihat |
| react-xlsx | **Tinggi.** Sesudah tempel atau ubah format: makro terhapus, atau Excel tidak mau membuka berkasnya. Pada buku dengan rumus tertentu, angka lama ikut tersimpan. Tidak ada peringatan |

### Tambahan ukuran aplikasi (perkiraan installer)

| Pustaka | Tambahan |
|---|---|
| silurus | sekitar 4,4 MB |
| docx-editor | sekitar 2,2 MB |
| react-xlsx | sekitar 14 MB |

Angka dihitung dari hasil bangun, bukan dari installer asli.

### Usul urutan

1. **34.19b** tampilan asli dengan silurus. Paling besar manfaatnya dan tidak bisa merusak berkas.
2. **34.19c** simpan aman, dengan cadangan berkas asli. Harus selesai sebelum ada fitur edit.
3. **34.19d** edit Word dengan docx-editor, sesuai syarat §9.7.
4. **34.19e dibatasi ke CSV**, memakai tabel buatan sendiri. Setiap sel disimpan sebagai teks apa adanya.
5. **34.19f** audit.

**Edit Excel: tunda.** react-xlsx bisa merusak berkas tanpa peringatan. Untuk mengubah `.xlsx`, pengguna membukanya di Excel. Pertimbangkan lagi bila ada versi pustaka yang memperbaiki tiga cacat di §10.6, atau ada calon lain.

Pilihan yang tidak disarankan: memakai react-xlsx dan hanya mengizinkan isi sel. Risiko angka lama tetap ada, dan tambahan 14 MB terlalu besar untuk fitur sesempit itu.

**Yang perlu pemilik putuskan:** setuju 34.19e dibatasi ke CSV dan edit Excel ditunda?

## 2. Cara uji

- Electron 44.9.2, Node 24.19.0, React 19.2.0, dibangun dengan Vite 8.3.4.
- Skema `app://`, `csp.mjs`, dan `static-files.mjs` diambil dari Works tanpa diubah.
- Pembanding: Microsoft Office 16 yang sudah ada di komputer (ekspor PDF/PNG). Berkas contoh dibuat sendiri. Berkas pribadi tidak dibuka.
- Harness ada di branch `uji-34-19a-office` (commit `44040f08`), folder `uji/office-34-19a/`. Branch itu tidak di-merge.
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

## 5. Catatan paket dari sesi 1

Hasil uji saat jalan ada di §9 (docx-editor) dan §10 (react-xlsx).

Temuan dari membaca paket dan hasil bangun (sesi 1):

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
| 34.19a | Selesai diuji. Menunggu keputusan pemilik |
| 34.19b | Bisa jalan dengan `silurus` dan syarat di §6. Batas 34.18b-2 perlu diukur ulang karena Excel 50 ribu baris ditolak sekarang |
| 34.19c | Bisa jalan. Tambahan dari §9: tulis hanya bila pengguna mengubah isi (simpan tanpa suntingan pun menulis ulang byte XML), dan simpan cadangan berkas asli sebelum menimpa |
| 34.19d | Bisa jalan dengan docx-editor dan syarat di §9.7. Uji simpan ulang lulus untuk isi XML; syarat "Word membukanya tanpa pesan perbaikan" terpenuhi pada contoh yang diuji |
| 34.19e | Usul: dibatasi ke CSV dengan tabel sendiri; edit Excel ditunda (§10.6) |
| 34.19f | Tidak berubah |

## 8. Tidak diuji

- react-xlsx: tanda tangan digital asli (yang diuji tiruan), clipboard Excel asli, hapus isi, potong, sembunyikan baris, urutkan, ubah pivot, gulir berkas besar, dan penyebab Excel menolak hasil tulis ulang.
- docx-editor: tanda tangan digital asli, IME dan tata letak papan ketik selain US, tombol bilah alat untuk daftar dan tabel, dialog sisip berkas, klik tautan, paket `pro`, `@docx-editor.dev/fonts`, penangkapan kegagalan buka lewat kode, dan bom berkompresi rendah.
- Beku saat menggulir berkas besar dengan silurus.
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

`save()` segera sesudah dibuka memakan 33 sampai 80 ms (111 dan 474 halaman termasuk), 230 sampai 280 ms untuk `kaya.docx`. Sesudah menggulir dan mengetik, `save()` memakan 255 sampai 433 ms.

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

### 9.4 Kemiripan dengan Word

Dibandingkan dengan ekspor PDF Word untuk `contoh.docx` dan `kaya.docx`. Uji memakai `fonts={[]}`, jadi teks memakai font yang terpasang di komputer.

**Sama:** jumlah halaman (2, 3, 111, 474), header dan footer "Halaman X dari Y", heading, rata kiri-kanan, daftar bertingkat, tabel gabungan, gambar, catatan kaki dan catatan akhir, daftar isi, kontrol isi, persamaan, kotak teks, bentuk, dan halaman melintang.

**Berbeda atau hilang:**

- **Grafik tidak digambar.** Muncul kotak "Chart not shown". Dokumentasi paket menyebut grafik, sebagian diagram DrawingML, efek bentuk, dan jalur teks VML memerlukan `@docx-editor.dev/pro/drawing`. Berkas grafiknya tetap utuh saat disimpan.
- **Komentar tidak tampil dan teks terhapus disembunyikan** (§9.2).
- **Dua kolom:** Word membagi teks `kaya.docx` halaman 2 ke dua kolom; pustaka hanya mengisi kolom kiri.

### 9.5 Memori dan waktu beku

"Muat" dan "Beku" (tugas terpanjang) diukur seperti §4.3. Memori adalah puncak working set renderer.

| Berkas | Muat (ms) | Beku saat muat (ms) | Memori muat / saat menyunting (MB) |
|---|---|---|---|
| `contoh.docx`, 3 halaman | 406 | 398 | 149 / 183 |
| `kaya.docx`, 2 halaman | 571 | 197 | 210 / - |
| `besar.docx`, 111 halaman | 324 | 151 | 214 / 304 |
| `raksasa.docx`, 474 halaman | 376 | 141 | 281 / 390 |

Saat menyunting `raksasa.docx`: menggulir tugas terpanjang 132 ms; mengetik 26 huruf 108 ms (jeda terpanjang 245 ms); Enter 3 kali 126 ms (jeda terpanjang 324 ms). Halaman di luar layar tidak digambar, sehingga memori jauh di bawah penampil silurus (1.339 MB pada berkas yang sama). `besar` dan `raksasa` hanya berisi paragraf teks berulang; dokumen 474 halaman yang penuh gambar dan tabel belum diukur.

**Berkas rusak dan bom (batas bawaan):**

| Berkas | Hasil |
|---|---|
| ZIP terpotong | Dialog "This file did not open", `open.zip-corrupt`, 150 ms |
| XML rusak | Dialog yang sama, `open.xml-malformed`, 140 ms |
| Bom XML (3 header, total 150 MB) | Ditolak, `open.zip-ratio-limit`, 507 ms, 239 MB |
| Gambar 16000×16000 piksel | Dokumen terbuka; gambar diganti kotak "Image exceeds size limits", 170 MB |
| Gambar 15800×15800 piksel | Kotak yang sama; sekali beku sekitar 1 detik, 165 MB |

Tidak ada kasus yang mendekati batas pemutus 1.500 MB, dan batas tambahan dari aplikasi tidak diperlukan untuk contoh ini. `onReady` **tetap dipanggil** saat berkas gagal dibuka, jadi `onReady` bukan tanda berhasil.

### 9.6 Tema dan ukuran

- "Preview theme" adalah submenu Works. Pustaka menerima `colorMode` `light`, `dark`, atau `system`, dan hanya memberi kelas pada wadahnya (`docx-editor dark`). `html`, `body`, dan `localStorage` tidak diubah, jadi pilihan per tab bisa diteruskan.
- `colorMode="dark"` juga **menggelapkan kertas** dan membalik warna isi, berlawanan dengan rencana §5 (kertas tetap putih). Dua aturan CSS mengembalikannya dengan bilah tetap gelap (sudah dicoba): `.docx-editor.dark .docx-page { background: #fff }` dan `.docx-editor.dark .docx-page * { filter: none }`. Aturan kedua mematikan semua `filter` di dalam halaman, dan nama kelas internal bisa berubah antar versi.
- Ukuran tambahan bundel, tanpa React: 35 berkas, **7,9 MB** mentah, 2,7 MB gzip, sekitar **2,2 MB** kompresi LZMA (perkiraan tambahan installer). Saat `.docx` dibuka dimuat sekitar 6 MB (tiga potongan JavaScript dan CSS). Dekoder EMF, TIFF, JPEG CMYK, dan WebP dimuat hanya bila perlu. Angka ini dan angka silurus saling menambah bila keduanya dipakai.

### 9.7 Rekomendasi: pakai dengan syarat

Pakai untuk **mode edit Word** (34.19d). Tampilan tetap memakai silurus, karena silurus menampilkan grafik, komentar, dan lacak perubahan.

Syarat:

1. `.docm` dan berkas bertanda tangan hanya bisa dilihat. Pilihan lain: kembalikan `.rels` bagian biner sesudah `save()` (belum dicoba).
2. Sebelum masuk mode edit, periksa komentar dan lacak perubahan di berkas. Bila ada, beri tahu pengguna bahwa keduanya tidak tampil di editor, atau tolak edit.
3. Beri tahu bahwa grafik tidak tampil di editor tetapi tetap tersimpan.
4. Tulis ke disk hanya bila pengguna mengubah isi (`onChange`), dan simpan cadangan berkas asli (34.19c).
5. Deteksi kegagalan buka secara terpisah dari `onReady` (dari deklarasi tipe ada `DocxEditor.OpenFailure` dan event `error`; belum dicoba).
6. Pertahankan `fonts={[]}` tanpa `googleFonts()`. Muat editor secara malas.
7. Untuk tema gelap, pakai penimpaan CSS di §9.6 atau `colorMode="light"`.

Alasan tidak menolak: simpan ulang menjaga isi XML, Word tidak meminta perbaikan pada contoh yang diuji, CSP dan jaringan bersih, dan memorinya kecil. Alasan tidak "pakai" tanpa syarat: `.rels` biner hilang dan komentar serta teks terhapus tidak terlihat.

## 10. Hasil `@extend-ai/react-xlsx` 0.27.0 (sesi 3)

Electron, skema, dan CSP sama dengan §2. Suntingan dikirim lewat API controller (`setCellValue`), bukan ketikan, kecuali disebut lain. Excel 16 yang ada di komputer dijalankan sebagai instans sendiri dengan peringatan dan makro dimatikan, lalu mengekspor PDF. Kontrol positif: `rusak-xml.xlsx` ditolak Excel, jadi berkas yang butuh perbaikan memang tercatat sebagai gagal.

### 10.1 Simpan ulang

Contoh: `contoh.xlsx` (grafik, pivot dan cache, tabel, komentar, format bersyarat, validasi, tautan, gambar, baris beku), `kaya.xlsx` (tabel dan rujukan terstruktur, nama, sel gabungan, 4 jenis format bersyarat, validasi, komentar lama dan berutas, teks kaya, sparkline, filter otomatis, lembar terproteksi dan tersembunyi, pengaturan cetak, bentuk, kotak teks), `kaya-makro.xlsm` (isi `kaya.xlsx` ditambah proyek VBA sungguhan dari `EUROTOOL.XLAM`), `makro.xlsm` (VBA **palsu**), `contoh-makro-dasar.xlsm`, `ttd.xlsx` (tanda tangan **palsu**).

**Simpan tanpa mengubah (6 berkas): byte identik dengan asli.** Sesudah satu suntingan lalu undo, byte juga identik.

**Sesudah satu sel diisi (6 berkas): lulus.** Tidak ada bagian hilang atau ditambah, dan hanya 1 sel yang berbeda. Pustaka menambal XML lembar yang disunting, bukan menulis ulang buku. `vbaProject.bin`, pivot, grafik, komentar, proteksi, dan berkas tanda tangan tetap ada. Ekspor memakan 24 sampai 562 ms.

**Buka di Excel:** semua hasil terbuka tanpa dialog perbaikan, dengan jumlah lembar, komentar, grafik, pivot, bentuk, tabel, dan nama yang sama dengan asli. Perkecualian: `makro.xlsm` ditolak Excel, tetapi **aslinya juga ditolak** (VBA palsu), jadi bukan akibat pustaka. Halaman PDF yang berbeda hanya yang memuat suntingan atau `CELL("address")` (berisi nama berkas).

**Tanda tangan:** bagiannya tetap ada sesudah isi diubah, sehingga tanda tangan asli akan tercatat tidak sah. Tanda tangan asli tidak diuji.

### 10.2 Hitung ulang: temuan penghalang

**Nilai rumus lama bisa ikut tersimpan tanpa peringatan.**

Diuji pada `kaya.xlsx`: 4 sel masukan diubah (misalnya `C2` 10 menjadi 500). Layar tetap menampilkan `SUM` = 100, berkas tersimpan berisi 100, dan **Excel membukanya dengan tampilan 100** (seharusnya 565). Excel tidak menghitung ulang saat membuka karena pustaka tidak memberi tanda `fullCalcOnLoad`. Ini termasuk rumus biasa: `SUM`, `IF`, `VLOOKUP`/`XLOOKUP`, tanggal, teks, nama, rujukan tabel.

Sebabnya: hitung otomatis hanya hidup bila buku punya paling banyak 1.000 rumus **dan** hitungan awal saat dibuka berhasil. Satu rumus yang tidak didukung mematikannya untuk **seluruh buku**.

| Buku uji (`A1` diubah, `SUM` ada di `B1`) | `SUM` tersimpan benar? |
|---|---|
| Hanya `SUM`, `IF`, rujukan antar lembar | Ya, semua rumus benar |
| Ditambah `LAMBDA` atau `CELL` | Ya |
| Ditambah `LET` | **Tidak** |
| Ditambah `FILTER` | **Tidak** |
| Ditambah rumus array `{=A1:A2*2}` | **Tidak** |
| 1.200 rumus sederhana | **Tidak** |

`recalculate()` manual **tidak bisa dipakai sebagai obat**. Sebagian besar rumus jadi benar, tetapi:

- Hasil salah pada `LET` (`#VALUE!`), `FILTER`, `SORT`, dan rumus array (`#SPILL!`, `#VALUE!`), dan `CELL("address")`. Nilai lama yang benar **tertimpa**, berlawanan dengan syarat di rencana.
- Berkas ditulis ulang seluruhnya: `docProps`, `calcChain`, komentar berutas, pengaturan printer hilang; satu validasi data, satu format bersyarat, sparkline, warna tab, teks kaya, dan sandi proteksi lembar hilang.
- **Excel menolak membuka hasilnya.**

Sama atau tidak dengan Excel di berkas yang hitung otomatisnya hidup: `SUM`, `IF`, rujukan antar lembar, dan `#NAME?` diuji; daftar panjang rumus di atas hanya teruji lewat jalur `recalculate()`.

### 10.3 Suntingan dasar: tulis ulang penuh merusak berkas

| Yang diminta | Hasil |
|---|---|
| Isi sel, rumus baru (`=A1+A2` diketik) | Bisa. Berkas ditambal, bagian lain utuh, Excel membuka |
| Undo, redo (`Ctrl+Z`, `Ctrl+Y`, dan API) | Bisa untuk isi sel. Undo semua mengembalikan isi asli |
| **Sisip atau hapus baris dan kolom** | **Tidak ada.** Tidak ada di controller maupun menu klik kanan, jadi geser rumus tidak bisa diuji |
| Format sel, gabung sel, lembar baru, tempel | Jalan di layar, tetapi **menulis ulang seluruh berkas** (lihat bawah) |
| Salin dari Excel | Nilai masuk ke sel yang benar. Diuji dengan tiruan isi clipboard, bukan clipboard Excel asli |

Antarmuka bawaan hanya punya nama berkas, zoom, unduh, tab lembar, dan menu klik kanan (potong, salin, undo, redo, tempel, sunting, hapus isi, gabung, pilih). Tidak ada bilah rumus atau bilah format.

**Tulis ulang penuh.** Sesudah tempel, ubah format, gabung sel, atau tambah lembar, pustaka tidak lagi menambal berkas asli:

| Berkas sumber | Sesudah disimpan |
|---|---|
| `kaya.xlsx` (tempel, tebal, lembar baru, gabung) | **Excel menolak membuka.** 29 bagian jadi 25 atau 26 |
| `contoh-makro-dasar.xlsm` (tebal) | **Excel menolak membuka.** Jenis isi berubah menjadi `.xlsx` |
| `kaya-makro.xlsm` (tebal) | **Makro terhapus** (`vbaProject.bin` hilang), jenis isi menjadi `.xlsx` |
| `contoh.xlsx` (grafik, pivot; tebal) | Terbuka. Hilang: `docProps`, `calcChain`, satu format bersyarat (data bar) |
| `sederhana.xlsx` | Terbuka. Hilang: `docProps`, `calcChain` |

Yang juga hilang pada `kaya.xlsx`: komentar berutas, pengaturan printer, satu validasi data, sparkline, dan sandi proteksi lembar. Penyebab Excel menolak `kaya.xlsx` tidak didiagnosis. Pustaka tidak memberi peringatan apa pun.

**Temuan lain:**

- **Proteksi lembar tidak ditegakkan.** Sel di lembar terkunci bisa diubah dan tersimpan.
- Di sel berformat umum, `00127` menjadi `127` (diketik maupun ditempel), dan angka 16 digit kehilangan presisi. Excel berperilaku sama. Di sel berformat teks, nol di depan tetap.
- `setCellValue` dengan `=A1+1` menyimpan teks, bukan rumus. Lewat editor sel di layar, rumus jadi rumus.
- Rumus baru di buku yang hitung otomatisnya mati tersimpan tanpa nilai.
- 0 pelanggaran CSP di semua kasus suntingan.

Tidak diuji: hapus isi, potong, sembunyikan baris, urutkan, dan ubah pivot.

### 10.4 CSP, jaringan, memori, berkas rusak, ukuran, tema

**CSP dan jaringan: lulus.** Nol pelanggaran CSP Works dan nol permintaan keluar di semua kasus react-xlsx (penyadap diuji lebih dulu dengan umpan). WASM dan worker jalan dari `app://works` tanpa melonggarkan CSP.

| Kasus | Hasil |
|---|---|
| Buka `contoh.xlsx` | 3 sampai 5 detik, memori renderer 363 sampai 416 MB |
| Buka `besar.xlsx` (50.000 baris, 50.000 rumus, 3,2 MB) | 26 detik, **1.058 MB**. Layar tidak beku (tugas terpanjang 175 ms) |
| Ubah 1 sel `besar.xlsx` lalu simpan | **Melewati 1.500 MB**, dihentikan penjaga harness. Tidak tersimpan |
| `bom-xml.xlsx` (524 KB, mengembang 150 MB) | **Melewati 1.500 MB**, dihentikan penjaga harness |
| `bom-pojok.xlsx` (sel `XFD1048576`) | Aman |
| `rusak-potong.xlsx` | Pesan "Could not load workbook." |
| `rusak-xml.xlsx` (XML lembar terpotong) | **Dibuka tanpa peringatan**, baris setelah potongan (termasuk "Total") hilang dari layar |

Batas bawaan `maxFileSizeBytes` (25 MB) hanya membatasi ukuran berkas terkompresi, jadi tidak menahan bom. Works harus memeriksa ukuran sesudah dikembangkan sebelum memberi berkas ke pustaka. Menyimpan sesudah menyunting `rusak-xml.xlsx` tidak diuji.

**Ukuran tambahan bundel, tanpa React:** 35 berkas, **29,0 MB** mentah, 16,0 MB gzip, sekitar **14,3 MB** LZMA (perkiraan tambahan installer). Itu sekitar 6 kali docx-editor. Saat `.xlsx` dengan grafik dibuka dimuat sekitar 13 MB, 8,5 MB di antaranya mesin WASM.

**Tema gelap:** `isDark` menggelapkan bilah **dan** kisi sel. Grafik dan sel berwarna tetap. `html`, `body`, dan `localStorage` tidak diubah. Menggelapkan bilah saja tidak diuji.

### 10.5 CSV: jangan pakai pustaka ini

Penampil **tidak bisa membuka `.csv`** ("Unable to detect file format"). Mesinnya (`Workbook.fromCsvString` lalu `saveCsvString`, diuji di Node tanpa suntingan) mengubah isi:

| Masukan | Keluaran |
|---|---|
| `00127` | `127` |
| Berkas ber-BOM | BOM hilang |
| Baris kosong | Terhapus, baris di bawahnya naik |
| Akhir baris LF | Jadi CRLF |
| Pemisah `;` dengan koma desimal (`1.234,50`) | Gagal dibaca (`CSV error`), termasuk `contoh.csv` dan `besar.csv` |
| Pemisah `;` tanpa koma | Dibaca sebagai satu kolom |
| Jumlah kolom tidak rata | Gagal dibaca |

`=SUM(A1)`, `1e5`, `+62812`, angka 16 digit, dan tanggal keluar sama. Tombol ekspor CSV bawaan menyimpan **lembar pertama** tetapi memberi nama lembar yang sedang dibuka (dibaca dari kode, tidak dijalankan).

**Rekomendasi:** untuk menyunting CSV, buat tabel sendiri yang menyimpan setiap sel sebagai teks asli dan mempertahankan pemisah, BOM, serta akhir baris. Tidak perlu pustaka Excel.

### 10.6 Rekomendasi: jangan pakai untuk menyunting

Menyunting isi sel pada buku sederhana bekerja baik. Tiga cacat membuatnya tidak aman untuk berkas pemilik, dan tidak satu pun diberi peringatan:

1. Tempel, ubah format, gabung sel, atau tambah lembar menulis ulang berkas. Makro terhapus, atau Excel menolak membuka hasilnya.
2. Nilai rumus lama tersimpan bila buku memuat `LET`, `FILTER`, rumus array, atau lebih dari 1.000 rumus.
3. Sisip dan hapus baris atau kolom tidak ada.

Sebagai **penampil baca-saja** pustaka ini berjalan (CSP, jaringan, berkas 50.000 baris), dengan syarat ukuran sesudah dikembangkan diperiksa dulu. Tambahan installer sekitar 14 MB tetap harus dibandingkan dengan silurus, yang sudah bisa menampilkan `.xlsx`.
