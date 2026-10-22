# Pembaruan aplikasi (Fase 12, D10)

Works memeriksa pembaruan dari satu sumber milik pemilik: bawaan `https://updates.test48957390457093.sbs/` (sejak 1.1.1; di 1.1.0 sumber harus ditetapkan sendiri).
Untuk mematikan sepenuhnya, isi `WORKS_UPDATE_FEED=off` (atau `"updateFeedUrl": "off"`): tidak ada koneksi apa pun yang dibuat.
Tidak pernah mengunduh atau memasang diam-diam: selalu muncul dialog "Works X is available — Download / Later", lalu "Restart and install /
Install when I quit". Data (`%APPDATA%\Works`) tidak tersentuh oleh installer.

## Mengganti atau mematikan sumber
Sumber = folder **HTTPS** berisi tiga berkas hasil `npm run dist` (di `apps/desktop/dist-installer/`): `latest.yml`, `Works-Setup-<versi>.exe`,
dan `Works-Setup-<versi>.exe.blockmap`. Letakkan di tempat yang bisa dibaca aplikasi (server pribadi, penyimpanan objek, atau halaman statis).
Pilih salah satu cara menetapkan alamatnya (lingkungan menang):

1. Variabel lingkungan pengguna `WORKS_UPDATE_FEED=https://contoh.id/works/`
2. `desktop-settings.json` di `%APPDATA%\Works\desktop\` : `"updateFeedUrl": "https://contoh.id/works/"`

Aturan: hanya `https://` (`http://` hanya untuk `127.0.0.1`/`localhost` saat uji), tanpa kredensial atau parameter di URL. Nilai lain diabaikan.
**Halaman Works (renderer) tidak bisa mengubah sumber**: sumber yang dapat diganti dari halaman sama dengan jalan menjalankan kode sembarang.

## Mengapa tanpa GitHub Releases privat
Repo ini privat. Memakai Releases privat berarti menanam token GitHub di aplikasi, dan itu bertentangan dengan aturan "rahasia hanya lewat
lingkungan". Bila repo kelak dibuka publik, `https://github.com/<pemilik>/<repo>/releases/latest/download/` bisa dipakai sebagai sumber.

## Batas keamanan
Installer **tidak ditandatangani** (tanda tangan kode ditunda): Windows menampilkan peringatan SmartScreen, dan keaslian pembaruan bersandar
pada HTTPS ke sumber yang Anda tetapkan serta hash SHA-512 di `latest.yml`. Jangan arahkan ke sumber yang tidak Anda kendalikan.

## Verifikasi
`npm run test:update-feed` (setelah `npm run dist`): menjalankan `win-unpacked/Works.exe` dengan `WORKS_UPDATE_FEED` ke server lokal dan memastikan aplikasi terpaket meminta `latest.yml` sendiri. Tidak memasang apa pun ke Windows. Dialog unduh/pasang tidak diuji otomatis (dialog native); logikanya diuji di unit (`test/units.test.mjs`).

## Memakai
* Tray > **Check for updates…** atau Settings > Desktop > **Check for updates** (periksa manual, melapor "up to date" atau galat).
* Otomatis: 30 detik setelah mulai dan tiap 6 jam, hanya bila sumber ditetapkan; diam bila sudah terbaru.
* Log: `desktop.log` di folder logs (Settings > Desktop > Open logs folder).

## Sumber pembaruan Cloudflare R2 (dipakai sejak 1.1.0)
Bucket `works-updates` (APAC) di akun Cloudflare pemilik; alamat publik bawaan `https://pub-8f2a8cf8c6fd45dda5668d2f3e1e8c5f.r2.dev`. Unggah dengan
`node scripts/publish-update.mjs --bucket works-updates --url <alamat-publik>` (butuh `npx wrangler login` sekali; installer dan blockmap diunggah dulu,
`latest.yml` terakhir, lalu diverifikasi dari alamat publik).
**Alamat yang dipakai:** Custom Domain `updates.test48957390457093.sbs` pada bucket `works-updates` (zona Cloudflare milik pemilik). Domain bersama
`*.r2.dev`, `*.workers.dev`, dan `*.pages.dev` TIDAK dipakai karena tidak bisa diakses dari jaringan Telkomsel pemilik (sertifikat milik halaman blokir operator);
domain sendiri terjangkau dan bersertifikat valid (diuji dengan curl dan Node, 2026-10-22).

## Menerbitkan versi baru
1. Naikkan `version` di `apps/desktop/package.json`, bangun (`npm run build` di `apps/ui`, `npm run bundle:python`, `npm run dist`).
2. `node scripts/publish-update.mjs --bucket works-updates --url <alamat-publik>` (atau unggah manual `.exe`, `.blockmap`, lalu `latest.yml` terakhir).
