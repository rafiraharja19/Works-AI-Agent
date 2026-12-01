# Audit Fase 25d (25d.1 sampai 25d.6, termasuk 25d.5a dan 25d.5b)

- Tanggal: 2026-11-28
- Pelaksana: worker Orca (Works Auditor, lalu Works Ops), irisan 25d.7
- Branch: `fase-25d-7-audit-rilis`, dari `main` setelah PR #802
- Hasil: **tidak ada temuan blokir.** Persiapan rilis 1.12.3 dilanjutkan. Dua temuan sedang dan lima rendah dicatat; tidak ada yang diperbaiki di PR ini.

## Temuan, urut berat

### Blokir
Tidak ada.

### Sedang
- **S-1. "Selesai bila" 25d.6 belum penuh.** Tombol unduh yang tidak lewat `SaveMenu` masih hanya mengunduh lokal: `chat-artifact-image.tsx:45` (`<a download>`), `lib/chat-export.ts:282` (`downloadTextFile`, ekspor percakapan), dan kartu Files di rail (`inspector/files-card.tsx:304`, `save(..., "local")`). Kartu file dan aksi chat lain juga belum tercakup. Blok kode, dokumen, pratinjau berkas, diagram, dan tabel sudah memakai `SaveMenu`. Saran: irisan lanjutan sebelum atau bersama 25b. Sudah ditulis di catatan rilis sebagai batasan.
- **S-2. Risiko terbuka: uji langsung pemilik belum ada.** (a) Picker Google asli di jendela modal 25d.5b belum dicoba pemilik; Google bisa menolak memuat atau meminta masuk ulang di profil tanpa cookie. Bukti Electron memakai pendengar Picker tiruan. (b) Simpan ke Drive (25d.6) dengan Google nyata belum diuji; responsnya disimulasikan. Pembanding: uji langsung 25d.5 (2026-11-28) lulus untuk Connect, Picker di browser sistem, dan sumber Drive di Attach. Bila (a) gagal, jalur cadangan adalah Picker di browser sistem seperti 25d.5.

