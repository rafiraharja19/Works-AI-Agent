# 9.11 Pane Appearance: gerbang 1.2

Electron nyata (WORKS_DATA_DIR sementara + seed), 1280 dan 1712 px, terang dan gelap, berdampingan dengan PNG mockup (`index.html`, dibuat `apps/desktop/scripts/gerbang-mockup.mjs --section settings`). Keadaan: awal, kode, tema-terang, tema-gelap, font-salah, penuh.

Keputusan pemilik 2026-11-12: kartu "Line highlight" (alat bantu keputusan 9.8a) dihapus dari pane; keadaan `appearance-sorotan` tidak difoto di sisi Works. Sorotan baris tetap berfungsi di `CodeView`.

Beda tersisa: Notifications/badge "New" di nav (bukan 9.11); Pierre Light/Dark tidak ada (keputusan pemilik 2026-11-11); modal Works tetap 900x600 (mockup diskalakan); keadaan "penuh" difoto dengan modal dilepas dari batas tinggi.

Catatan: tombol × modal tampil dengan cincin fokus di screenshot. Penyebab dugaan: Radix memfokuskan tombol pertama saat modal dibuka (fokus otomatis, tanpa input mouse sebelumnya, sehingga `:focus-visible` menyala). Tidak diperbaiki di PR ini.
