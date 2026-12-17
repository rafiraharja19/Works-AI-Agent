# Fase 34.15 (bagian B) — Hasil uji live terminal tertanam (langkah 8–13)

Uji dijalankan oleh worker Orca untuk pemilik pada Works 1.13.1 (dasar `main` 1c0189e2). Skrip: `apps/desktop/test/fase-34-15-uji-live-b.mjs`. Foto dan `hasil.json`: `docs/design/screenshots/fase-34-15-uji-live/b/`.

## Cara uji
- Electron dev dijalankan dari worktree dengan `WORKS_DATA_DIR` terisolasi (data seed UI), `NO_PROXY=127.0.0.1,localhost`, tanpa `WORKS_TEST_*`. `%APPDATA%\Works\works.db` tidak disentuh. Kunci Gemini tidak diperlukan untuk kategori ini.
- Rahasia palsu disuntik ke lingkungan Electron: `DATABASE_URL=postgres://u:p@h/db`, `GITHUB_TOKEN=ghp_FAKE…`, `ANTHROPIC_API_KEY=sk-ant-FAKE`, `MY_SECRET_KEY_2=fake2`, `SQLITE_URL=sqlite:///x.db`.
- Folder kerja uji: folder sementara berisi `a.txt`, `b.txt` dan repo git kecil, dipasang ke percakapan lewat `PUT /api/conversations/{id}/work-folder`.
- Slot Electron (maks 2) diambil lewat `mkdir` atomik dan dilepas setelah tiap run.
- Run akhir memakai UI dengan perbaikan PR #1013 (lihat temuan 1). Hasil: **28/30 centang OK**; dua yang gagal adalah temuan 2 dan 3.

## Hasil per langkah

