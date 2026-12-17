# Fase 34.15 (verifikasi celah) — hasil G-4, G-5, G-6, G-7, G-10

**Status:** selesai dikerjakan; satu bug ditemukan dan diperbaiki (deteksi Git Bash). Tidak ada bump versi, tag, atau publish. Semua uji memakai Electron dev milik uji ini, `WORKS_DATA_DIR` sementara, server HTTP lokal; tidak menyentuh `%APPDATA%\Works\works.db`, profil browser asli, atau proses pemilik.

## G-4 — cookie impor di Electron nyata: TERBUKTI
Skrip: `apps/desktop/test/fase-34-15-g4-cookie-nyata.mjs` (`npm run test:fase-34-15-g4 -w @works/desktop`).
- Impor menolak host loopback, jadi host uji `works-cookie-test.example` dipetakan ke `127.0.0.1` lewat `--host-resolver-rules`; server HTTP lokal mencatat header `Cookie` per jalur.
- Proses main dibaca lewat inspector Node (`--inspect`, `includeCommandLineAPI`) untuk `session.fromPartition(...).cookies.get`.
- Hasil: tab pemilik (`persist:works-browser`) mengirim `Cookie: sid=…`; tab agen (`persist:works-agent-tab`) tidak mengirim cookie, juga pada navigasi kedua; `cookies.get` partisi agen kosong; setelah keluar normal (`app.quit`) dan jalan lagi, `cookies.get` pemilik masih memuat `sid` utuh dan tab pemilik masih mengirimnya.
- Enkripsi disk: Electron dev memiliki `EnableCookieEncryption is Disabled`, nilai cookie terlihat polos di `Partitions\works-browser\Network\Cookies` (pembanding). Dengan salinan `electron.exe` yang fusenya dinyalakan (`@electron/fuses write … EnableCookieEncryption=on`, env `G4_ELECTRON_EXE`, `G4_EXPECT_ENCRYPTED=1`) semua pemeriksaan tetap lulus dan nilai tidak ditemukan polos di berkas mana pun di data dir.
- Catatan: dengan `taskkill` paksa tanpa keluar normal, cookie yang baru ditulis bisa belum ter-flush ke disk (perilaku Chromium); skrip memakai keluar normal.

## G-5 — fuse pada exe hasil build: TERBUKTI (dialog simpan Windows tetap uji pemilik)
- Build mengikuti `docs/contracts/git-ci-release.md` (bundle Python dengan `WORKS_PYTHON` ke venv checkout utama, `npm run dist`, tanpa publish): `Works-Setup-1.13.0.exe`, 0 pesan `file source doesn't exist`, log memuat `executing @electron/fuses`.
- `node_modules/@electron/fuses/dist/bin.js read --app dist-installer\win-unpacked\Works.exe` (dependensi transitif electron-builder, tidak ditambah): `EnableCookieEncryption is Enabled`, sesuai `electronFuses.enableCookieEncryption: true` di `electron-builder.yml`.
- Fuse lain di build: `RunAsNode`, `EnableNodeOptionsEnvironmentVariable`, `EnableNodeCliInspectArguments`, `GrantFileProtocolExtraPrivileges` Enabled; integritas asar dan `OnlyLoadAppFromAsar` Disabled (default, tidak diubah; kandidat pengerasan terpisah).
- `test:packaged` lulus (backend dibundel, `/health`, data di folder yang ditentukan, backend ikut berhenti).
- Hook uji (`WORKS_DEBUG_PORT` dll.) mati saat `isPackaged`, sehingga uji cookie G-4 tidak bisa dijalankan pada exe terpasang; pembuktiannya lewat salinan berfuse aktif.
- Tetap celah: dialog simpan Windows nyata (butuh klik manusia) → daftar uji live pemilik.

## G-6 — input OS asli di tab agen: MASIH CELAH
Skrip `fase-34-15-g6-os-input-nyata.mjs` + `fase-34-15-os-input.ps1` (SendInput murni, tidak memakai CDP/`sendInputEvent`/`orca-computer-use`; membatalkan input bila jendela uji bukan foreground atau bukan di bawah kursor).
- Pada mesin ini kursor digerakkan proses/orang lain selama uji (terbaca: posisi kursor berpindah beberapa kali per detik di luar kendali skrip), sehingga skrip menolak mengklik (`kursor tidak di tempat`) dan satu percobaan klik tidak sampai ke renderer. Tidak dipaksakan, agar tidak mengganggu pekerjaan pemilik.
- Masuk daftar uji live pemilik: klik/ketik tangan di tab agen → banner *paused*, API menolak `dijeda pemilik`, ketikan masuk ke kolom, Continue melanjutkan. Skrip bisa dijalankan pemilik pada mesin idle.
- Hook `PermissionRequest`/`Notification` Claude di sesi nyata tidak termasuk cakupan ini; tetap celah.

