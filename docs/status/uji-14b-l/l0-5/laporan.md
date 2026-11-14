# Laporan 14b-L L0.5: mockup splash

Seksi baru `splash` di [docs/design/mockup-14b.html](../../../design/mockup-14b.html) (tautan di daftar isi). Tanpa kode aplikasi. Render: Google Chrome headless (bukan Electron), lebar 760 px (= lebar seksi), terang + gelap, animasi dijeda untuk PNG. Satu grup tombol `.ctl`, satu per keadaan.

## Keadaan dan berkas (sufiks `-light.png` / `-dark.png`)
| # | Keadaan | Berkas |
|---|---|---|
| 1 | Loader logo W: **6 bingkai statis** dengan waktu (0, 200 … 1000 ms dari putaran 1200 ms), sudut putar, tinggi lompat, bayangan | `01-bingkai` |
| 2 | Loader berjalan (animasi `rotateY` 360° + lompat 14 px + bayangan, `--ease-standard`); PNG = satu momen | `02-berjalan` |
| 3 | **Reduced motion**: logo tegak, hanya denyut opasitas 100% → 45% → 100% (1200 ms) | `03-reduced-motion` |
| 4 | **Splash Electron** "Starting Works…" (tombol jendela asli, wilayah drag 48 px) | `04-splash` |
| 5 | Splash Electron galat "Works could not start" (logo redup, diam) | `05-splash-galat` |
| 6 | **Fade ke UI**: 0 / 125 / 250 ms (splash → campuran → UI), tanpa kilatan karena latar sama | `06-fade` |

Logo = ubin biru + huruf W persis dari `apps/desktop/assets/icon.svg` (path dan gradien tidak diubah).

## Beda dengan Works sekarang
1. Splash Works (`apps/desktop/src/theme.mjs` `splashHtml`): hanya teks (judul 1,4 rem + rincian), tanpa logo atau animasi. Mockup: tambah logo beranimasi di atas judul; warna latar/teks tetap `THEME_COLORS`.
2. Muat halaman penuh di UI: Works memakai Spinner/teks; mockup memakai loader logo hanya untuk muat halaman penuh (L2.10), Spinner tetap untuk bagian kecil.
3. Reduced motion: Works tidak punya loader; mockup mendefinisikan denyut saja.
4. Fade splash → UI: Works langsung mengganti dokumen (`loadURL`); mockup menggambarkan fade 250 ms.

## Pertanyaan untuk pemilik (pilihan ganda, rekomendasi pertama)
1. Bentuk logo loader: **(A) ubin biru lengkap + W (seperti ikon aplikasi) (rekomendasi)**; (B) huruf W saja (putih/hitam sesuai tema, tanpa ubin).
2. Gerak loader: **(A) putar 360° + lompat 14 px + bayangan, 1200 ms (rekomendasi, sesuai rencana)**; (B) hanya putar; (C) hanya denyut untuk semua pengguna.
3. Fade splash → UI: **(A) 250 ms `--ease-standard` (rekomendasi)**; (B) tanpa fade (ganti langsung seperti sekarang).
4. Teks splash: **(A) tetap "Starting Works…" + "Starting the local agent. This can take a few seconds." (rekomendasi)**; (B) tanpa rincian saat start normal, rincian hanya saat galat.

## Belum/Tidak dicek
- Animasi nyata di Electron (gerak, fade) tidak direkam; PNG statis. Fade dan 6 bingkai dihitung dari rumus, bukan rekaman.
- Perspektif 3D (`rotateY`) hanya dinilai visual; performa di Electron dan CSP splash (SVG inline, keyframe) diuji di L7.1.
- Lebar selain 760 px, ukuran jendela Electron nyata (gambar memakai rasio 8:5), kontras hanya visual.
- `scripts/mockup-spec.mjs` tidak dijalankan (L0.8). `rencana-14b-lanjutan.md` tidak diubah.
