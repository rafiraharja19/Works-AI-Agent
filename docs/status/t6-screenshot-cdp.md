# 14b T6 Timeout CDP Page.captureScreenshot
- Status: selesai (sebelumnya: menunggu pemilik (PR terbuka, belum merge); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-10 (sesi t6-screenshot-cdp, Sonnet 5.5)
- Branch / worktree: fase-14b-t6-screenshot-cdp di .claude/worktrees/fase-14b-t6-screenshot-cdp-897475
- Langkah terakhir selesai: akar ditemukan, helper `apps/desktop/test/cdp.mjs` diperbaiki, uji activity 3x dan p6-4 3x lulus
- Langkah berikutnya: review dan merge oleh main chat/pemilik
- Menunggu: merge
- Brief: docs/status/penugasan/t6-screenshot-cdp.md (branch fase-14b-g4c-catatan)

## Catatan
**Akar.** Jendela Works milik uji diminimalkan oleh OS (`IsIconic=True`, rect -25600) pada mesin bersama (sesi lain, pengguna, shell Windows). Chromium berhenti menggambar frame; `Page.captureScreenshot` menunggu frame yang tidak datang, lalu timeout 30 dtk (pola khas: macet, ok, macet, ok). `document.visibilityState` tetap `visible` dan `hasFocus()` true karena `Emulation.setFocusEmulationEnabled`, jadi tidak bisa dipakai mendeteksinya. `Page.bringToFront`, flag `CalculateNativeWinOcclusion`, dan `windowsHide:false` tidak menolong. Bukan kode produksi: tidak ada `minimize()` di `src/`.

**Perbaikan.** `cdp.mjs`: sebelum `Page.captureScreenshot`, klien halaman memanggil `restoreWindow(port)`, yang memulihkan jendela proses browser (pid dari `SystemInfo.getProcessInfo`) dengan Win32 `ShowWindow(SW_RESTORE)` hanya bila `IsIconic`, lewat satu proses PowerShell yang hidup per port. Batas 30 dtk, jumlah retry, dan screenshot tidak diubah. Non-Windows: tanpa efek.

**Uji (mesin bersama, Windows).** Sebelum: `activity-interaksi` gagal di `timeout CDP Page.captureScreenshot` pada jalan pertama (12/13, 83 dtk) dan 1 dari 2–3 jalan berikutnya; diagnosis menangkap `iconic=True` tiap hang. Sesudah (versi akhir `cdp.mjs`): `activity-interaksi` 3x 94/94 (644, 636, 636 dtk); `p6-4-files-interaksi.mjs` penuh 3x 32/32 (73, 66, 78 dtk; satu jalan lain gagal start Electron `halaman app://works tidak ditemukan`, diulang lulus 32/32); beban 3 Electron bersamaan (activity + 2x p6-4): 94/94, 32/32, 32/32 (631, 78, 83 dtk).

**Beda tersisa.** `activity-interaksi` tetap ~10,5 menit (satu screenshot ~5 dtk saat jendela tidak di depan; sebelumnya ~90 dtk hanya bila jendela kebetulan tidak terganggu). Itu kelambatan, bukan timeout; belum diperbaiki. Kegagalan start Electron sesekali di p6-4 (target kosong) terpisah dari T6.
