# D1a: perintah demo semua fitur
- Status: selesai (sebelumnya: menunggu pemilik; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-06 (sesi d1a, Sonnet)
- Branch / worktree: d1a-demo-semua di .claude/worktrees/friendly-jones-625d98
- Langkah terakhir selesai: `apps/desktop/test/demo-semua.mjs` + skrip `npm run demo:semua` (di `apps/desktop`); diuji dua kali (sekali `--reset`), pengaman, tanpa proses sisa.
- Langkah berikutnya: PR ditinjau dan di-merge oleh main chat (izin pemilik). Setelah D1b ter-merge, uji ulang dengan data contoh sungguhan.
- Menunggu: main chat / pemilik
- Bahan: screenshot `docs/status/uji-14b/demo/demo-light.png`, `demo-dark.png` (data kosong: D1b belum ada di cabang ini)

## Catatan
- Pakai: `cd apps/desktop && npm run demo:semua` (`-- --reset` mengosongkan, `-- --no-build` melewati build UI). Folder data `D:\VSCode\Works-demo-data` atau env `WORKS_DEMO_DIR`; tidak dihapus saat ditutup.
- Pengaman menolak: `%APPDATA%\Works` (dan induk/anak), folder di dalam repo/checkout utama, akar drive atau home, folder non-kosong tanpa penanda `.works-demo`.
- Backend butuh token sesi acak, jadi `seedDemo(baseUrl, { log, token })` menerima `token` (Bearer) sebagai opsi tambahan; D1b harus memakainya.
- Berkas `desktop/desktop-settings.json` di folder demo diisi sekali: `keepRunningOnClose:false` (X = Quit, backend ikut berhenti) dan `updateFeedUrl:"off"`.
- Ctrl+C/SIGTERM menjalankan quit lewat aplikasi, jaring pengaman `taskkill /T`; tidak teruji otomatis di Windows (sinyal tidak bisa dikirim ke proses konsol anak). Penutupan lewat jendela/quit teruji.
