# Fase 34.15 — Uji live kategori G (langkah 31–33): impor bookmark dan cookie

Branch `fase-34-15-uji-g`, dari main `1c0189e2`. Release yang diuji: 1.13.1 (Electron dev dari worktree).

## Cara uji

- Works Electron dev dijalankan dari worktree dengan folder data terisolasi di folder temp. Folder `%APPDATA%\Works` tidak disentuh. Kunci Gemini disalin dari database pemilik secara read-only (`mode=ro`) dan tidak dicetak atau disimpan di repo.
- Tanpa env `WORKS_TEST_*` apa pun. Dialog "Open" yang muncul adalah dialog Windows asli. Dialog diisi lewat pesan Win32 (`WM_SETTEXT` ke kotak nama berkas, lalu klik tombol Open), skrip `apps/desktop/test/fase-34-15-dialog-input.ps1`. Screenshot dialog sengaja tidak disimpan karena menampilkan isi folder pribadi pemilik.
- Situs uji: server HTTP lokal. Importer cookie membuang host loopback, lokal, privat, dan host dengan port. Karena itu dipakai host palsu `works-g-site.example` dan `works-g-other.example`, dipetakan ke 127.0.0.1 lewat flag Chromium `--host-resolver-rules` pada proses uji. Halaman melapor "LOGGED-IN" jika cookie `sid` terkirim. Server mencatat setiap permintaan beserta ada/tidaknya cookie.
- Berkas uji: `bookmarks-uji.html` (3 folder: Kerja 2, Pribadi 1, Belanja 3) dan `cookies-uji.json` (3 cookie: `works-g-site.example` 1, `works-g-other.example` 2). Nilai cookie acak.
- Agen memakai model Gemini nyata lewat API aplikasi (`/api/chat/stream`), plugin Playwright, mode `tab`. Kartu izin dijawab setuju hanya untuk situs uji.
- Skrip: `apps/desktop/test/fase-34-15-uji-g-session.mjs` (menyiapkan sesi, slot Electron, meluncurkan app) dan `fase-34-15-uji-g-drive.mjs` (menjalankan langkah lewat CDP). Run bersih terakhir: 23 pemeriksaan, semua lulus.
- Screenshot: `docs/design/screenshots/fase-34-15-uji-live/g/`. Tab browser adalah WebContentsView asli dan tidak tertangkap screenshot CDP, jadi isi halaman situs diverifikasi lewat `browser.state` (url, judul) dan log permintaan server.

## Hasil

| Langkah | Hasil | Catatan |
|---|---|---|
| 31 — Import bookmark (HTML), pratinjau | ✅ | Dialog Windows asli muncul. Pratinjau: "bookmarks-uji.html · 1 KB · 6 bookmarks in 3 folders", daftar hanya nama folder dan jumlah (Folder Kerja 2, Folder Pribadi 1, Folder Belanja 3). Judul dan URL bookmark tidak tampil. Semua folder tercentang awal ("Import 6 bookmarks"). |
| 31 — Hanya folder terpilih masuk | ✅ | Belanja dilepas, tombol jadi "Import 3 bookmarks". Pesan hasil: "Imported 3 bookmarks, skipped 3." Daftar hanya berisi Folder Kerja (Kerja Satu, Kerja Dua) dan Folder Pribadi (Pribadi Satu). Tidak ada bookmark Belanja. |
| 31 — Bookmark terbuka di tab itu | ✅ | Klik bookmark membuka `http://works-g-site.example:<port>/bm/kerja-1` di tab yang sama. Server uji menerima GET `/bm/kerja-1`. |
| 32 — Import cookie (JSON), pratinjau | ✅ | "cookies-uji.json · 1 KB · 3 cookies in 2 sites". Daftar: domain + jumlah. Teks: "Cookies are login keys. No site is selected by default: pick only the sites you trust. Cookie values are never shown, logged, or sent to any model." Nilai cookie tidak ada di DOM. |
| 32 — Kotak awal kosong | ✅ | Kedua domain tidak tercentang, tombol "Select sites to import". Setelah pilih satu domain: "Import 1 cookie from 1 site". |
| 32 — Hasil impor | ✅ | "Imported 1 cookie from 1 site, skipped 2, failed 0. The cookie file is plain text and holds login keys. Delete it now, and empty the Recycle Bin." Tombol "Delete imported data" muncul. |
| 32 — Cookie dipakai di tab pemilik | ✅ | Tab pemilik ke host terpilih: halaman LOGGED-IN, server melihat cookie. Tab pemilik lain juga LOGGED-IN. Host yang tidak dipilih tetap ANON, server tidak menerima cookie. |
| 32 — Cookie TIDAK dipakai di tab agen | ✅ | Gemini membuka host terpilih lewat `browser_navigate` (kartu izin disetujui). Server menerima permintaan tanpa cookie, halaman melapor "STATUS: NOT LOGGED IN (tanpa cookie)". Partisi agen terpisah dari partisi browser pemilik. |
| 33 — Delete imported data | ✅ | Tombol hapus ada di bagian Bookmarks dan Cookies sebelum hapus. Setelah klik: "Imported bookmarks deleted." dan "Imported cookies deleted."; daftar bookmark kosong dan tombol hapus hilang. Permintaan baru dari tab pemilik ke host terpilih kembali ANON tanpa cookie, di kedua tab pemilik. |

Perlu pemilik: tidak ada langkah G 31–33 yang perlu pemilik. Impor dari browser harian (situs asli yang sudah login) tidak dicoba karena larangan memakai profil dan situs asli pemilik. Pemeriksaan 31–33 memakai berkas ekspor buatan sendiri.

## Temuan

- Tidak ada temuan ❌ pada produk. Tidak ada perubahan kode produk.
- Catatan: Electron dev tidak mengaktifkan fuse CookieEncryption, jadi cookie impor tersimpan polos di jar sesi (sesuai catatan G-4). Ini berlaku untuk build dev, bukan hasil uji build rilis.
- Catatan skrip uji: log permintaan server ditulis ke berkas tiap 500 ms, jadi pemeriksaan harus menunggu sebentar. Dua run sebelumnya gagal karena itu (bukan karena produk).
