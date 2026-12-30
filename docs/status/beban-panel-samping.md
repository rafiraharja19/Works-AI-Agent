# Panel samping memakai prosesor saat diam

- Status: menunggu pemilik (PR #1264 ke `main`, jangan merge sendiri)
- Diperbarui: 2026-12-30 (Orca task_cc2e88de947f, Claude Sonnet 5.6)
- Branch / worktree: `beban-panel-samping` di `D:/Works-AI-Agent/avatar-tanpa-bingkai`
- Langkah terakhir selesai: ukur ulang pada `main` yang sudah memuat 38.2s, perbaikan ikon status, gerbang lokal
- Langkah berikutnya: persetujuan pemilik
- Bahan: `apps/desktop/test/beban-panel-samping.mjs`, `docs/design/screenshots/beban-panel-samping/`

## Catatan

### Penyebab (terbukti lewat trace)
- `status-tilt` (juga hop dan shake) menggerakkan `<svg>`. Blink menolak mengomposisinya (`compositeFailed=1024`), jadi main thread menghitung style, prepaint, dan layerize sekitar 145 kali per detik. Tanpa `status-tilt`, turun ke 2 sampai 3 kali per detik. Layout tidak pernah terjadi.
- `scroll-fade`: `mask-image` pada daftar bergulir menambah beban proses GPU. `--scroll-fade` juga tidak bisa dikomposisi (`compositeFailed=8192`), tetapi tidak berdetak selama daftar tidak digulir. Pemilik memutuskan efek ini dihapus di 38.2s, jadi branch ini tidak mengubahnya.

### Perbaikan
Ikon `<svg>` dibungkus `<span class="status-icon__glyph">` dan animasi dipasang di pembungkus. Keyframes, warna, ukuran, dan tempo tidak berubah. Reduce motion tetap berlaku (`l7-2-motion` memeriksa pembungkusnya).

### Hasil pada `main` yang sudah memuat 38.2s (CPU, persen satu inti, rata-rata 3 putaran)
Ini hasil utama: kedua build nyata, tanpa CSS suntikan, ukuran baris baru.

| 25 Bot | `main` (sebelum) | Branch ini (sesudah) | Turun |
|---|---|---|---|
| 3 ikon status | 55,5 | 28,1 | 49% |
| 25 ikon status | 95,1 | 35,7 | 62% |
| 3 ikon + 1 Working | 105,7 | 57,3 | 46% |

Target "beban diam turun minimal setengah": **tercapai pada 25 ikon; kurang sedikit pada 3 ikon (49%)**. Keadaan Working turun 46%.

### Pembagian antara penghapusan scroll-fade dan perbaikan ikon
Run pertama, sebelum 38.2s di-merge; scroll-fade dimatikan lewat CSS suntikan untuk meniru penghapusannya.

| 25 Bot | Sebelum | Hanya hapus scroll-fade | Hanya perbaikan ikon | Keduanya |
|---|---|---|---|---|
| 3 ikon status | 89,7 | 80,0 (-11%) | 48,2 (-46%) | 39,5 (-56%) |
| 25 ikon status | 120,8 | 112,5 (-7%) | 72,1 (-40%) | 50,5 (-58%) |
| 3 ikon + 1 Working | 148,2 | 137,3 (-7%) | 107,6 (-27%) | 89,4 (-40%) |

Bila penghapusan dihitung lebih dulu: ia menyumbang 9,7 / 8,3 / 10,9 poin, perbaikan ikon 40,5 / 62,0 / 47,9 poin.

Angka antar-run tidak bisa dibandingkan teliti: keadaan yang serupa terbaca 80,0 di run pertama dan 55,5 di run kedua (beban komputer lain dan ukuran baris berbeda). Bandingkan hanya di dalam satu run.

Sisa beban: animasi yang sudah dikomposisi masih menggambar tiap frame pada layar 144 Hz. Menurunkannya lagi berarti mengubah tempo atau kehalusan, jadi tidak dilakukan.

### Kondisi ukur
- GPU perangkat keras (`gpu_compositing` enabled; Intel UHD 32.0.101.7088, NVIDIA RTX 4060 Laptop). Viewport 1280x1600, 20 prosesor logis.
- Tiap sampel: diam 4 detik, lalu ukur 10 detik seluruh pohon proses Electron milik skrip. Putaran diselang-seling dalam satu run.
- Komputer dipakai worker lain. Run pertama: memori bebas 545 sampai 910 MB, CPU 48 sampai 76% di awal/akhir. Run kedua: bebas 1702 lalu 1278 MB, CPU 74 lalu 51%, 8 lalu 12 proses Electron, 21 lalu 18 proses node. Beban per sampel ada di kolom terakhir (`-` = tidak terbaca).
- Build "sebelum": run pertama `origin/main` `d81c7ddd6`, run kedua `origin/main` `fd009d541` (38.2s).

### Tampilan
`status-light.gif` dan `status-dark.gif` (sebelum di kiri, sesudah di kanan, 24 fase dari satu periode 2,4 detik). GIF dibuat ulang pada `main` yang memuat 38.2s; bingkai dengan beda terbesar diperiksa lewat perbesaran. Piksel yang beda di atas ambang 8: jam di baris Team, tepi antialias sampai 9 piksel per ikon "?", dan frame avatar animasi Bot Working. Persetujuan dan gagal disimulasikan dengan mengganti kelas gerak di DOM. Tidak ada GIF tepi memudar: branch ini tidak mengubah scroll-fade, dan 38.2s sudah menghapusnya.

### Gerbang lokal
- Vitest terfokus: 53/53 (`status-icon`, `app-sidebar-scroll`, `motion`, `app-sidebar`). Tes baru gagal dulu sebelum perbaikan. Typecheck lulus; lint 0 error, 100 warning; build lulus. Lint terakhir dijalankan sebelum merge #1258; CI memeriksanya lagi.
- Electron di bawah diulang pada build yang memuat #1258 dan #1263.
- `test_repo_hygiene`: 10/10.
- Electron `35-6h-avatar`: 38/38.
- Electron `36-0h-ikon-status`: run pertama 5 gagal (data belum termuat), dua ulangan lulus.
- Electron `l7-2-motion`: 8/8 setelah probe membaca pembungkus (sebelumnya 6/8 karena membaca `<svg>`).
- Electron `p2-5-scroll-sidebar`: 26/30; 4 kegagalan yang sama (lebar sidebar 245, bukan 280) juga terjadi pada build `origin/main`. Diulang pada build akhir dengan hasil sama.

## Angka mentah

### Run kedua: `main` dengan 38.2s

| Keadaan | P1 | P2 | P3 | Rata-rata | GPU / renderer (rata) | Beban komputer % |
|---|---|---|---|---|---|---|
| sebelum ikon-3 | 60.1 | 49 | 57.4 | 55.5 | 16 / 38 | 90/88 71/79 70/54 |
| sebelum ikon-25 | 102.9 | 89 | 93.3 | 95.1 | 20 / 74 | 96/88 71/83 71/11 |
| sebelum ikon-3+working | 117.1 | 113.3 | 86.6 | 105.7 | 36 / 68 | 83/79 97/80 25/63 |
| sesudah ikon-3 | 32.1 | 29.8 | 22.3 | 28.1 | 17 / 9 | 99/82 80/81 71/69 |
| sesudah ikon-25 | 39.6 | 32.2 | 35.3 | 35.7 | 17 / 17 | 94/77 88/79 70/32 |
| sesudah ikon-3+working | 66.4 | 46.1 | 59.5 | 57.3 | 29 / 27 | 54/94 62/77 65/68 |

Trace, putaran 1 (kejadian per detik / ms per detik):

| Keadaan | UpdateLayoutTree | Layout | PrePaint | Paint | Layerize | Commit | RasterTask |
|---|---|---|---|---|---|---|---|
| sebelum ikon-3 | 145 / 58.5 | 0 | 145 / 67.5 | 92 / 121.9 | 145 / 29.8 | 83 / 0 | 0 |
| sebelum ikon-25 | 132 / 163.4 | 0 | 132 / 97.8 | 125 / 116.9 | 131 / 145.3 | 117 / 0 | 0 |
| sebelum ikon-3+working | 137 / 101.9 | 0 | 136 / 125.1 | 272 / 344.2 | 136 / 67.6 | 100 / 0 | 0 |
| sesudah ikon-3 | 5 / 1.3 | 0 | 3 / 0.8 | 4 / 2.6 | 3 / 1 | 0 | 0 |
| sesudah ikon-25 | 6 / 7 | 0 | 4 / 1.7 | 3 / 6.1 | 4 / 4.8 | 0 | 0 |
| sesudah ikon-3+working | 52 / 29.9 | 0 | 45 / 32.1 | 89 / 92.4 | 45 / 11.2 | 0 | 0 |

### Diagnosa (build sebelum, 3 ikon kecuali disebut lain)
`ikon-N` = jumlah Bot yang diberi status; `ikon-1` tidak menjalankan animasi apa pun.

| Keadaan | P1 | P2 | P3 | Rata-rata | GPU / renderer (rata) | Beban komputer % |
|---|---|---|---|---|---|---|
| semua-hidup | 89.5 | 96.7 | 84.4 | 90.2 | 38 / 49 | 40/100 32/62 80/90 |
| tanpa-tilt | 46.7 | 50.3 | 51 | 49.3 | 33 / 14 | -/34 36/32 73/48 |
| tanpa-beat | 80 | 59.1 | 78.6 | 72.6 | 30 / 40 | 39/100 26/38 9/76 |
| tanpa-scroll-fade | 87.2 | 87.7 | 114.7 | 96.5 | 44 / 51 | 100/31 100/96 19/21 |
| tanpa-mask | 83.1 | 82 | 109.8 | 91.6 | 29 / 61 | 34/38 87/88 72/0 |
| semua-mati | 2.9 | 4 | 5.5 | 4.1 | 0 / 2 | -/- 93/96 0/43 |
| ikon-working | 158.5 | 159.7 | 150.8 | 156.3 | 78 / 76 | 48/44 52/87 40/33 |
| ikon-0 | 8.1 | 5.4 | 3.7 | 5.7 | 1 / 3 | 49/46 37/48 24/22 |
| ikon-1 | 4.9 | 5.4 | 4.9 | 5.1 | 0 / 3 | 28/34 43/40 23/48 |
| ikon-5 | 103.4 | 93.3 | 83.8 | 93.5 | 35 / 56 | 42/40 55/56 38/87 |
| ikon-25 | 138.4 | 117.1 | 124 | 126.5 | 38 / 86 | -/19 87/68 2/71 |

Trace, putaran 1 (kejadian per detik / ms per detik):

| Keadaan | UpdateLayoutTree | Layout | PrePaint | Paint | Layerize | Commit | RasterTask |
|---|---|---|---|---|---|---|---|
| semua-hidup | 143 / 65 | 0 | 141 / 89.8 | 104 / 34 | 141 / 63.9 | 88 / 0 | 0 |
| tanpa-tilt | 3 / 0.6 | 0 | 2 / 0.4 | 1 / 0.4 | 2 / 0.2 | 0 | 0 |
| tanpa-beat | 135 / 44.6 | 0 | 134 / 49.8 | 142 / 35.4 | 134 / 60.5 | 141 / 0 | 0 |
| tanpa-scroll-fade | 146 / 53.7 | 0 | 146 / 68.3 | 101 / 30.1 | 145 / 68.3 | 83 / 0 | 0 |
| tanpa-mask | 147 / 56.8 | 0 | 147 / 67.8 | 119 / 174.7 | 147 / 66.6 | 111 / 0 | 0 |
| semua-mati | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| ikon-working | 146 / 93.6 | 0 | 146 / 111.7 | 292 / 76.1 | 146 / 115.3 | 109 / 0 | 0 |

### Run pertama: sebelum dan sesudah
`tanpa-fade` = `.scroll-fade` dimatikan lewat CSS suntikan, meniru penghapusan 38.2s.

| Keadaan | P1 | P2 | P3 | Rata-rata | GPU / renderer (rata) | Beban komputer % |
|---|---|---|---|---|---|---|
| sebelum ikon-3 | 90.8 | 87 | 91.3 | 89.7 | 33 / 51 | 45/45 90/87 96/84 |
| sebelum tanpa-fade ikon-3 | 80.5 | 77.6 | 81.9 | 80.0 | 23 / 54 | 100/49 90/82 97/100 |
| sebelum ikon-25 | 126.5 | 114.2 | 121.8 | 120.8 | 35 / 84 | 43/35 59/72 86/91 |
| sebelum tanpa-fade ikon-25 | 112.8 | 113.2 | 111.4 | 112.5 | 25 / 85 | 100/34 82/88 85/83 |
| sebelum ikon-3+working | 141.7 | 147.6 | 155.3 | 148.2 | 69 / 76 | 91/38 90/85 79/79 |
| sebelum tanpa-fade ikon-3+working | 133.2 | 136.4 | 142.2 | 137.3 | 46 / 90 | 99/35 85/73 73/76 |
| sesudah ikon-3 | 52.3 | 46.2 | 46 | 48.2 | 34 / 10 | 49/48 87/36 90/77 |
| sesudah tanpa-fade ikon-3 | 35.9 | 39.7 | 42.9 | 39.5 | 22 / 14 | 65/59 23/34 71/88 |
| sesudah ikon-25 | 75.2 | 74.4 | 66.7 | 72.1 | 42 / 26 | 63/0 34/24 44/42 |
| sesudah tanpa-fade ikon-25 | 52.5 | 49.5 | 49.4 | 50.5 | 25 / 23 | 24/37 30/100 100/77 |
| sesudah ikon-3+working | 113.6 | 116.4 | 92.7 | 107.6 | 67 / 38 | 31/100 88/80 72/90 |
| sesudah tanpa-fade ikon-3+working | 92.8 | 81 | 94.3 | 89.4 | 48 / 40 | 34/48 93/93 87/74 |

Trace, putaran 1:

| Keadaan | UpdateLayoutTree | Layout | PrePaint | Paint | Layerize | Commit | RasterTask |
|---|---|---|---|---|---|---|---|
| sebelum ikon-3 | 145 / 55.6 | 0 | 145 / 80.3 | 93 / 27.4 | 145 / 70.1 | 84 / 0 | 0 |
| sebelum tanpa-fade ikon-3 | 148 / 63.5 | 0 | 148 / 83.6 | 122 / 208 | 148 / 67.8 | 106 / 0 | 0 |
| sebelum ikon-25 | 125 / 174.8 | 0 | 125 / 113.4 | 99 / 28.2 | 125 / 167.1 | 89 / 0 | 0 |
| sebelum tanpa-fade ikon-25 | 115 / 165 | 0 | 112 / 101.4 | 76 / 125.7 | 112 / 197.4 | 65 / 0 | 0 |
| sebelum ikon-3+working | 143 / 95.1 | 0 | 143 / 74.4 | 287 / 83.6 | 143 / 97.9 | 83 / 0 | 0 |
| sebelum tanpa-fade ikon-3+working | 146 / 96.8 | 0 | 146 / 109.3 | 292 / 407.9 | 146 / 101.6 | 78 / 0 | 0 |
| sesudah ikon-3 | 5 / 2 | 0 | 3 / 1.2 | 3 / 1.5 | 3 / 3.3 | 0 | 0 |
| sesudah tanpa-fade ikon-3 | 6 / 2.2 | 0 | 4 / 1 | 3 / 3 | 4 / 1.7 | 0 | 0 |
| sesudah ikon-25 | 6 / 11 | 0 | 4 / 2.5 | 4 / 1.4 | 4 / 8.6 | 0 | 0 |
| sesudah tanpa-fade ikon-25 | 3 / 3.9 | 0 | 2 / 0.7 | 1 / 1.9 | 2 / 0.3 | 0 | 0 |
| sesudah ikon-3+working | 49 / 40.8 | 0 | 44 / 40.8 | 87 / 26.5 | 44 / 13.8 | 0 | 0 |
| sesudah tanpa-fade ikon-3+working | 53 / 35.9 | 0 | 47 / 32.4 | 95 / 138 | 47 / 19.4 | 0 | 0 |
