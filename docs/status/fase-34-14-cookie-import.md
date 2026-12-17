# Fase 34.14 🔒 — Impor cookie dari berkas ekspor (U-4) — status

Branch: `fase-34-14-cookie-import` (base `main` @ `e9f2744a`). Status: **diimplementasi; PR dibuka, menunggu tinjauan keamanan dan persetujuan screenshot pemilik (jangan merge).**
Pemilik menyetujui mockup T13 (ckpreview, ckselected, ckresult, menu) dan empat asumsi pada 2026-12-17.

## A. Yang dibangun

- **Main process** `apps/desktop/src/cookie-import.mjs`: parser Netscape dan JSON ekstensi, batas 5 MB / 5.000 cookie / 200 domain, validasi, buang kedaluwarsa, tolak host lokal; alur `pick → commit(token, domain) | cancel`, `status`, `remove`. IPC `cookies:*` di `main.mjs` dan `preload.cjs`. Dialog OS di main; override uji `WORKS_TEST_OPEN_DIALOG` hanya non-dikemas.
- **Tulis:** hanya domain terpilih ke `persist:works-browser` lewat `session.cookies.set`, lalu verifikasi `cookies.get`. Manifest tanpa nilai di `userData/browser/imported-cookies.json` untuk "Delete imported data".
- **Audit:** `POST /api/audit/cookie-import` (hitungan saja), route inventory, kontrak OpenAPI dan `api-endpoints.md` diperbarui.
- **UI:** `CookiesSection` di halaman tab baru; item "Import cookies…" di menu ⋯ aktif (membuka alur yang sama; dengan halaman terbuka tampil "Open a new tab to import cookies."); peringatan hapus berkas teks polos.
- **Dokumen:** `security-model.md` §10; urutan 34.14b–34.14e (U-1, U-2, U-3, U-5, hanya dokumen) di `rencana-fase-25-34.md` dan ADR §7.

## B. Tabel ancaman

| Ancaman | Kontrol | Bukti |
|---|---|---|
| Nilai cookie bocor ke renderer/IPC | Renderer hanya terima domain + jumlah | tes "value never in IPC/preview/audit/log/manifest"; DOM Electron tanpa nilai |
| Nilai bocor ke log/audit/berkas lain | Galat Chromium ditelan; audit hitungan; manifest tanpa nilai | tes unit; Electron memindai dataDir (kecuali jar terenkripsi) |
| Cookie masuk ke partisi agen | Tidak ada `fromPartition` di modul; getSession hanya partisi browser | tes statis + tes "agent partition unchanged" |
| Impor semua domain tanpa sadar | Pilihan awal kosong, tanpa "pilih semua", tombol nonaktif di 0 | Vitest + Electron |
| Berkas jahat / sangat besar | Batas 5 MB, 5.000, 200; tolak kontrol/`;`, host lokal/privat | tes parser |
| Impor parsial setelah batal/galat | Hasil parse hanya di memori per token; manifest gagal → rollback | tes cancel, rollback |
| Sisa data impor | Manifest + "Delete imported data" hanya hapus yang diimpor | tes remove, Electron |
| Jar polos di disk | `enableCookieEncryption` aktif (E-7) | status 34.6 §E |
| Berkas teks polos tertinggal | Peringatan setelah impor | UI + screenshot |

## C. Uji

- Desktop `node --test`: `cookie-import.test.mjs` 17 lulus, `units.test.mjs` 89 lulus.
- Backend: `test_cookie_import_audit.py`, `test_route_inventory.py`, `run_offline_tests.py` (hasil di PR).
- UI: `tsc --noEmit` bersih, eslint bersih untuk berkas yang diubah, Vitest `components/browser` 54 lulus, `controls-gate` 3 lulus.
- Electron `apps/desktop/test/fase-34-14-cookie-import-interaksi.mjs`: 45/45 lulus, terang + gelap, 1280x800, 720x800, 720x600 tanpa scroll horizontal. Screenshot: `docs/design/screenshots/fase-34-14-cookie-import/` (`preview`, `selected`, `result`, `persisted`, terang + gelap; `mockup-*` = acuan).

## D. Belum diverifikasi / keputusan sendiri

- Isi jar Chromium tidak dibaca dari Electron nyata (terenkripsi); penulisan dan verifikasi `cookies.get` diuji dengan sesi tiruan. Cookie asli tidak diuji, hanya berkas buatan.
- Aksi menu ⋯ bekerja hanya saat halaman tab baru tampil.
- Screenshot implementasi menunggu persetujuan pemilik sebelum merge.
