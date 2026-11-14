# p11-2i-folder-terminal

- **Judul:** 14b 11.2i Tombol folder dan terminal selalu aktif
- **Branch:** `fase-14b-p11-2i-folder-terminal`
- **Model / effort:** claude-sonnet-5-5 / high (IPC desktop)
- **Batch:** P11 11.2 gelombang 3 ([rencana-p11-2-perbaikan.md](../../design/rencana-p11-2-perbaikan.md))

## Brief

Masukan pemilik (foto 9, 10): tombol Folder dan Terminal di toolbar chat sekarang nonaktif tanpa folder kerja dan bertooltip "Choose a work folder". Keputusan pemilik:
- **P6:** tanpa environment, tombol tetap aktif. Folder membuka File Explorer, Terminal membuka PowerShell, keduanya di **folder home pengguna**. Folder home ditentukan **proses utama**, bukan renderer.
- **P7:** "environment" = folder kerja percakapan; bila kosong, folder izin pertama. Ini aturan `get_work_folder` yang berlaku sekarang. Dengan environment, tombol membuka folder itu atau PowerShell yang sudah `cd` ke folder itu.

Akar dan IPC (laporan 11.2a §6):
- `apps/ui/src/components/chat-toolbar-actions.tsx:49-83`: `canOpen = bridge && folder`. Landing tidak punya `conversationId`, jadi query folder tidak jalan.
- `apps/desktop/src/path-ipc.mjs`:
  - `desktop:open-folder(which)` (`"logs"`, `"data"`, atau jalur absolut → `validatePath` → `shell.openPath`);
  - `desktop:open-terminal(path)` (PowerShell `Set-Location -LiteralPath $env:WORKS_CWD`, `shell: false`).

  Keduanya `assertTrusted`. Argumen kosong berakhir dengan galat.

Kerjakan:
1. IPC:
   - `openFolder`/`openTerminal` menerima `undefined` (atau nilai khusus tetap, mis. `"home"`). Proses utama memakai `app.getPath("home")`.
   - Jalur dari renderer tetap lewat `validatePath`.
   - Tidak ada argumen bebas lain.
   - Tes di `path-ipc.test`/`units.test.mjs`: home, jalur valid, jalur tidak valid ditolak, renderer tidak tepercaya ditolak.
2. `preload.cjs`: tanda tangan API mengikuti, dengan tipe UI.
3. `chat-toolbar-actions.tsx`:
   - tombol selalu aktif saat `bridge` ada;
   - folder dari percakapan bila ada (P7), selain itu titik awal home;
   - tooltip "Open work folder"/"Open terminal" (mockup `.tb`), atau "Open home folder"/"Open terminal in home" bila tanpa environment. Teks tooltip tanpa environment adalah **pilihan visual**: usulkan, lalu tanya main chat sebelum dipakai;
   - hapus `bot.tbNoFolder` bila tidak terpakai.

   Di web/remote tanpa `bridge`, perilaku tetap seperti sekarang.
4. Uji:
   - vitest;
   - unit desktop;
   - Electron nyata: landing (tanpa percakapan), percakapan tanpa folder, dan percakapan dengan folder. Buktikan jalur yang dibuka, mis. dengan mencatat argumen `shell.openPath`/`spawn` lewat stub tes, tanpa benar-benar membuka banyak jendela Explorer;
   - PNG toolbar terang+gelap.
5. Catatan keamanan di PR: tombol hanya membuka Explorer/PowerShell milik pengguna di folder yang dipilih proses utama atau yang sudah tervalidasi. Tidak ada akses baru untuk agen.
6. Laporan `docs/status/uji-14b/p11-2i/laporan.md`, PR, lapor. **Jangan merge.**

Batas: `chat-toolbar-actions.tsx`, `path-ipc.mjs`, `main.mjs` (hanya handler IPC), `preload.cjs`, tipe bridge UI, `i18n.tsx` (kunci tooltip), tesnya.

PR 483 (11.2c) juga mengubah `main.mjs` di `configureSession`. Bila 483 sudah merge, rebase ke `origin/main` sebelum membuka PR. Bila belum, pastikan perubahanmu di bagian lain berkas.

Baca:
- `CLAUDE.md`;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-p11-2-perbaikan.md`;
- laporan `docs/status/uji-14b/p11-2a/laporan.md` §6;
- `docs/design/foto-11-2-pemilik/masukan.md` (foto 9, 10).

Aturan:
- Keamanan IPC: tanpa argumen bebas, `assertTrusted` tetap, `validatePath` tetap. Bila ada keputusan keamanan baru, berhenti dan tanya.
- DB nyata tidak disentuh.
- Aturan giliran:
  - jangan akhiri giliran saat tugas latar berjalan;
  - commit + push tiap kemajuan, lalu periksa commit ada di remote;
  - akhiri dengan laporan akhir atau laporan hambatan.
- Tes yang gagal: jalankan baseline di `origin/main` dulu. Assert tidak dilonggarkan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

**Titik berhenti:** PR terbuka.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit, gerbang akhir P11. Masukan pemilik dari demo 11.2 (2026-11-14) diaudit di 11.2a; keputusan P1–P7 ada di `docs/design/rencana-p11-2-perbaikan.md`. Gelombang 1 dan 2 sudah atau hampir merge. Ini sub-phase terakhir sebelum demo ulang 11.2 dan laporan 11.3. Main chat (Opus) memeriksa dan merge. Balas bahasa Indonesia, ringkas.
