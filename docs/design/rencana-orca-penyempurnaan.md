# Rencana penyempurnaan setelan Orca + profil 8 bot (berbasis audit live CLI)

## Context
PR #744 (audit pertama) sudah di-merge, tapi isinya berasal dari dokumen dan berkas bot, bukan dari Orca langsung. Pemilik minta audit baca-saja ke CLI `orca` (1.4.272) + `%USERPROFILE%\.orca\` + store Orca (`%APPDATA%\orca`, dibaca `mode=ro`), lalu rencana penyempurnaan yang akurat.
Selain itu ada dua karya lama yang dibuat sebelum #744 dan sekarang bertentangan dengan main: PR #742 (`chore-orca-prestage-brief`, menghidupkan lagi `HANDOFF.md`) dan rencana terbuka `chore-orca-slimming-skill-policy` (masih 7 bot, nested depth 2).
Hasil yang dituju: satu rencana tunggal yang menggantikan keduanya, cocok dengan keadaan nyata Orca.

## Snapshot audit live (2026-11-24, baca-saja)
Perintah: `orca status|account list|skills installed|repo list|project setups|worktree list|ps|workspace cleanup preview|report|agent installed|list|hooks status|automations list|orchestration run-list|worker-list|inbox|computer capabilities|tab profile list|extension list|artifacts list|plugin list|catalog list|bot list|tools`, ditambah `profile-state.db` domain `settings`/`automations`/`repos`. Keluaran mentah ada di scratchpad `...\scratchpad\orca-audit\`.

**Kuota/vendor (menentukan routing):** Claude **Pro** (sesi 29%, mingguan 4%). Antigravity mingguan **51%**. Codex **Free**. Gemini CLI **belum login**. OpenCode/Kimi/Grok/Cursor tidak aktif. Agent terpasang: claude (default), codex, opencode, gemini, antigravity, hermes, copilot.
→ Tabel tier di `orca-workflow.md` (Gemini Flash, Codex High sebagai cadangan) tidak realistis. Yang benar-benar bisa dipakai hanya Claude Pro + Antigravity, dengan Codex Free untuk tugas ringan.

**Setelan global (`settings`):**
| Kunci | Nilai | Status |
|---|---|---|
| `branchPrefix` / `autoRenameBranchFromWork` | `git-username` / `true` | Salah: bentrok dengan `fase-N-M-slug`/`fix-<slug>` |
| `sourceControlAi.actions.branchName` | AI aktif | Salah: ikut menamai cabang |
| `refreshLocalBaseRefOnWorktreeCreate` | `false` | Salah: worktree bisa dicabang dari `main` lokal yang basi |
| `workspaceDir` + `nestWorkspaces` | `D:\` + `true` → `D:\Works-AI-Agent\<slug>` | Dipakai (keputusan); dokumen harus disesuaikan |
| `workspaceCleanupPolicy` | `merged`+`orchestrationWorkers` ON, `keepWhen: any-local-files` | Longgar terhadap aturan 4 syarat |
| `orchestrationCoordinatorApprovalsEnabled` | `true` | Matikan (keputusan) |
| `nestedWorkerMaxDepth` | `1` | Benar (rencana slimming yang menyebut 2 sudah basi) |
| `orchestrationWorkerAutoReleaseEnabled` | `true` | Benar, asal worker commit/push/`worker_done` dulu |
| `agentPermissionDefault` / `nativeChatPermissionMode` | `full-access`, tanpa override | Perlu cek per bot di UI (Auditor/Ops = Ask, Planner = Accept edits) |
| `nativeChatSessionOptions` | claude `sonnet-5-5` effort medium; antigravity `gemini-pro-orchestrator-neon` | Benar |
| `alwaysForceDelete*`, `skipDeleteWorktreeConfirm` | `false` | Benar |
| `telemetry.optedIn` | `true` | Pilihan pemilik (tidak diubah) |

**Bot:** semua 8 aktif dan tertaut GitHub. Agent saat ini: **claude** = Orchestrator, Planner; **antigravity** = 6 bot lainnya. Keputusan #744 (Auditor/Backend/Debugger → claude) **belum diterapkan**. Orchestrator + Planner mewarisi `cloudflare-api`, `MCP_DOCKER`, `9remote` (dua terakhir gagal konek). Bot antigravity tidak mewarisi MCP apa pun, jadi `zvec_grep` tidak tersedia di sana. Tautan skill `supabase*` masih **16** (8 bot × 2). Folder orphan `bot-linked-skills\6fcc055e…` masih ada. SOUL ≤ 200 kata dan baris `lanjut` sudah ada di semua bot.

**Skill:** `skills installed` = 212 selector (banyak duplikat lintas sumber: `~/.claude/skills`, `~/.agents/skills` (34 global), plugin). Claude Code CLI hanya memasang plugin `ponytail` + `caveman`. Akibatnya `securitymaxxing`, `a11y-enforcer`, `vectorlab-ux-skills` adalah "skill hantu" untuk bot. `code-review` adalah skill bawaan Claude Code, jadi tersedia di bot `claude`.

**Lain-lain:**
- Automasi: "CI Failed Alert" sudah tanpa rrule (sudah diperbaiki). "Daily Hygiene" jam 09.00 dengan precheck: benar.
- Hook agent: terpasang (claude).
- Plugin: hanya tema bawaan.
- Profil browser: hanya default. Artefak: 0. Run orchestration: 1 percobaan (worker di `D:/Works-AI-Agent/cek-3-pr-merge`, membuktikan lokasi worktree).
- Worktree: **21**. Semua `keep` di preview (rata-rata `no-rule-matched`); sekitar 9 GB di worktree lama `.claude/worktrees/*` dan `Works-AI-Agent-Uji/*`.
- Computer-use Windows: `input.background=false`, `menus/dialogs=false`. Klaim "uji Electron tanpa mencuri fokus" di SOUL/MEMORY Works UI tidak didukung provider.

## Keputusan pemilik (2026-11-24)
1. PR #742 + rencana slimming **digabung** ke rencana ini. #742 ditutup tanpa merge, cabang disisakan.
2. Lokasi worktree **ikut Orca** (`D:\Works-AI-Agent\<slug>`). `CLAUDE.md` dan dokumen Orca disesuaikan.
3. `Let coordinators approve worker permission prompts` → **OFF**.
4. Pemangkasan profil **ringan** (sekitar −30%): buang duplikasi dengan `AGENTS.md`/`CLAUDE.md` dan rujukan skill hantu; semua larangan dan gerbang tetap.
Keputusan #744 tetap berlaku: Auditor/Backend/Debugger → claude; dokumen ikut live.

## Rencana

### A. Setelan UI Orca (pemilik; agent tidak mengubah store Orca)
Urutan:
1. Settings → Git: `branchPrefix` → none; `autoRenameBranchFromWork` OFF; Source control AI → matikan aksi `branchName`; `refreshLocalBaseRefOnWorktreeCreate` ON.
2. Settings → Workspace cleanup: matikan `merged` dan `orchestrationWorkers` (pembersihan oleh Works Ops dengan 4 syarat). `automationRuns` boleh tetap ON.
3. Settings → Orchestration: `Let coordinators approve worker permission prompts` OFF.
4. Per bot → Agent and model: Auditor, Backend, Debugger → `claude` (Sonnet 5.5; effort high untuk Debugger dan Backend).
5. Per bot → Permissions: Planner `Accept edits`; Auditor dan Ops `Ask for approval`; sisanya `Full access`. Cek juga Stale after, Who can ask (`Only you`), dan Notifications sesuai matriks §2 `orca-bot-profiles.md`.
6. Per bot → Skills: lepas `supabase`, `supabase-postgres-best-practices`. Opsional: lepas `megacave`, `ultracave`, `caveman-setup/manage/stats/help/discover/learn/optimize/evidence-review`, `ponytail-gain/help`.
7. Per bot claude → Tools: matikan pewarisan `cloudflare-api`, `MCP_DOCKER`, `9remote`. Pertahankan `github` + `zvec_grep`.
8. Claude Code CLI: `claude plugin install` untuk `securitymaxxing`, `a11y-enforcer`, `vectorlab-ux-skills` (agar gerbang §0.7 nyata di bot claude). Kalau tidak dipasang, dokumen menandainya "manual".
9. Ganti avatar Works UI (bentrok `mascot:L2` dengan Planner). Izinkan penghapusan folder `bot-linked-skills\6fcc055e…`.

### B. Dokumen repo: satu worktree `chore-orca-penyempurnaan` (Sonnet medium), satu PR
1. Commit pertama: salin rencana ini ke `docs/design/rencana-orca-penyempurnaan.md` dan snapshot audit ke `docs/design/audit-orca-live-2026-11-24.md`. Buat `docs/status/orca-penyempurnaan.md`.
2. `docs/design/orca-workflow.md`:
   - tabel tier vendor diganti versi nyata (Claude Pro + Antigravity; Codex Free ringan; Gemini/OpenCode "belum aktif");
   - lokasi worktree `D:\Works-AI-Agent\<slug>`;
   - aturan nama cabang (setelan A1);
   - koreksi bot-ke-bot: `orca orchestration send --to <orca_session_id>` (temuan slimming §2.4A, verifikasi dulu dengan `orca skills get orca-cli`);
   - `--spec-file` wajib merujuk blok peran di `orca-bot-profiles.md` (inti #742 yang masih berlaku, tanpa `HANDOFF.md`);
   - Opsi B pre-stage Planner (`run-create`/`task-create` tanpa `worker-start`, resume lewat `docs/status` + `lanjut`);
   - catat setelan A2/A3 dan `nestedWorkerMaxDepth=1`.
3. `docs/design/orca-bot-profiles.md`:
   - matriks §2 diperbarui (agent, permission, skill tertaut, tool, skill hantu);
   - §3 disalin dari live sesudah langkah C;
   - tambah matriks kebijakan skill per bot (adaptasi tabel slimming §3.1: Pakai / Terbatas / Dilarang, tanpa `supabase*`).
4. `CLAUDE.md`: lokasi worktree Orca. `AGENTS.md`: tambah invariant penting yang hilang untuk Codex (`WORKS_DATA_DIR`+`NO_PROXY`, larangan `works.db`, `D:\Git\bin\bash.exe`, `graphify --graph`, `pull --ff-only`, `ci-ok`) sebagai satu blok ringkas, karena Codex hanya membaca `AGENTS.md`. `GEMINI.md:6`: `bash scripts/...` → `D:\Git\bin\bash.exe scripts/status-kerja.sh`.
5. Tutup PR #742 dengan komentar "digantikan oleh PR ini". Cabang `chore-orca-slimming-skill-policy`: tandai status `digantikan`; cabang tidak dihapus.
6. Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, push, buka PR, berhenti (PR dokumen menunggu OK pemilik).

### C. Berkas bot `%USERPROFILE%\.orca\bots\*` (dalam sesi yang sama, sebelum B3)
- Pangkas ringan SOUL/MEMORY (target sekitar −30%): hapus kalimat yang mengulang `AGENTS.md`/`CLAUDE.md`, rujukan skill hantu, dan klaim "tanpa mencuri fokus" (`orca computer` di Windows tidak bisa input latar belakang).
- Pertahankan semua butir NEVER, isolasi DB, gerbang uji, aturan Electron maksimal 3, dan baris `lanjut`.
- Tambah ke MEMORY satu baris kebijakan skill per bot (dari matriks B3), bertanggal.
- Larangan: jangan sentuh `AGENTS.md`/`CLAUDE.md`/`bot.json` bot (dikelola Orca). Hapus baris MEMORY hanya lewat `orca bot memory forget --fact "…"`.

### D. Kebersihan worktree (Works Ops, setelah PR B di-merge)
- `orca workspace cleanup preview` + `git worktree list` + `gh pr list`. Laporkan worktree yang lolos 4 syarat (target sekitar 9 GB).
- Hapus hanya dengan izin pemilik, `git worktree remove` tanpa `--force`. Ini termasuk worktree `audit-bot-workflow-settings-985ba2` dan `chore-orca-bot-audit-24d8e1`.

## Verifikasi
- Setelah A:
  - `orca bot list --json` menunjukkan agent claude untuk Auditor/Backend/Debugger;
  - `orca bot tools --bot <claude-bot> --json` tanpa `cloudflare-api`;
  - `ls %APPDATA%\orca\bot-linked-skills\*\skills | grep -c supabase` = 0;
  - `profile-state.db` (`mode=ro`): `branchPrefix` none, `autoRenameBranchFromWork` false, `refreshLocalBaseRefOnWorktreeCreate` true, `orchestrationCoordinatorApprovalsEnabled` false, cleanup `merged` false.
- Uji asap: `orca worktree create` dengan nama `fase-0-0-uji-nama` → cabang tepat bernama `fase-0-0-uji-nama` dari `origin/main` terbaru; lalu `orca worktree rm` (tanpa `--force`).
- Setelah C: `wc -w` SOUL ≤ 200 dan turun sekitar 30% dari baseline; `grep -c lanjut` = 1 per MEMORY; grep NEVER-invariant (TaskuBuddy, `works.db`, `actions-runner`, `git add -A`, force push) masih ada di 8 SOUL.
- PR B: `test_docs_sync` tidak perlu (tidak menyentuh `services/agent/docs`). Kalau `AGENTS.md` berubah, cek `ci-ok` bila CI jalan. Setelah merge: `git -C D:/VSCode/Works-AI-Agent pull --ff-only`.
- Uji `lanjut`: New Chat Works Orchestrator (backup) → `lanjut` → ringkasan 3–5 baris.
