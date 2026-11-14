# Laporan 11.2i: tombol Folder dan Terminal selalu aktif

Masukan pemilik demo 11.2 (foto 9, 10); keputusan P6/P7 di [rencana-p11-2-perbaikan.md](../../../design/rencana-p11-2-perbaikan.md).

## Perubahan
- `apps/desktop/src/path-ipc.mjs`: `openFolder`/`openTerminal` menerima `undefined` = folder home dari `deps.home`. Nilai lain tetap lewat `validatePath` (`null`, `""`, objek, relatif, UNC ditolak).
- `apps/desktop/src/main.mjs`: hanya `pathDeps()` (`home: app.getPath("home")`) dan komentar handler. `assertTrusted` tidak berubah.
- `apps/desktop/src/preload.cjs` tidak berubah (meneruskan argumen apa adanya); tipe bridge di `apps/ui/src/lib/api.ts`: parameter opsional.
- `chat-toolbar-actions.tsx`: tombol aktif bila `bridge` ada; folder percakapan (P7: folder kerja, atau folder izin pertama lewat `get_work_folder`) bila ada, selain itu `undefined` (home oleh proses utama). Tanpa `bridge` (web/remote) tetap nonaktif.
- `i18n.tsx`: `bot.tbNoFolder` dihapus; ditambah `bot.tbOpenHome` ("Open home folder") dan `bot.tbOpenTerminalHome` ("Open terminal in home"). **Teks tanpa environment masih usulan; menunggu persetujuan main chat.**

## Uji
- Vitest `chat-toolbar-actions.test.tsx`: 6 lulus (landing aktif dan memanggil bridge tanpa jalur; dengan folder memanggil jalur folder; tanpa bridge nonaktif).
- Unit desktop `npm test`: 65 lulus (tes baru: home, null/kosong/objek ditolak, home tak sah ditolak, tanpa spawn/openPath saat ditolak).
- Electron nyata `apps/desktop/test/p11-2i-folder-terminal-interaksi.mjs`: semua OK untuk landing, percakapan tanpa folder, dan dengan folder: tombol aktif, tooltip sesuai, klik mouse sungguhan membuka Explorer baru di `C:\Users\user` (home) atau di folder kerja, dan PowerShell anak baru hidup; `openFolder`/`openTerminal` menolak null, kosong, relatif, UNC, objek. Jendela Explorer dan PowerShell yang dibuka uji ditutup lagi.
- PNG terang+gelap (tooltip terbuka): `p11-2i-{landing,tanpa-folder,dengan-folder}-{light,dark}.png` di folder ini.

## Catatan
- Cwd PowerShell tidak dibaca langsung dari proses hidup (tidak ada API sederhana); dibuktikan oleh tes unit (`cwd`/`WORKS_CWD` = home atau jalur tervalidasi, argumen tetap) dan oleh pid hidup di Electron. Explorer dibuktikan lewat `LocationURL`.
- Klik sebelum query folder percakapan selesai jatuh ke home (jendela kecil, tombol aktif lebih dulu).
- Folder kerja uji harus di luar Temp (backend menolak Temp sebagai "protected"); uji memakai `apps/desktop/test/out/` (diabaikan git).
- `tsc` menampilkan galat bawaan di `code-themes.ts`/`code-highlight.ts` (shiki belum terpasang di worktree); bukan dari perubahan ini. Build UI memakai `shiki` yang dipasang lokal tanpa mengubah lockfile.

## Keamanan
Tombol hanya membuka Explorer/PowerShell milik pengguna di folder home yang ditentukan proses utama atau di jalur yang sudah divalidasi `validatePath`. Tidak ada argumen bebas baru, `assertTrusted` dan `shell: false` tetap, tidak ada akses baru untuk agen.
