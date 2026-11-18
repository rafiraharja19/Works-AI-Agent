# 22U U-menu (menu, tray, context menu desktop)
- Status: menunggu pemilik
- Diperbarui: 2026-11-19 (sesi u-menu, Sonnet)
- Branch / worktree: claude/fase-22u-menu-1f9d8e di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-22u-menu-1f9d8e
- Langkah terakhir selesai: D-01 (Ctrl+W diuji Electron nyata, tidak bentrok), D-03 (label), D-04 (title case), D-05 (ejaan en-US + id); units.test 80/80
- Langkah berikutnya: tidak ada di irisan ini. D-02 dikerjakan di U-menu-b
- Menunggu: izin merge pemilik (CI ci-ok); D-02 menjadi irisan susulan U-menu-b
- Rencana disetujui: docs/design/rencana-fase-22.md (22U, baris U-menu)
- Bahan: docs/status/komparasi/bukti/22u-menu/, apps/desktop/test/u22-menu-ctrlw-interaksi.mjs
- Aturan khusus alur: aturan bersama GU2

## Catatan
- Keputusan pemilik (via main chat, 2026-11-19): D-02 menjadi irisan susulan **U-menu-b** setelah semua GU2 merge. PR 694 tanpa D-02; `apps/ui` tidak disentuh.
- D-02 belum dikerjakan: menu Help "Keyboard Shortcuts" (Ctrl+/) dan padanan menu Side chat (Ctrl+;) butuh perintah baru di registri, dan UI harus menanganinya. Berkas UI yang perlu diubah (di luar irisan, aturan 1): `apps/ui/src/lib/desktop-commands.ts` (tipe `AppCommand` + `case "shortcuts"` dan `"side-chat"` di `runAppCommand`), `apps/ui/src/routes/__root.tsx` (buka `ShortcutHelpDialog`; deskripsi), `apps/ui/src/routes/chat.tsx` (`openBtw`, hanya ada di rute chat). Setelah itu cukup tambah dua baris di `app-commands.json` (`menu: "Help"` dan `"View"`, combo `mod+/` dan `mod+;`) dan `app-menu.mjs` perlu mengelompokkan Help; Knowledge sudah punya padanan (Go to Knowledge, Ctrl+3). Menambah entri registri sebelum handler UI ada akan membuat butir menu yang tidak berbuat apa-apa.
- Uji Electron Ctrl+W: slot Electron, 7/7 lulus. Menu native, tray, dan context menu OS tidak bisa dipotret lewat CDP; terkunci oleh units.test.mjs.
- Catatan: `registerAccelerator:false` pada perintah menu; Close Window memakai accelerator terdaftar dan tidak bentrok karena keydown side chat memanggil `preventDefault`.
