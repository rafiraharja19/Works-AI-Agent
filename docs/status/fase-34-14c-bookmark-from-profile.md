# Fase 34.14c 🔒 — Bookmark langsung dari profil Chrome/Edge/Firefox (U-2) — status

Branch: `fase-34-14c-bookmark-from-profile` (base `main` @ `51d78632`). Status: **diimplementasi; PR dibuka, menunggu tinjauan keamanan dan persetujuan screenshot pemilik (jangan merge).** Mockup 6 keadaan disetujui pemilik apa adanya; logo Firefox resmi diminta pemilik dan sudah ditambahkan.

## A. Yang dibangun

- `apps/desktop/src/browser-import/bookmarks.mjs`: `parseChromiumBookmarks` (JSON `Bookmarks`: `bookmark_bar`, `other`, `synced`), `parseFirefoxPlaces` (`places.sqlite` lewat `node:sqlite` bawaan Electron, `readOnly: true`, hanya pada salinan snapshot), `createProfileBookmarkSource` (`list()` + `read()` di atas `snapshot.withSnapshot`).
- `apps/desktop/src/bookmark-import.mjs`: `createBookmarkImport` menerima `profileSource`; tambahan `profiles()` dan `pickProfile({id})`. Pratinjau, token, commit, penyimpanan, batas dan audit 34.10 dipakai ulang tanpa perubahan. Penghitung `generation` membuat Batal saat menunggu konfirmasi OS tidak menghasilkan pratinjau.
- Keamanan URL/judul tidak diduplikasi: `bookmarkUrl`, `cleanText`, `MAX_BOOKMARK_*` dari 34.10.
- IPC `bookmarks:profiles` dan `bookmarks:pickProfile` (main, `preload.cjs`, `api.ts`, `units.test.mjs`). Renderer hanya menerima id buram, jenis browser, dan nama profil.
- UI: `bookmark-source-card.tsx` (pilih sumber, daftar profil dengan logo, menunggu Windows, galat) dan `bookmarks-section.tsx` (pratinjau memakai logo + `Browser · Profil`). Tanpa bridge `profiles`/`pickProfile` alurnya tetap langsung ke dialog berkas.
- Logo Firefox resmi Mozilla (`firefox.svg`, baris PROVENANCE, hash, `cakupan-logo-penyedia.md`). Catatan merek: repo sumber MPL-2.0 tetapi logo Firefox bermerek dagang Mozilla; dipakai referensial untuk penggunaan pribadi (opsi B pemilik). **Tinjau ulang sebelum rilis publik.**
- Mode uji (hanya bila `!app.isPackaged`): `WORKS_TEST_PROFILE_HOME` (folder pengguna tiruan) dan `WORKS_TEST_OS_CONFIRM` (`verified|denied|unavailable`). Tidak aktif di aplikasi terpasang.

## B. Tabel ancaman

| Ancaman | Kontrol | Bukti |
|---|---|---|
| Profil dibaca tanpa persetujuan | Konfirmasi OS di main sebelum berkas dibuka (34.14b); denied/unavailable = tidak ada salinan, tidak ada parser dipanggil | tes "tanpa konfirmasi OS", Electron mode `denied` |
| Path absolut sampai ke renderer | `publicProfiles` tanpa `dir`; pratinjau hanya jumlah dan nama folder | tes `pickProfile` (tanpa path/URL), Electron: DOM tanpa path |
| Profil sumber berubah | Hanya baca; parser membuka salinan; hash sebelum/sesudah | tes hash, Electron hash |
| Salinan tertinggal | `withSnapshot` menghapus di `finally`; DB Firefox ditutup sebelum hapus | tes galat parser, Electron cek berkas sisa |
| Browser sedang berjalan/terkunci | `SnapshotError locked` dipetakan ke pesan jelas; Works tidak menutup browser | unit snapshot 34.14b + pemetaan UI |
| URL/judul berbahaya | Parser URL 34.10 dipakai ulang: hanya http(s), judul teks polos, `place:`/`javascript:` dibuang | tes parser Chromium/Firefox |
| Berkas raksasa/terlalu banyak entri | 5 MB (snapshot) dan 5.000 entri (O-2); SQL `LIMIT` | tes batas Chromium/Firefox |
| Tag Firefox masuk sebagai bookmark | Akar `tags________` dikecualikan | tes Firefox |
| Stub uji aktif di aplikasi terpasang | Hanya dihormati bila `!app.isPackaged` | review `main.mjs` |
| Audit membocorkan isi | Audit hanya jumlah (audit snapshot 34.14b + audit impor 34.10) | tes 34.10 |

## C. Tes

- Desktop: `npm test -w` desktop 295/295 lulus (termasuk `browser-import-bookmarks.test.mjs` dan IPC di `units.test.mjs`).
- UI Vitest: `bookmarks-section` + `bookmarks-from-browser` (13) lulus; folder `browser`, guard provenance logo, dan design-tokens lulus. `tsc --noEmit` bersih; ESLint 0 galat.
- Electron nyata (`apps/desktop/test/fase-34-14c-bookmark-from-profile-interaksi.mjs`): mode `verified` 47/47, mode `denied` 23/23. Profil tiruan Chrome, Edge, Firefox (`places.sqlite` dibuat `node:sqlite`); `node:sqlite` terbukti jalan di Electron. Terang + gelap, 1280x800, 720x800, 720x600 tanpa scroll horizontal.
- Screenshot: `docs/design/screenshots/fase-34-14c-bookmark-from-profile/` (`verified-*`, `denied-*`, terang + gelap; `mockup-*` dari langkah 1).

## D. Belum diverifikasi

- Konfirmasi Windows nyata (Hello/kredensial) dengan profil nyata: sengaja tidak dilakukan (profil pemilik tidak boleh dibaca).
- Keadaan `locked` pada browser berjalan nyata: hanya unit test; tidak ada skenario Electron.
- WAL Firefox dengan data belum di-checkpoint pada browser berjalan: disalin bersama `-wal`/`-shm`, tidak diuji dengan Firefox asli.
- Lisensi/merek logo Firefox untuk rilis publik.
