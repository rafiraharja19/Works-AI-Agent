# Fase 34.14e 🔒 — Cookie langsung dari profil Firefox (U-5) — status

Branch: `fase-34-14e-firefox-cookies` (base `main` @ `a054aa5d`). Status: **diimplementasi; PR dibuka, menunggu tinjauan keamanan dan persetujuan screenshot pemilik (jangan merge).** Mockup T13 (7 keadaan `ckfsource`, `ckfprofiles`, `ckfwait`, `ckflocked`, `ckfdenied`, `ckfpreview`, `ckfselected`; terang dan gelap) disetujui pemilik apa adanya, termasuk tombol "Import cookies" yang kini membuka kartu sumber lebih dulu.

## A. Yang dibangun

- `apps/desktop/src/browser-import/cookies.mjs` (baru): `parseFirefoxCookies` membaca `moz_cookies` dengan `node:sqlite` `readOnly` pada salinan snapshot; `createProfileCookieSource` (`list` hanya profil Firefox yang punya kategori cookie; `read` = konfirmasi OS → salinan → parse → hapus salinan). Id non-Firefox ditolak (`unknown-profile`) SEBELUM konfirmasi OS atau penyalinan.
- `apps/desktop/src/cookie-import.mjs`: validator dan batas dipakai bersama lewat `collectCookies` (tidak ada validator kedua; `parseCookieFile` kini memanggilnya). `profiles` dan `pickProfile` memakai `pending` dan `commit` yang sama dengan impor berkas: pratinjau domain default KOSONG, tanpa "select all", hanya domain terpilih ditulis ke `persist:works-browser` (bukan partisi agen). Penghitung `generation` membuang hasil terlambat bila pengguna membatalkan saat menunggu Windows.
- Pemetaan: `host` berawalan titik = cookie domain, tanpa titik = hostOnly; `sameSite` 0/1/2 → no_restriction/lax/strict; `expiry` detik atau milidetik dinormalkan dan dibatasi di SQL (`MIN(expiry, 99999999999999)`, nilai > 2^53 membuat `node:sqlite` melempar); hanya `originAttributes = ''` (container, jendela privat, dan cookie terpartisi tidak diimpor); host lokal/privat ditolak oleh validator yang sama.
- Batas: 5.000 cookie dan 200 domain per impor; pembacaan SQL dibatasi 20.000 baris. Satu kategori per dialog.
- IPC `cookies:{profiles,pickProfile}` ditambahkan (`main.mjs`, `preload.cjs`, `api.ts`, tes sinkron di `units.test.mjs` dan `cookie-import.test.mjs`).
- UI: `cookie-source-card.tsx` (sumber: "From a file" / "From Firefox", daftar profil Firefox dengan logo, menunggu Windows, galat dengan "Try again"/"Back"); catatan singkat mengapa Chrome dan Edge tidak ditawarkan (cookie `v20` app-bound). `cookies-section.tsx`: "Import cookies" membuka kartu sumber; pratinjau profil menampilkan logo + nama profil dan catatan bahwa salinan sementara sudah dihapus; peringatan "hapus berkas cookies.txt" disembunyikan untuk impor profil.
- Audit: snapshot sudah mengaudit `{action, browser, category: "cookies", files}`; audit impor cookie tetap hanya hitungan. Tidak ada perubahan backend.

## B. Tabel ancaman

| Ancaman | Kontrol | Bukti |
|---|---|---|
| Cookie dibaca tanpa persetujuan pemilik | Konfirmasi OS di main sebelum berkas dibuka; tanpa konfirmasi tidak ada salinan dan parser tidak dipanggil; Chrome/Edge ditolak sebelum konfirmasi | tes "tanpa konfirmasi OS", "bukan Firefox", Electron `denied` |
| Nilai cookie bocor ke renderer, log, audit, agen/model, atau berkas lain | Nilai hanya hidup di memori main; pratinjau hanya domain + jumlah; audit hanya hitungan; manifest tanpa nilai; galat SQLite/Chromium tidak diteruskan | tes eksplisit nilai sentinel (hasil IPC, commit, log, audit, manifest), Electron: DOM dan berkas `dataDir` tanpa nilai |
| Cookie diimpor ke sesi yang salah (agen) | `getSession` hanya `persist:works-browser`; partisi agen tidak disentuh | tes sesi palsu + tes kode sumber partisi |
| Impor massal tanpa pilihan pengguna | Pratinjau default kosong, tanpa "select all"; commit menolak domain yang tidak ada di pratinjau | tes "hanya domain terpilih ditulis", Electron |
| Profil sumber berubah | Hanya salinan dibuka `readOnly`; hash sumber dibandingkan | tes hash, Electron: hash sama |
| Salinan sementara tertinggal | Dihapus di `finally`, juga saat galat (DB rusak) | tes DB rusak, Electron: tidak ada salinan |
| DB cookie besar menahan proses main | Batas 32 MB salinan; SQL `LIMIT` 20.000 baris; batas 5.000 cookie / 200 domain | tes batas |
| Cookie domain lokal/privat atau kedaluwarsa masuk | `collectCookies` (validator bersama) menolaknya | tes parser |
| Pembatalan saat menunggu Windows tetap menulis | `generation`: hasil terlambat dibuang (`cancelled`) | tes pembatalan |
| Chrome/Edge `v20` dibaca paksa | Tidak ada pemetaan berkas cookie untuk Chrome/Edge; UI hanya menawarkan Firefox | tes `list`, Electron: hanya Firefox |

## C. Hasil uji

- Desktop: `node --test test/browser-import-cookies.test.mjs test/cookie-import.test.mjs` lulus; `npm test -w @works/desktop` 295/295 sebelum file tes baru ditambahkan ke skrip, lihat laporan PR untuk angka akhir.
- UI: `tsc --noEmit` bersih; ESLint tanpa isu pada berkas yang diubah; Vitest folder `components/browser` 74/74.
- Electron nyata (`apps/desktop/test/fase-34-14e-firefox-cookies-interaksi.mjs`, profil Firefox tiruan + Chrome/Edge tiruan, `WORKS_DATA_DIR` terisolasi, `NO_PROXY=127.0.0.1,localhost`): mode `verified` 73/73, mode `denied` 27/27; terang dan gelap, 1280x800, 720x800, 720x600 tanpa scroll horizontal, tombol Import terjangkau.
- Screenshot: `docs/design/screenshots/fase-34-14e-firefox-cookies/` (`verified-*`, `denied-*`; mockup di `mockup/`).

## D. Belum diverifikasi / risiko sisa

- Windows Hello nyata dan profil nyata pemilik tidak diuji (dilarang); hanya stub OS dan profil tiruan.
- Cookie Firefox yang dienkripsi versi mendatang (jika Firefox menambah enkripsi) akan tampak sebagai nilai tidak berguna; belum ada deteksi.
- Salinan sementara berisi cookie terang di disk selama pembacaan (izin pengguna saja); dihapus di `finally` dan disapu saat start.
- Cookie yang diimpor adalah sesi login nyata; pemilik harus memilih domain dengan sadar (pratinjau default kosong).
- Persetujuan screenshot pemilik belum ada (mockup sudah disetujui).
