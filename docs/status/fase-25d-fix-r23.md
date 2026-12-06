# Status: Perbaikan R-2 dan R-3 Fase 25d (skrip uji Electron)

- Status: selesai (sebelumnya: siap PR (menunggu CI `ci-ok` dan merge pemilik); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-12-01 (worker Orca Antigravity)
- Branch / worktree: `fix-25d-r23` di `D:\Works-AI-Agent\fix-25d-r23`
- Rujukan: `docs/status/audit-fase-25d.md` (temuan rendah R-2 dan R-3), persetujuan pemilik 2026-12-01 (item 48).

## Akar masalah dan perbaikan

### R-2 — `apps/desktop/test/25d-5b-picker-modal.mjs`
- **Akar masalah `UnknownVizError`:** `drive-picker.mjs` membuka modal dengan `show: false` lalu `window.once("ready-to-show", () => window.show())`. Skrip sebelumnya hanya menunggu `did-finish-load` dan langsung memanggil `win.webContents.capturePage()` satu kali tanpa memastikan jendela tampil, frame selesai dirender, atau menyediakan fallback saat Viz compositor GPU gagal sementara.
- **Perbaikan tangkapan layar:** sebelum menangkap, pastikan jendela tidak diminimalkan, tunggu `ready-to-show`/`show`, lalu tunggu dua `requestAnimationFrame`. Panggil `win.webContents.capturePage()` dengan hingga 4 percobaan + `webContents.invalidate()` antar percobaan; bila tetap gagal (`UnknownVizError` atau gambar kosong), jatuh ke fallback CDP `win.webContents.debugger` (`Page.captureScreenshot`, `fromSurface: true`) yang tetap hanya menangkap isi jendela tersebut (bukan layar desktop pengguna). Ditambah cek `isLoadingMainFrame()` sebelum menunggu `did-finish-load` dan polling deterministik setelah penutupan modal / `POST /result`.
- **Jalur keluaran:** sekarang dapat diatur lewat argumen posisi pertama setelah path skrip, `--out <dir>` / `--out=<dir>`, atau variabel lingkungan `WORKS_TEST_OUT`, dan `log.txt` di-reset di awal setiap jalan. Bawaan tetap `docs/status/komparasi/bukti/fase-25d-5b` agar konsisten dengan `25d-1-dropdown-interaksi.mjs` dan `25d-2-composer-interaksi.mjs` (yang default ke `fase-25d-1` / `fase-25d-2` bila argumen tidak diisi), sementara pemanggil uji/audit cukup mengoper jalur keluaran agar tidak menimpa folder bukti `fase-25d-5b`.

### R-3 — `apps/desktop/test/25d-1-dropdown-interaksi.mjs`, `apps/desktop/test/25d-2-composer-interaksi.mjs`, dan `apps/desktop/test/cdp.mjs`
- **Akar masalah `25d-1` (pengukuran lebar menu saat animasi):** `DropdownMenuContent` memakai animasi `animate-in zoom-in-95` (`scale(0.95)` → `scale(1)`). Skrip sebelumnya hanya menunggu `sleep(250)` lalu mengukur `getBoundingClientRect()`, sehingga saat CPU sibuk / start dingin lebar menu dan ukuran ikon SVG terbaca masih ter-scale (< 210 px / < 236 px / 13 px). Selain itu `pressEsc()` hanya memakai `sleep(180)` sehingga menu sebelumnya yang sedang `animate-out` bisa masih ada di DOM.
- **Akar masalah `25d-2` (gagal tersambung saat start dingin & transisi composer):** startup CDP hanya menunggu `listTargets()` lalu memanggil `connectPage()` sekali tanpa retry saat WebSocket debugger belum siap pada start dingin, dan pengukuran tinggi composer mengandalkan `sleep(260)` terhadap transisi `grid-template-rows` 180 ms.
- **Perbaikan di helper bersama `apps/desktop/test/cdp.mjs`:**
  - `waitForPage(port, opts)`: retry terukur (hingga 90 detik, jeda 300 ms) untuk `connectPage` + `Runtime.enable` + `Page.enable`, melempar galat jelas saat timeout.
  - `waitForStableBox(page, selector, opts)`: menunggu elemen muncul, seluruh animasi/transisi CSS berhingga (`iterations !== Infinity`) selesai, skala transform kembali ke identitas (bila diminta untuk dropdown/select), dan `width`/`height` identik selama dua `requestAnimationFrame` berturut-turut.
  - `killProcessTree(child)`: mematikan pohon proses Electron secara bersih di Windows (`taskkill /T /F`) agar tidak meninggalkan proses menggantung antar jalan.
- **Perubahan di kedua skrip:** keduanya memakai `waitForPage`, `waitForStableBox` sebelum mengukur menu/select/composer, `killProcessTree` di `finally`, dan `25d-1` menunggu `[role="menu"], [role="listbox"]` benar-benar hilang setelah `Escape`. Tidak ada kode aplikasi (`apps/ui/src`, `apps/desktop/src`, backend) yang diubah.

## Hasil verifikasi (3 jalan berturut-turut per skrip)

Seluruh jalan dijalankan berurutan (maksimal satu sesi Electron aktif), dengan `WORKS_DATA_DIR=<worktree>\.tmp-works-data`, `NO_PROXY=127.0.0.1,localhost`, dan keluaran diarahkan ke folder sementara (folder bukti `docs/status/komparasi/bukti/fase-25d-*` tidak tersentuh). Jalan 1 tiap skrip merupakan start dingin pertama di sesi ini.

| Skrip | Jalan 1 (start dingin) | Jalan 2 | Jalan 3 | Catatan |
|---|---|---|---|---|
| `apps/desktop/test/25d-5b-picker-modal.mjs` | 19/19 lulus, 0 gagal (5,5 dtk) | 19/19 lulus, 0 gagal (5,1 dtk) | 19/19 lulus, 0 gagal (5,9 dtk) | 6 PNG per jalan; menguji argumen posisi, `--out=`, dan `WORKS_TEST_OUT` |
| `apps/desktop/test/25d-1-dropdown-interaksi.mjs` | 23/23 lulus, 0 gagal (31,6 dtk) | 23/23 lulus, 0 gagal (28,4 dtk) | 23/23 lulus, 0 gagal (28,2 dtk) | 3 tema + 720×800 & 720×600 |
| `apps/desktop/test/25d-2-composer-interaksi.mjs` | 19/19 lulus, 0 gagal (23,1 dtk) | 19/19 lulus, 0 gagal (21,9 dtk) | 19/19 lulus, 0 gagal (22,5 dtk) | 3 tema + side chat + 720×800 & 720×600 |

- Unit test `@works/desktop` (`npm test -w @works/desktop`): 94/94 lulus.
- Sisa proses Electron setelah verifikasi: 0.
