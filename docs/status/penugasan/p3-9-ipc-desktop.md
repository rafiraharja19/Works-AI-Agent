# P3.9 IPC desktop + PathPicker

- Nama sesi: `p3-9-ipc-desktop`
- Id sesi: `local_50f2ea11-6e69-48b8-b219-6fbb186a7d9a`
- Dimulai: 2026-11-07T23:42:28.291Z
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/fase-14b-p3-9-ipc-desktop-46b64d`
- PR: [#315](https://github.com/rafiraharja19/Works-AI-Agent/pull/315) (MERGED)
- Aktivitas terakhir: 2026-11-07T23:57:34.702Z
- Diarsipkan: tidak

## Brief

Sub-phase **3.9 — IPC desktop: folder, terminal, pilih folder, PathPicker** (spesifikasi: `docs/design/rencana-perbaikan-pasca-audit-14b.md` §3.9 + amandemen A4).

**Berkas:** `apps/desktop` main + preload, tipe di `apps/ui`, `apps/ui/src/components/ui/path-picker.tsx` (baru), tes desktop (`units.test.mjs` / skrip Electron).

**Logika:**
- `openFolder(path)`: `shell.openPath(path)`. Path harus folder yang ada; selain itu galat.
- `openTerminal(path)`: `spawn("powershell.exe", ["-NoExit", "-Command", "Set-Location -LiteralPath $env:WORKS_CWD"], {cwd: path, env: {...process.env, WORKS_CWD: path}, detached: true, shell: false})`. Path **tidak pernah** diinterpolasi ke string perintah.
- `pickFolder(defaultPath)` / `pickFile(...)`: `dialog.showOpenDialog` dengan opsi terbatas (bukan argumen bebas dari renderer; mis. hanya `openDirectory`/`openFile` + filter dari daftar tetap). Yang dikembalikan hanya jalur yang dipilih pengguna. Hasil folder dikirim ke `PUT work-folder`; backend yang memvalidasi.
- Validasi argumen IPC di main process (tipe string, absolut, ada), bukan hanya di renderer.
- `PathPicker`: input + tombol "Browse…" yang memakai `pickFolder`/`pickFile`; cadangan input teks biasa di web/remote (tanpa IPC). Gaya ikut token/komponen yang ada (input 8px radius, hairline).

**Selesai bila:**
- uji Electron membuka ketiganya pada folder sementara (terminal diverifikasi lewat proses anak, lalu ditutup);
- tes path dengan `'`, `;`, `$`, `&`, spasi tidak bisa menjalankan perintah lain;
- tes unit PathPicker (mode desktop dan cadangan web);
- **tinjauan keamanan IPC** ditulis di badan PR (permukaan IPC baru, argumen yang diterima, validasi, risiko yang tersisa).

**Titik berhenti:** risiko keamanan di luar A4, atau perlu argumen IPC bebas → berhenti, tanya main chat. Keputusan visual yang tidak diatur mockup → tanya main chat.

**Aturan:**
- `git fetch origin`; branch worktree ini dari `origin/main`. `WORKS_DATA_DIR` sementara, jangan DB nyata.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.
- PR ke `main`; badan PR bagian **Status** (uji + angka, bukti, beda tersisa, berkas di luar brief) dan **Tinjauan keamanan IPC**.
- **Jangan** ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Jangan merge sendiri, jangan pantau CI dengan loop. Lapor setelah push. Konflik: merge `origin/main` biasa.
- Jangan push ke main; jangan sentuh `D:\VSCode\TaskuBuddyWebDevelopment`; jangan pakai Supabase MCP.

## Latar (background)

Proyek Works (Electron + React + FastAPI + SQLite) di D:\VSCode\Works-AI-Agent. Fase 14b, rencana perbaikan pasca-audit (docs/design/rencana-perbaikan-pasca-audit-14b.md) dengan amandemen A4, gelombang 3 batch 3B. Keputusan pemilik K6/K12: tombol Folder di toolbar membuka File Explorer, tombol terminal membuka terminal di folder kerja; folder kerja per percakapan sudah ada (3.1, `PUT work-folder` di backend memvalidasi). Pemilik boleh memilih folder di semua drive lokal. A4: 3.9 sekaligus PathPicker 14b.14a. Mockup/lembar spesifikasi: docs/design/mockup-14b.html, docs/design/mockup-14b-spec/. Ini sub-phase keamanan: argumen IPC terbatas, tanpa interpolasi string perintah. Main chat (Opus) mengorkestrasi dan merge. Jawab dalam Bahasa Indonesia.
