# 14b 10.4 Banner "controlled" dan jejak aksi browser (15.7g)
- Status: selesai (sebelumnya: menunggu pemilik (PR dibuka, belum merge); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-11 (sesi p10-4-banner-jejak, Sonnet 5.5)
- Branch / worktree: fase-14b-p10-4-banner-jejak di .claude/worktrees/fase-14b-p10-4-banner-jejak-2287c4
- Langkah terakhir selesai: backend `browser_control` (`session_view`, `trail`, `stop_control`, `action_detail`), `GET /api/browser/activity`, `POST /api/browser/stop`; UI `ChatBrowserBanner` + `BrowserActivityCard`; uji backend, vitest, Electron 28/28
- Langkah berikutnya: tinjau dan merge PR (izin pemilik, CI hijau); 10.5 dokumen + uji serangan
- Menunggu: pemilik
- Rencana disetujui: docs/design/rencana-perbaikan-pasca-audit-14b.md §10.4; mockup 10.4a (PR 409)

## Catatan
- Tanpa migrasi: jejak dibaca dari `audit_log` (kolom `detail` JSON berisi `origin` dan `label`; keputusan `asked` sudah diizinkan skema). Baris audit aksi browser (`allowed` dan `executed`) sekarang membawa `origin` + `label`; kartu unduhan/submit menulis baris `asked` ("Download asked").
- Label aksi hanya dari tool + nama sasaran (`element`); tidak pernah `text`, `values`, `fields`, atau URL. Nama sasaran yang memuat kata sensitif (password, token, dst.) tidak ditampilkan; tombol satu karakter menjadi "Pressed a key".
- Stop: `browser_control.stop_control()` menutup browser (`stop()`), memutus server MCP (aksi berjalan gagal), menandai sesi berakhir dengan kode `browser_session_stopped` (aksi berikutnya ditolak dengan pesan untuk agen), menulis baris audit "Stopped by you". UI lalu memanggil `stopTurn` (jalur Stop composer). Mulai lagi = matikan lalu nyalakan browser.
- Banner aktif = sesi sudah punya aksi dan belum berakhir (batas atau Stop). Jumlah tab dari daftar tab terakhir; bila belum diketahui, hanya origin.
- Kartu rail tersembunyi bila browser mati dan belum ada jejak.

## Uji
- Backend: `test_browser_jejak.py` 7 tes (Stop menutup sesi dan menolak aksi berikutnya tanpa menyentuh browser, jejak tanpa isi form/URL query, nama sasaran sensitif, filter percakapan, kartu unduhan = asked); `test_browser_limits.py` tetap hijau. Suite offline penuh putaran 1: 4939 tes, 4 gagal (semua inventaris rute: `test_route_inventory` x2, `test_docs_sync`, dan `test_db_data_dir_guard` yang menjalankan inventaris); sudah diperbaiki (2 rute baru di inventaris + `api-endpoints.md`), lalu 5 modul terkait diulang: 26 tes OK. Putaran penuh ulang belum dijalankan (±15 menit); CI yang menentukan.
- UI: typecheck bersih, lint 0 error, vitest 1161 lulus + 1 gagal yang diizinkan (`legacy-scripts > test-prism-language-map.mjs`); `browser-activity.test.tsx` 4 tes.
- Electron (`apps/desktop/test/p10-4-banner-interaksi.mjs`): 28/28 (terang + gelap, 1280 + 1712). Screenshot dan berdampingan dengan mockup di `docs/status/uji-14b/p10-4/` (`*-berdampingan.png`: mockup kiri, Works kanan).

## Beda tersisa terhadap mockup
- Mockup membuka rail penuh dengan kartu Environment/Context terlipat; di Works kartu itu terbuka seperti biasa dan kolom Action lebih sering terpotong ("Opened p…") karena padding kartu rail.
- Keadaan sesi aktif pada uji Electron ditiru di klien (tidak ada browser nyata); jejak dan POST Stop memakai backend sungguhan.
