# Rencana: hemat token Claude di Orca

## Context
Pemilik merasa pemakaian token Claude di Orca lebih boros daripada di Claude Code desktop.

Audit transkrip 3 hari (`~/.claude/projects`: 49 sesi bot Orca, 10 sesi worker Orca, 22 sesi desktop) menemukan:
- **Tidak ada loop atau proses bocor.** Panggilan tool identik berulang hanya 0–6 per sesi. Semua sesi memakai cache 1 jam (`ephemeral_1h`, tanpa `5m`).
- **Per panggilan, Orca lebih hemat:**
  - konteks awal bot sekitar 40–60 ribu token, desktop sekitar 84 ribu;
  - cache read per panggilan 151 ribu di Orca, 263 ribu di desktop.
- **Plugin global berjalan.** Ponytail dan caveman aktif di semua sesi kerja Orca; yang tanpa penanda hanya sesi kecil penamaan chat dan baca memori. RTK aktif lewat hook global `rtk hook claude`.
- **Penyebab boros:**
  1. **Opus** di Planner dan Orchestrator. Satu sesi Planner (`a4125ce6`) menjalankan 253 panggilan Opus dengan konteks sampai 445 ribu token, termasuk kerja tangan di worktree (88 Bash, baca screenshot).
  2. **Koordinator Opus sering dibangunkan:**
     - 21 kali oleh mail atau event worker;
     - 13 kali oleh pengingat Orca "Item N is In progress but nothing is running", karena item papan tidak ditutup.
     Setiap bangun membaca ulang konteks 150–260 ribu token.
  3. **Paralel.** Bot dan beberapa worker berjalan bersamaan, sehingga kuota per jam cepat habis.
- `autoCompactWindow` sudah turun ke 200000 (PR #757).

## Keputusan pemilik (2026-11-26)
- Planner dan Orchestrator memakai **Sonnet 5.5 high**. Opus 5.5 medium hanya bila pemilik memilihnya di kotak chat, untuk memecah fase besar.
- Aturan hemat:
  - Planner tidak kerja tangan;
  - papan bersih;
  - hemat bangun-ulang.

## Langkah
### 1. Profil bot `~/.orca/bots/*` (main chat; cadangan ke scratchpad dulu)
- `works-orchestrator-2/MEMORY.md` dan `works-planner/MEMORY.md`: ganti baris `Model (2026-11-25)` menjadi `Model (2026-11-26): utama claude Sonnet 5.5 high; Opus 5.5 medium hanya bila pemilik memilihnya untuk memecah fase besar; …fallback tetap`.
- `works-orchestrator-backup/MEMORY.md`: fallback "Works Orchestrator (claude Opus 5.5 medium)" → "(claude Sonnet 5.5 high)".
- **Planner tidak kerja tangan:**
  - SOUL Planner, satu butir NEVER: `Run tests, builds, or Electron checks, or take verification screenshots in worktrees; delegate verification to a worker or Works Auditor.`;
  - MEMORY: penjelasannya. Membaca foto atau mockup dari pemilik tetap boleh.
- **Papan bersih** (MEMORY kedua Orchestrator):
  - setiap worker selesai atau berhenti, tutup itemnya dengan `orca bot item done` / `orca bot item cancel` (atau `orca bot item set` ke status yang benar);
  - jangan biarkan item In progress tanpa worker berjalan.
- **Hemat bangun-ulang:**
  - MEMORY kedua Orchestrator: spec worker meminta hanya `ask` (blocking untuk antigravity) dan `worker_done`, tanpa `task-update` atau `send` berkala; koordinator membaca hasil sekaligus dengan `worker-read` setelah `worker_done`;
  - baris spec worker ditambah aturan ini.
- SOUL tetap ≤ 200 kata dan NEVER utuh.

### 2. Repo: satu sesi worktree Sonnet medium, PR `chore-orca-hemat-token`
- `docs/design/orca-workflow.md` §2: model Orchestrator dan Planner = Sonnet 5.5 high (Opus atas pilihan pemilik), dan subbagian "Hemat token" berisi temuan audit dan tiga aturan.
- `docs/design/orca-bot-profiles.md` §2 dan §3: salin ulang SOUL Planner serta MEMORY Orchestrator, backup, dan Planner dari berkas live.
- Rencana → `docs/design/rencana-orca-hemat-token.md`, status → `docs/status/orca-hemat-token.md`. Berhenti di PR; merge dengan izin pemilik.

### 3. Pemilik (UI Orca)
- Kotak chat Works Orchestrator dan Works Planner: pilih **Sonnet 5.5, effort High**.
- Tutup item papan yang sudah selesai (Item 4, 5, 7, 8) atau minta Orchestrator menutupnya.

## Verifikasi
- `grep -c "Model (2026-11-26)"` = 1 di MEMORY Orchestrator dan Planner; `grep -c "Opus 5.5 medium)" works-orchestrator-backup/MEMORY.md` = 0.
- `grep -c "orca bot item done"` ≥ 1 di MEMORY kedua Orchestrator; `wc -w` SOUL Planner ≤ 200.
- Setelah satu Run berikutnya, jalankan ulang skrip audit token (`scratchpad/tok.py` dan `tok3.py`):
  - sesi bot memakai `claude-sonnet-5-5`;
  - tidak ada lagi giliran `[Orca: Item N is In progress but nothing is running`;
  - giliran orca-mail per sesi koordinator turun.

## Koreksi pemilik (2026-11-26)
Works Planner TETAP claude Opus 5.5 medium (bukan Sonnet 5.5 high seperti tertulis di atas). Hanya Works Orchestrator pindah ke Sonnet 5.5 high. Aturan "Planner tanpa kerja tangan" tetap berlaku. Langkah 3 (UI Orca): kotak chat Orchestrator = Sonnet 5.5 High; Planner tetap Opus 5.5 medium.
