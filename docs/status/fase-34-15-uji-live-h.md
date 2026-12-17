# Fase 34.15 — Uji live kategori H (impor langsung dari profil, langkah 34-40)

Tanggal: 2026-12-17 · basis `main` 1c0189e2 · Works Electron dev dari worktree, folder data terisolasi (`%TEMP%\works-uji-h-*`), tanpa env `WORKS_TEST_*`, tanpa kunci Gemini (kategori ini tidak memakai agen).
Skrip: `apps/desktop/test/fase-34-15-uji-live-h.mjs` (+ `fase-34-15-uji-live-h-window.ps1`). Screenshot: `docs/design/screenshots/fase-34-15-uji-live/h/`.

## Batas uji (wajib dibaca)

Profil yang terdeteksi adalah profil NYATA pemilik (Firefox `default-release`, Chrome, Edge): tanpa env uji, HOME tiruan tidak bisa dipakai. Karena itu uji hanya sampai dialog konfirmasi Windows, dan TIDAK pernah melewatinya. Saya tidak memasukkan kata sandi/PIN. Browser pemilik tidak dibuka/ditutup (daftar proses firefox/chrome/msedge sebelum = sesudah).

- Dialog yang muncul adalah dialog kredensial Windows ("Windows Security", "Confirm it's you", nama pengguna terkunci + kolom Password, host `CredentialUIBroker`), bukan Windows Hello. Jadi di mesin ini Hello tidak tersedia dan jalur cadangan (CredUI + `LogonUser`) yang aktif.
- Input sintetis (`keybd_event` Escape dengan/tanpa scan code, Alt+F4) ke dialog itu TIDAK menutupnya; klik juga tidak (ada jendela Orca menutupi tombol Cancel; UIA hanya melihat host XAML tanpa anak). Jadi "batalkan dialog" dilakukan sebagai "dialog dibiarkan tanpa jawaban" sampai app menutupnya sendiri. Ini jalur gagal-tertutup (timeout) bukan tombol Cancel; tombol Cancel nyata = perlu pemilik.

## Tabel langkah

| # | Langkah | Hasil | Catatan |
|---|---|---|---|
| 34 | Import bookmarks → From a browser → pilih profil Firefox (Firefox tertutup) sampai dialog | ✅ sampai dialog / perlu pemilik untuk lolos | Daftar profil tampil (bookmark: edge, firefox; riwayat: chrome×3, edge×2, firefox). Setelah Choose, dialog Windows muncul (`bookmark-2-dialog-windows.png`, 570×448, proses `CredentialUIBroker`). Selama dialog terbuka: tidak ada pratinjau, tidak ada data, `browser-import-tmp` belum dibuat. Lolos dialog = butuh kata sandi Windows pemilik → **perlu pemilik** (pratinjau folder + impor sukses tidak diuji). |
| 34 (kejadian run 1) | — | catatan | Pada run pertama pratinjau Firefox `default-release` (5 bookmark, 3 folder, tanpa URL, "The temporary copy was already deleted") muncul ±17 dtk setelah dialog tampil, padahal skrip hanya mengirim Escape (tidak efektif). Berarti seseorang di mesin (pemilik) mengisi dialog; bukan saya. Screenshot run itu tidak tersimpan (terhapus saat saya mengulang). Kesesuaian pratinjau dengan ADR (nama folder+jumlah, tanpa URL) terlihat di tangkapan itu. |
| 35 | Batalkan dialog → tidak ada pratinjau/data | ✅ (jalur timeout) / perlu pemilik (tombol Cancel) | Dialog dibiarkan tanpa jawaban; hilang sendiri ±100 dtk (bookmark), ±111 dtk (riwayat), ±110 dtk (cookie). Pesan persis: `Windows did not confirm it's you. Nothing was read from your browser.` + tombol Back/Try again (`*-3-setelah-batal.png`). Tidak ada pratinjau, `bookmarks.json` tidak terbentuk, `browser-import-tmp` tidak berisi berkas. Sebelum itu Escape terkirim tetapi dialog tetap tampil (lihat Batas uji). |
| 36 | Ulangi 34 dengan Firefox terbuka | perlu pemilik | Butuh lolos dialog (kata sandi) dan Firefox pemilik dibuka; tidak boleh membuka/menutup Firefox pemilik. Saat uji Firefox tidak berjalan. |
| 37 | Import history dari profil | ✅ sampai dialog / perlu pemilik | Alur riwayat sama: dialog muncul (`riwayat-2-dialog-windows.png`), timeout → pesan yang sama, tidak ada pratinjau/data. Isi riwayat (tanpa query/fragment, maks 2.000, muncul di History tab) = perlu pemilik. |
| 38 | Import cookies dari profil Firefox | ✅ sampai dialog / perlu pemilik | Hanya Firefox ditawarkan (daftar profil cookie: `firefox`; catatan Chrome/Edge tidak ditawarkan ada di UI). Dialog muncul, timeout → gagal tertutup, tidak ada pratinjau. Pilih domain + login di tab = perlu pemilik. |
| 39 | `<data>\browser-import-tmp` kosong | ✅ | Setelah tiap alur (bookmark, riwayat, cookie) dan di akhir: folder belum pernah dibuat (tidak ada salinan). Kondisi "kosong setelah impor sukses" tidak teruji (butuh lolos dialog). |
| 40 | Ulangi 34 dan 37 untuk Chrome/Edge | ✅ sampai dialog (Firefox dipakai) / perlu pemilik | Uji memilih Firefox; Chrome/Edge terdeteksi di daftar (riwayat) tetapi gerbang dialog identik. Impor bookmark/riwayat Chrome/Edge = perlu pemilik. Browser sumber tidak dimatikan: proses firefox/chrome/msedge sebelum dan sesudah sama. |

## Temuan

- Tidak ada ❌ keamanan: sebelum konfirmasi tidak ada berkas profil dibuka/disalin; setelah dialog tak terjawab, gagal tertutup dengan pesan jelas.
- Catatan (bukan galat kode): dialog CredUI tidak bisa dibatalkan dengan input sintetis, dan app menunggu sampai dialog hilang sendiri (±100 dtk) sebelum bisa mencoba lagi; selama itu impor lain mendapat `Another browser import is already running. Wait for it to finish, then try again.` (teramati pada run kedua saat dialog lama masih terbuka).
- Pembersihan: `ps` helper hanya mengirim input bila jendela foreground = `CredentialUIBroker` atau powershell anak dari Electron uji.