## G-7 — terminal dan Run code nyata: TERBUKTI (kecuali sesi WSL)
Skrip: `apps/desktop/test/fase-34-15-g7-terminal-nyata.mjs` (`npm run test:fase-34-15-g7 -w @works/desktop`).
- **Bug ditemukan dan diperbaiki:** Git Bash tidak terdeteksi karena Git for Windows di mesin ini ada di `D:\Git` (daftar jalur hanya `Program Files`, `Program Files (x86)`, `%LOCALAPPDATA%\Programs`). Dampak: tab Git Bash dan Run code Bash ("interpreter tidak terpasang"). Perbaikan kecil di `terminal-pty.mjs` `detectShells`: jalur `InstallPath` dari registri `HKLM`/`HKCU\SOFTWARE\GitForWindows` (lewat `reg.exe` sistem dengan jalur tetap, bukan PATH, di-cache; hanya untuk `process.env`, uji menyuntik `gitRoots`). Satu uji unit baru di `terminal-pty.test.mjs`; 37 uji `terminal-pty` + `code-run` lulus.
- Tab terminal Git Bash, PowerShell, cmd menjawab perintah nyata.
- WSL: `wsl.exe` ada tetapi mesin tanpa distribusi ("Windows Subsystem for Linux has no installed distributions"); sesi WSL nyata tidak bisa diuji. Distribusi tidak dipasang.
- Run code: JavaScript (Node), PowerShell, Bash (Git Bash), cmd, dan Python menjalankan kode nyata lewat `runPrepare` + `runStart` dan mengeluarkan penanda yang diharapkan.
- Proses yatim: keturunan proses main didaftar (PTY: 2 `bash.exe`, 1 `cmd.exe`, 13 `conhost.exe`, 4 `python.exe`), lalu main dimatikan paksa (`taskkill /F` hanya PID main, tanpa `/T`). Semua keturunan ikut berhenti dalam batas waktu; tidak ada yang yatim.
- Tetap celah: filter env deny-list tidak mengenal rahasia bernama bebas (mis. `DATABASE_URL`).

## G-10 — screenshot 720 px: SEBAGIAN
Folder: `docs/design/screenshots/fase-34-15-720/<irisan>/` (terang + gelap). Dibuat dengan menjalankan salinan sementara skrip `fase-34-*-interaksi.mjs` yang lebarnya diganti 720 (salinan dihapus; skrip asli tidak diubah). Gambar yang lebarnya bukan 720 dibuang.
- Ada: 34-5 (terminal tab, menu plus, dormant, split, batas 6 PTY), 34-5c (menu agent, berjalan/waiting, dormant, dll.), 34-6 (dormant, batas 8 tab, galat skema; 5 gambar), 34-7b (aplikasi lokal), 34-7c (tab baru Orca), 34-7d (sebagian), 34-8 (sebagian), 34-9 (sebagian), 34-9c (mode, kartu Open situs, tab agen berjalan dengan banner). 34-9e sudah punya 720 sebelumnya.
- Dibuang dan tetap celah: gambar dari skrip yang memotret layar OS (tampil sebagai 1603×1021, memuat desktop pemilik: menu browser/viewport/appearance 34.7d, tab baru 34.7, sorot grab 34.9, tab browser 34.8, dan 34.6 a/b/c). Isi halaman web (`WebContentsView`) tidak ikut `Page.captureScreenshot`. Banner *paused* 34.9d di 720 px tidak tercapai (skrip 34.9d di 720 px tidak menemukan tab agen di bilah tab; gambar dibuang).
- Banyak skrip menandai GAGAL pada pemeriksaan yang dikalibrasi untuk 1280 px (mis. 34.5 resize kolom, 34.6 "Click to load", 34.7d urutan menu, 34.8); itu bukan bukti regresi 720 px tanpa pemeriksaan manual, hanya catatan bahwa asersi tidak dibuat untuk lebar itu.

## Daftar tambahan untuk uji live pemilik
1. G-6: klik/ketik tangan di tab agen (banner paused, Continue, Stop).
2. G-5: dialog simpan Windows nyata dan cookie pada exe terpasang (hook uji mati di build).
3. G-7: sesi WSL nyata setelah ada distribusi.
4. G-10: foto 720 px menu browser/viewport/tab baru/grab dan banner paused (butuh jendela nyata, bukan CDP).