| Langkah | Hasil | Catatan |
|---|---|---|
| 8 PowerShell dari menu `+`: terbuka dan berjalan | ✅ | Menu Create tab menampilkan pwsh, git-bash, cmd, wsl. |
| 8 `pwd` = folder kerja | ✅ | `C:\Users\user\AppData\Local\Temp\orch\uji-b\kerja`. Syarat: percakapan harus terbuka (lihat catatan cwd). |
| 8 `WORKS_DATA_DIR` dan `ANTHROPIC_API_KEY` kosong | ✅ | `wd=[];ak=[]`. |
| G-7 PowerShell: `DATABASE_URL` (berkredensial), `GITHUB_TOKEN`, `MY_SECRET_KEY_2` tak terlihat; `SQLITE_URL` tanpa kredensial tetap ada | ✅ | `db=[];gh=[];sec=[];sq=[sqlite:///x.db]`. |
| 9 Command Prompt: terbuka, input diterima, cwd = folder kerja, G-7 | ✅ | Foto `09-cmd.png`. |
| 9 Git Bash (`D:/Git/bin/bash.exe`): terbuka, cwd = folder kerja, G-7 | ✅ | cwd `/tmp/orch/uji-b/kerja` (Git Bash memetakan Temp ke `/tmp`); `leak=0;db=[];gh=[]`. |
| 9 WSL | perlu pemilik | Entri ada di menu, tetapi mesin ini tidak punya distribusi. Pane menampilkan: "Windows Subsystem for Linux has no installed distributions." Tidak bisa diuji lebih jauh. |
| 9 hanya satu terminal terlihat setelah pindah antar tab terminal | ✅ (setelah PR #1013) | Tanpa perbaikan ❌, lihat temuan 1. |
| 10 tutup tab: shell anak berhenti, tanpa proses sisa | ✅ | Setelah tab pwsh dan cmd ditutup, proses kembali ke baseline. Sisa `conhost.exe` hanya muncul dari shell yang berakhir sendiri (temuan 3). |
| 11 reload: tab terminal tetap ada tetapi dormant, tulisan "Session ended · Click to start …", tidak ada sesi jalan sendiri | ✅ | Foto `11-dormant-setelah-reload.png`. |
| 12 terminal ke-7 ditolak (maks 6 PTY) | ✅ | Pesan persis: `Terminal limit reached (6 sessions).` Tepat 6 `cmd.exe`. |
| 13 agen CLI dari menu "Agent (terminal)": sesi mulai tanpa prompt berbayar, TUI tampil, chip status tampil, tutup bersih | ✅ (setelah PR #1013) | Dicoba dengan `claude`. Tidak ada prompt dikirim. Chip: `unknown / Terminal agent status: Unknown`. Berkas `--settings` sementara ada 1 selama sesi dan terhapus setelah ditutup. |

Catatan cwd: terminal memakai folder kerja percakapan yang sedang terbuka (`LiveTerminal` memakai `workFolder(conversationId)`), bukan folder milik tab. Tanpa percakapan terbuka (`#/chat`) cwd jatuh ke folder home. Ini perilaku yang ada, bukan temuan baru.

## Temuan

### 1. ❌ Terminal lama menumpuk saat pindah tab terminal (UI) — diperbaiki di PR #1013
- Gejala: membuka atau berpindah ke tab terminal kedua membiarkan xterm tab lama di panel yang sama (dua elemen `.xterm`). Input masuk ke terminal lama, dan terminal baru (misal TUI agen) terdorong keluar dari viewport. Foto: `bug-09-tab-bertumpuk-sebelum-fix.png`, `bug-13-agent-tui-tertutup-sebelum-fix.png`.
- Akar: `WorkspaceTabViewport` merender `<TerminalTabPane tab={tab} />` tanpa `key`, sehingga host DOM dipakai ulang, sedangkan `attachTerminal` (`apps/ui/src/lib/terminal/session.ts`) hanya menambahkan `term.element` dan tidak pernah melepas yang lama. Uji interaksi 34.5 hanya memakai satu tab terminal sehingga tidak tertangkap.
- Perbaikan: `key={tab.id}` ditambahkan, dengan tes `workspace-tab-viewport-terminal-switch.test.tsx` (gagal tanpa perbaikan, lulus dengan perbaikan). PR #1013, cabang `fix-terminal-tab-switch`.

### 2. ⚠ Keamanan (rendah–sedang): variabel hook agen terlihat di semua shell
- Setiap shell PTY (PowerShell, cmd, Git Bash), bukan hanya tab agen, melihat `WORKS_PANE_KEY`, `WORKS_AGENT_HOOK_PORT`, `WORKS_AGENT_HOOK_TOKEN`.
- Akar: `agentHooks.attach()` menyuntikkan variabel itu setelah `sanitizeEnv` (`apps/desktop/src/terminal-pty.mjs`), jadi filter prefiks `WORKS_` terlewati. `WORKS_DATA_DIR` tetap kosong, jadi syarat langkah 8 terpenuhi.
- Dampak: proses apa pun di terminal dapat mengirim status agen palsu ke server hook lokal memakai token tersebut. Mungkin disengaja, tetapi kalimat G-7 ("tidak ada WORKS_ terlihat") tidak terpenuhi. Mohon keputusan pemilik: suntikkan hanya ke tab agen. Tidak diperbaiki di sini karena menyangkut keputusan desain.

### 3. ❌ (rendah) Satu `conhost.exe` tersisa setiap shell yang berakhir sendiri
- Terlihat pada WSL tanpa distribusi (proses langsung keluar): setelah tab ditutup tetap ada `conhost.exe` anak proses Electron sampai aplikasi ditutup.
- Direproduksi di luar Works dengan node-pty polos: `pty.spawn("cmd.exe", ["/c","exit"])` dan `wsl.exe` keduanya meninggalkan `conhost.exe` setelah keluar. Memanggil `term.kill()` sesudahnya tidak membebaskannya (`conpty_console_list_agent.js: Error: AttachConsole failed`). Akar ada di node-pty ConPTY, bukan di logika tutup tab Works; shell yang ditutup lewat tab (pwsh, cmd, bash) tidak meninggalkan sisa.
- Tidak diperbaiki: perlu pembaruan node-pty atau mematikan `conhost` per PID, lebih dari perbaikan kecil. Skrip memasukkan sisa ini ke baseline agar langkah 10–13 tetap bermakna (centang `9h` sengaja dibiarkan gagal sebagai bukti).

## Kejadian di luar uji
Saat menyiapkan worktree, `npm ci` mengikuti junction `node_modules` ke checkout utama `D:\VSCode\Works-AI-Agent` dan mengosongkannya. Sudah dipulihkan dengan `npm ci` di checkout utama (lockfile dan HEAD sama) ditambah skrip pasca-pasang (electron, esbuild, node-pty); kini 639 modul dan `electron.exe` ada. Dev Works pemilik (PID 25060) mungkin sempat terganggu selama folder kosong. Perubahan ` M .gitattributes` dan `docs/Profil Bot/` di checkout utama sudah ada sebelumnya dan bukan dari sini.