### Rendah
- **R-1.** CSP halaman Picker memakai `script-src 'self' https://apis.google.com https://*.gstatic.com https://*.google.com` (`drive_picker.py` sekitar baris 253). Wildcard `*.google.com` lebih lebar dari perlu. Persempit setelah uji langsung S-2 menunjukkan host mana yang dimuat.
- **R-2 (selesai, PR #810).** `apps/desktop/test/25d-5b-picker-modal.mjs` sebelumnya gagal dengan `UnknownVizError` pada `capturePage` di lingkungan GPU ini (3 cek awal lulus) dan selalu menulis ke `fase-25d-5b`. Diperbaiki dengan menunggu jendela tampil + 2 rAF, retry `capturePage` + fallback CDP `webContents.debugger` (`Page.captureScreenshot`), serta jalur keluaran yang bisa diatur (argumen posisi, `--out`, `WORKS_TEST_OUT`, bawaan tetap `fase-25d-5b`); terverifikasi 3× berturut-turut 19/19 lulus. Lihat `docs/status/fase-25d-fix-r23.md`.
- **R-3 (selesai, PR #810).** Skrip interaksi sebelumnya tidak stabil: `25d-1-dropdown-interaksi.mjs` mengukur lebar menu saat animasi `zoom-in-95` (gagal 8 cek pada jalan pertama, lulus 23/23 pada ulangan) dan `25d-2-composer-interaksi.mjs` pernah gagal tersambung saat start dingin (ulangan lulus). Diperbaiki lewat helper bersama `apps/desktop/test/cdp.mjs` (`waitForPage` dengan retry start dingin, `waitForStableBox` menunggu animasi selesai dan ukuran stabil 2 frame, `killProcessTree`); terverifikasi 3× berturut-turut (`25d-1` 23/23, `25d-2` 19/19). Lihat `docs/status/fase-25d-fix-r23.md`.
- **R-4 (selesai, PR #811).** Warna hex di luar token pada `chat-code-block.tsx:111-120` (sorotan baris/cari) diganti ke 6 token semantik `--code-*` di `styles.css` (ketiga tema) dan cadangan `chat-office-preview.tsx:23-27` diganti ke warna sistem CSS (`Canvas`/`CanvasText`/`GrayText`); kedua berkas dicabut dari `COLOR_LITERAL_FILES` di `eslint.config.js`. Hex merek di `provider-logo.tsx` dan `google-drive-icon.tsx` serta `<button>` di `select.tsx:136` tetap diterima. Lihat `docs/status/fase-25d-fix-r4.md`.
- **R-5 (selesai, PR #809).** Dokumen usang: `docs/status/fase-25d-5.md` baris 26 masih menyebut Electron hanya meneruskan URL loopback ke browser sistem (kini diberi catatan digantikan oleh 25d.5b, jendela modal, #803); `docs/status/fase-25d-1.md` (PR #793) dan berkas status `fase-25d-*.md` lain yang masih bertanda belum selesai diperbarui statusnya.

## Selesai bila per irisan

| Irisan | PR | Hasil | Catatan |
|---|---|---|---|
| 25d.1 Kartu dropdown seragam | lihat `fase-25d-1.md` | Terpenuhi | Token `--pop`, `--pop-hl` di tiga tema; ikon per mode; uji 23/23 |
| 25d.2 Composer ringkas | lihat `fase-25d-2.md` | Terpenuhi | Strip 44 px, buka/tutup, draf tidak tersembunyi; uji 15 cek |
| 25d.3 Logo provider | lihat `fase-25d-3.md` | Terpenuhi | Grup per provider, huruf awal, maks 300 px |
| 25d.4 Spike masuk Google | lihat `fase-25d-4.md` | Terpenuhi | Keputusan D-1 sampai D-3 oleh pemilik; ADR di `ARCHITECTURE.md` §10 |
| 25d.5 Drive sebagai sumber | lihat `fase-25d-5.md` | Terpenuhi | Uji langsung pemilik lulus 2026-11-28; backend 19 uji |
| 25d.5a Pengaturan Google | lihat `fase-25d-5a.md` | Terpenuhi | D8, 16 cek Electron; 5 uji backend |
| 25d.5b Picker dalam Works | #803 | Terpenuhi dengan S-2(a) | Jendela modal terkunci; belum diuji dengan Google asli |
| 25d.6 Simpan ke Drive | #802 | Terpenuhi sebagian (S-1) | 13 cek Electron |

## Daftar periksa works-design §13
Diperiksa pada berkas yang berubah di 25d. Butir 3, 4, 5, dan 11 dicek mekanis dengan grep; sisanya lewat tangkapan layar tiga tema. Hasil: lulus, kecuali R-4 (warna lepas yang sudah ada sebelum 25d). Penyimpangan aksesibilitas KC-1 tetap sesuai keputusan pemilik 2026-11-27.

## Audit keamanan Drive (25d.5, 25d.5b, 25d.6)

| Pemeriksaan | Hasil | Bukti |
|---|---|---|
| Scope hanya `drive.file` | Lulus | `DRIVE_SCOPES` di `google_oauth.py`; `drive_complete_login` menolak scope lain; diuji di `test_google_drive_25d5.py` |
| PKCE S256 dan `state` | Lulus | `drive_begin_login`; `state` dibandingkan dengan `compare_digest` |
| Tanpa token di localStorage | Lulus | grep `apps/ui/src/lib/files` dan komponen: tanpa `localStorage` atau pemakaian token; token tidak pernah sampai renderer |
| Tanpa token di log | Lulus | `log_message` dibisukan di handler loopback; `DriveError` tanpa token |
| Tanpa token di DB, audit, respons API | Lulus | `test_endpoints_proxy_without_exposing_token` memeriksa DB dan `audit_log`; entri audit `detail=None`; endpoint status tidak mengembalikan kunci |
| Refresh token terenkripsi | Lulus | disimpan di `secret_store` (`drive_refresh_token`); access token hanya di memori; kunci Picker API terenkripsi |
| Halaman Picker loopback | Lulus | `drive_picker.py`: `127.0.0.1` port acak, cek Host dan Origin, nonce `X-Picker-Nonce` dengan `compare_digest`, serah-terima token sekali pakai, batas waktu 300 dtk, batas permintaan 64 KB, ID divalidasi, hanya metadata yang dikembalikan. Catatan R-1 untuk CSP |
| Jendela modal Picker | Lulus | `apps/desktop/src/drive-picker.mjs`: `sandbox`, `contextIsolation`, tanpa preload, partisi `works-drive-picker` dengan semua izin ditolak, navigasi dikunci (`will-navigate`, `will-frame-navigate`, `will-redirect`), `accounts.google.com` diblokir; menutup jendela mengirim batal dengan nonce |
| `SaveMenu` tidak membocorkan token | Lulus | unggahan lewat proxy backend; host `Location` unggahan dibatasi ke `www.googleapis.com`; batas unduh 50 MB |
| Rute Drive tidak di listener remote | Lulus | `test_drive_routes_are_desktop_only` dan `test_remote_access` |

## Bukti tangkapan layar (tiga tema)
Folder `docs/status/komparasi/bukti/fase-25d-7/`, 1280x800, tema light, dark, tasku-light, Electron nyata (satu sesi), respons Google disimulasikan dengan nilai samaran:

- D1 composer: `2-composer/`
- D2, D3, D7 kartu dropdown dan menu Attach: `1-dropdown/`, `5-drive/`
- D4 logo provider: `3-logo-provider/`
- D5 SaveMenu dan toast: `6-save-menu/`
- D6 alur Drive di modal: `6-alur-drive-modal/` (gambar #803 dipakai ulang, lihat R-2) dan `5-drive/`
- D8 Pengaturan Google: `5a-google-settings/`

## Pengujian yang dijalankan
- Backend: `test_google_drive_25d5` 19 lulus, `test_google_settings` 5, `test_docs_sync` 4, `test_route_inventory` 3, `test_remote_access` 29.
- Electron: composer 15 cek, dropdown 23, logo provider 0 gagal, Drive 10, Pengaturan Google 16, SaveMenu 13. Skrip modal Picker lihat R-2.
- Gerbang UI dan CI dicatat di PR.

## Risiko terbuka untuk pemilik
1. Uji langsung Picker asli di jendela modal (S-2a).
2. Save to Drive dengan Google nyata (S-2b).
3. Cakupan 25d.6 belum mencakup kartu file, artefak gambar, ekspor percakapan, dan aksi chat lain (S-1).
