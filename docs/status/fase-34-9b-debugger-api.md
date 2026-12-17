# Fase 34.9b 🔒 — Debugger tab + API loopback (BT-1) — status

Branch: `fangtooth` (base `main` @ `8d26940d`). Status: **diimplementasi; PR dibuka, menunggu tinjauan keamanan dan persetujuan pemilik (jangan merge).**
Di luar cakupan: 34.9c (mode `tab` di `browser_control`), 34.9d (banner), UI apa pun. Belum ada pemanggil agen; API diuji langsung.

## A. Yang dibangun

- `apps/desktop/src/browser-tab-agent.mjs` (baru): sewa debugger + server JSON-RPC loopback.
  - Sewa: satu pemegang per tab. `lease.acquire` attach `webContents.debugger`, `lease.release` detach. Sewa juga dilepas saat tab ditutup, saat aplikasi keluar (`dispose`), dan boleh diambil alih bila menganggur > 10 menit (klien mati).
  - Server: `127.0.0.1`, port acak, token acak 192 bit per peluncuran (dibanding `timingSafeEqual` atas hash SHA-256), pola sama dengan server hook 34.5b.
  - Operasi: `lease.acquire`, `lease.release`, `snapshot` (pohon aksesibilitas ringkas dengan ref `@eN`), `navigate`, `click`, `type`, `screenshot`.
- `browser-tab.mjs` (perubahan minimal): `agentTarget(tabId)` dan `onTabClosed(listener)`. Keduanya BUKAN IPC (tidak ada di daftar `browser:*` di `main.mjs`).
- `main.mjs`: server dibuat bersama `browserTabs()`, port API masuk `browserBlockedPorts()` (halaman web tidak bisa menjangkaunya), `dispose` saat `before-quit`.
- Tes: `test/browser-tab-agent.test.mjs` (12 unit, masuk `npm test`) dan `npm run test:fase-34-9b-debugger-api -w @works/desktop` (24 cek Electron).

## B. Tabel ancaman dan mitigasi

| Ancaman | Mitigasi |
|---|---|
| Proses lokal lain menebak/memakai API | Token acak 192 bit per peluncuran, dibanding waktu-konstan; token/port salah atau hilang = 403 kosong yang sama untuk semua penolakan. Hanya loopback. Token hanya di memori proses main. |
| Halaman web (dalam tab) memanggil API | Port API masuk daftar port terblokir partisi (`onBeforeRequest`); permintaan dengan header `Origin` ditolak; `Host` harus `127.0.0.1:<port>` (anti DNS rebinding); tipe isi harus JSON; jalur hanya `POST /rpc`. |
| API dipakai menyasar jendela Works, side chat, atau webview lain | Sasaran hanya dari peta `tabs` milik `createBrowserTabs` (view `persist:works-browser`); id tab divalidasi (`^[A-Za-z0-9_-]{1,80}$`); pagar kedua: `wc.session` harus sama dengan sesi partisi browser. Id tak dikenal, `main`, `side-chat`, `app://works/` ditolak (diuji). |
| Port debugging Chromium terbuka | Tidak ada `--remote-debugging-port` di modul baru. Satu-satunya `appendSwitch` lama (`WORKS_DEBUG_PORT`) hanya jalan bila `!app.isPackaged` dan env diset (khusus uji). Uji: argv proses Electron tanpa flag itu, dan proses Electron tidak mendengar di port apa pun sebelum tab dibuka; setelah tab dibuka hanya port API yang mendengar. |
| Token/alamat bocor lewat log, renderer, atau env PTY | Log hanya `agent-tab op=<metode>` dan `lease acquired/released tab=<id>` (diuji: tanpa token, port, URL). Tidak ada IPC yang mengembalikan token. Env PTY tidak diubah. `connection()` hanya untuk kode proses main. Pengecualian uji: bila `!app.isPackaged` dan `WORKS_TEST_AGENT_API_FILE` diset, alamat+token ditulis ke berkas itu (0600) supaya skrip uji bisa memanggil API. Tidak aktif di aplikasi terpasang. |
| Navigasi ke URL terlarang atau layanan Works | `navigate` memakai `parseBrowserUrl` (hanya http/https, tanpa kredensial, panjang terbatas) dan `shouldBlockRequest` (port backend/hook/dev UI/API agen). Pemuatan lewat `loadURL` tetap melewati penjaga `will-navigate`/`will-redirect` tab dan filter partisi. |
| Injeksi prompt dari isi halaman | Semua hasil (`snapshot`, `navigate`, `screenshot`) bertanda `untrusted: true`. Penyaringan/kartu izin ada di 34.9c, bukan di sini. |
| Mengetik ke kolom sandi | `type` menolak elemen `type=password` (pagar kedua; aturan utama `vault_fill` di 34.9c). |
| Klik/ketik pada elemen basi atau di halaman lain | Ref dikosongkan saat navigasi bingkai utama; ref tak dikenal ditolak; elemen diambil lewat `backendDOMNodeId` dari snapshot terakhir. |
| Dua klien memakai tab yang sama | Satu pemegang per tab; sewa kedua ditolak (`tab sedang disewa`). |
| Sewa/debugger tertinggal | Dilepas saat tab ditutup, aplikasi keluar, atau sewa dilepas. Detach ditunda bila emulasi tampilan 34.7 masih memakai debugger. |
| Payload besar / abuse | Badan maks 64 KB; snapshot maks 400 baris, nama 120 karakter; teks ketik maks 2000; PNG maks 1920 px dan 4 MB (sama dengan 34.9); header maks 8 KB; timeout header 5 dtk. |
| Galat internal bocor | Galat CDP/Electron diganti pesan umum `perintah gagal`; hanya pesan validasi kita yang diteruskan. |

## C. Risiko sisa

- Tidak ada batas laju per detik pada API (klien sudah memegang token; batas aksi per sesi ada di 34.9c).
- Siapa pun yang memegang token dapat mengendalikan semua tab browser yang dikelola; token tidak berotasi selama peluncuran.
- Ref ke elemen basi dalam halaman yang sama (DOM berubah tanpa navigasi) memberi galat CDP atau mengenai elemen lain di koordinat itu; snapshot ulang sebelum aksi.
- Klik memakai titik tengah kotak elemen; elemen tertutup elemen lain akan menerima klik tersebut.
- `emulasi fokus` aktif selama sewa agar input dan screenshot jalan saat jendela terhalang; halaman melihat dirinya fokus.

## D. Verifikasi

- `npm test -w @works/desktop`: 223 lulus, 0 gagal (12 uji baru).
- Skrip Electron: 24/24, tiga kali berturut-turut.
- Pembangunan UI `apps/ui` untuk menjalankan skrip Electron dilakukan lokal (tidak ikut commit).

## E. Belum terverifikasi

- Jendela Works diminimalkan/tertutup sepenuhnya: sempat terlihat `visibilityState=hidden` saat jendela terhalang, dan perbaikan (CDP `Page.captureScreenshot` + emulasi fokus) lulus pada run berikutnya; kondisi minimize tidak bisa dipaksa dari skrip (domain `Browser` tidak ada di sesi halaman).
- Cara backend Python memanggil API (alamat/token tidak ke renderer/env PTY): keputusan arsitektur untuk 34.9c, belum ada jalur.
- Hanya Windows.
