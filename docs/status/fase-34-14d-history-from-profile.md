# Fase 34.14d 🔒 — Riwayat langsung dari profil Chrome/Edge/Firefox (U-3) — status

Branch: `fase-34-14d-history-from-profile` (base `main` @ `65e68c36`). Status: **diimplementasi; PR dibuka, menunggu tinjauan keamanan dan persetujuan screenshot pemilik (jangan merge).** Mockup 5 keadaan (`hsidle`, `hsprofiles`, `hswait`, `hspreview`, `hsresult`) disetujui pemilik. Keputusan pemilik: opsi A, `MAX_HISTORY` naik 500→2.000 dan entri impor disisipkan urut waktu kunjungan.

## A. Yang dibangun

- `apps/desktop/src/browser-import/history.mjs`: `parseChromiumHistory` (`urls`), `parseFirefoxHistory` (`moz_places`), keduanya `node:sqlite` `readOnly` pada salinan snapshot; `createProfileHistorySource` (`list`/`read` di atas `snapshot.withSnapshot`); `createHistoryImport` (`profiles`, `pickProfile`, `commit`, `cancel`, `status`, `remove`). Pratinjau hanya jumlah, tanpa daftar URL.
- Waktu Chromium (sekitar 1,3e16 µs) melampaui 2^53 sehingga `node:sqlite` melempar galat; dibaca sebagai `CAST(last_visit_time / 1000 AS INTEGER)` lalu dikurangi epoch 1601.
- `apps/desktop/src/browser-history.mjs`: `MAX_HISTORY = 2000`; `importMany` (normalisasi ulang lewat `historyUrl`, gabung urut waktu, ganti himpunan impor lama), `removeImported`, `hasImported`; entri impor bertanda `imported: true`. `add()` tidak menggabung ke entri impor dan `setTitle` melewatinya.
- IPC `historyImport:{profiles,pickProfile,commit,cancel,status,remove}` (`main.mjs`, `preload.cjs`, `api.ts`).
- Audit: `POST /api/audit/history-import` (`extra="forbid"`, hanya aksi + hitungan); inventaris rute, SHA kontrak, dan `api-endpoints.md` diperbarui.
- UI: `history-import-section.tsx` di halaman tab baru (idle, daftar profil dengan logo, menunggu Windows, galat, pratinjau, hasil). Halaman tab baru menggulir sehingga kartu pratinjau dan tombolnya tetap terjangkau di 720 px.
- Mode uji (hanya `!app.isPackaged`): `WORKS_TEST_PROFILE_HOME`, `WORKS_TEST_OS_CONFIRM`.

## B. Tabel ancaman

| Ancaman | Kontrol | Bukti |
|---|---|---|
| Riwayat dibaca tanpa persetujuan | Konfirmasi OS di main sebelum berkas dibuka (34.14b); tanpa konfirmasi tidak ada salinan dan parser tidak dipanggil | tes "tanpa konfirmasi", Electron `denied` |
| Token di query/fragment URL tersimpan | `historyUrl` membuang kredensial, query, fragment; hanya http(s); normalisasi ulang di `importMany` | tes parser (URL dengan token), Electron |
| Profil sumber berubah | Hanya salinan yang dibuka `readOnly`; hash sumber dibandingkan | tes hash, Electron: hash sama |
| Salinan sementara tertinggal | Dihapus di `finally`, juga saat galat; `sweep` saat start | tes DB rusak, Electron: tidak ada salinan |
| URL/judul bocor ke renderer, log, audit, `works.db` | Pratinjau hanya jumlah; audit hanya hitungan; penyimpanan di `history.json` main; tes kode sumber melarang `works.db`/`console.` | tes kontrol + guard sumber, Electron: DOM tanpa path |
| Judul berisi markup | Judul teks polos (`cleanTitle`), dirender sebagai teks | tes parser |
| Riwayat asli pemilik ikut terhapus | "Delete imported data" hanya memfilter `imported: true` | tes `removeImported`, Electron |
| Batas baru memperlambat riwayat | Tes 2.000 entri: list, sanitize, Clear browsing data < 500 ms, berkas < 1 MB | `browser-import-history.test.mjs`, `browser-tab.test.mjs` |

## C. Hasil uji

- `node --test` desktop tanpa `demo-data.test.mjs`: 316/316 lulus (termasuk 11 tes baru `browser-import-history.test.mjs`; `browser-tab.test.mjs` 40/40 setelah dibuat relatif terhadap `MAX_HISTORY`).
- Python: `test_route_inventory`, `test_history_import_audit`, `test_docs_sync`, `test_repo_hygiene` 19/19 lulus.
- UI: `npm run typecheck -w @works/ui` bersih; ESLint 0 galat; Vitest folder `components/browser` 69/69 (8 tes baru `history-import-section.test.tsx`).
- Electron nyata (`apps/desktop/test/fase-34-14d-history-from-profile-interaksi.mjs`, profil tiruan, `WORKS_DATA_DIR` terisolasi): mode `verified` 57/57, mode `denied` 21/21, terang dan gelap, 1280x800, 720x800, 720x600 tanpa scroll horizontal, tombol Import terlihat setelah digulir.
- Screenshot: `docs/design/screenshots/fase-34-14d-history-from-profile/` (`verified-*`, `denied-*`; mockup `mockup-*`).

## D. Belum diverifikasi / risiko sisa

- `demo-data.test.mjs` gagal (`created` 2, diharapkan 3) di lingkungan ini; tidak menyentuh modul yang diubah dan tidak diperiksa pada `main`.
- `run_offline_tests.py` penuh belum dijalankan (hanya set backend terkait); `test:all` diserahkan ke CI.
- Windows Hello nyata dan profil nyata pemilik tidak diuji (dilarang); hanya stub OS dan profil tiruan.
- `history.json` ditulis ulang tiap navigasi (hingga sekitar 0,5 MB); `persist` menelan galat tulis sehingga impor bisa dilaporkan berhasil walau gagal simpan.
- Panel riwayat merender hingga 2.000 baris tanpa virtualisasi.
- Parser memakai `urls`/`moz_places` saja (bukan `visits`/`moz_historyvisits`); dedup diam-diam (`skipped` hanya non-http/tidak valid).
- Chromium dengan mode jurnal bisa menghasilkan salinan tidak konsisten; galat dipetakan ke `unreadable`.
- Persetujuan screenshot pemilik belum ada.
