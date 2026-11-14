# 11.2o Tombol terminal tetap terbuka

**Akar (11.2m butir 2):** `openTerminal` memanggil `spawn("powershell.exe", …, { stdio: "ignore" })`, sehingga stdin PowerShell = NUL; dengan `-NoExit` ia membaca EOF lalu keluar sendiri 1–3 detik kemudian.

**Perbaikan** (`apps/desktop/src/path-ipc.mjs`): varian D, `spawn("cmd.exe", ["/d","/c","start","","powershell.exe", ...TERMINAL_ARGS], { cwd, env: {…WORKS_CWD}, windowsHide: true, stdio: "ignore" })`. `start` membuka jendela konsol baru dengan stdin konsol sungguhan, terlepas dari proses Works. Dipilih dibanding varian C (`stdio: ["pipe",…]`) karena C menahan pipe stdin dari Works: terminal mati bila Works ditutup. Jalur tetap hanya lewat `cwd`/`WORKS_CWD`, tidak masuk argumen. Komentar diperbarui. Tombol Folder tidak diubah.

**Tes**
- `apps/desktop/test/units.test.mjs`: opsi spawn (cmd.exe, argumen `start`, `windowsHide: true`, jalur berbahaya tidak di argumen). 69/69 hijau.
- `p11-2i-folder-terminal-interaksi.mjs` (Electron nyata, klik mouse OS): tiap dari 3 keadaan (landing/home, percakapan tanpa folder/home, percakapan dengan folder) PowerShell ber-`WORKS_CWD` masih hidup 8 detik setelah klik. Semua OK; proses uji dibersihkan.

**Tidak dicek:** folder awal PowerShell hanya dijamin lewat `cwd`+`Set-Location $env:WORKS_CWD` (tidak dibaca balik dari jendela); tidak ada assert terpisah untuk jendela host; `npm run demo:semua` tidak dijalankan terpisah (tes Electron memakai Electron + klik OS yang sama). Karena `start` memakai cmd perantara, `pid` yang dikembalikan adalah pid cmd, bukan PowerShell.
