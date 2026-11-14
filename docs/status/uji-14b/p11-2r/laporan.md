# 11.2r — Tombol jendela ikut redup (P15)

Branch `fase-14b-p11-2r-tombol-jendela-redup`. Foto: PNG `PrintWindow` jendela Electron asli (strip `titleBarOverlay` ikut terfoto), terang + gelap, di folder ini.

## Perubahan
- `theme.mjs`: `DIM_ALPHA` (0,4 terang / 0,6 gelap) dan `titleBarOverlay(resolved, dim)`: warna solid = latar/simbol dicampur hitam beralfa. `titleBarOverlay.color` tidak dipakai berasalfa (dipilih solid sesuai asumsi audit). Terang: `#999999` / simbol `#000000`; gelap: `#0b0b0c` / simbol `#666666`.
- `main.mjs`: IPC `desktop:set-title-bar-dim` (`assertTrusted`, argumen harus boolean) + `applyTitleBarOverlay()` yang dipakai juga oleh `desktop:set-theme`, sehingga ganti tema saat redup tetap benar. Status redup direset saat halaman dimuat ulang (bukan navigasi hash).
- `preload.cjs`, `lib/api.ts`: `setTitleBarDim`.
- `lib/title-bar-dim.ts`: `useDimLayer(active)` + penghitung lapisan; IPC hanya saat 0↔1; diabaikan di luar Electron. Dipasang di `DialogOverlay`, `AlertDialogOverlay`, diagram layar penuh, pratinjau berkas diperbesar, `ChatImageLightbox`.
- Tes: `units.test.mjs` (nilai campuran + α dikunci terhadap `styles.css`), `title-bar-dim.test.ts` (penghitung), `test/p11-2r-tombol-redup-interaksi.mjs` + `printwindow.ps1`.

## Bukti (10/10 pemeriksaan Electron)
1-polos, 2-settings, 3-settings-tema-diganti (Appearance diganti lewat UI saat Settings terbuka), 4-setelah-ditutup, 5-konfirmasi (Turn on Auto), 6-konfirmasi-ditutup, masing-masing terang dan gelap. Strip sama redup dengan halaman saat ada lapisan, normal setelah ditutup, tidak ada kedip terang.

## Temuan di jalan
- Reset status redup pada `did-start-navigation` semula ikut terpicu navigasi hash (in-place) sehingga strip kembali terang setelah ganti tema; diperbaiki dengan `!inPlace`.
- `PrintWindow` pada jendela Chromium kadang mengembalikan isi web kosong; skrip mengulang sampai bitmap beragam, dan perlu `SetProcessDPIAware`.

## Belum diverifikasi
- Foto Electron untuk pratinjau layar penuh (diagram/berkas) dan lightbox tidak diambil (butuh data chat dengan artefak/gambar); jalurnya memakai hook yang sama (diuji unit), bukan foto.
- Lapisan `bg-(--overlay)` di `routes/chat.tsx:926` (overlay sidebar sempit, di bawah toolbar) tidak ikut dihitung: tidak menutupi strip.

## Hasil tes
desktop units 70/70; vitest UI 1355/1355; typecheck dan lint 0 galat.
