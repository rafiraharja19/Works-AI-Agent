# Audit live Orca 1.4.272 (2026-11-24, baca-saja)

Bahan [rencana-orca-penyempurnaan.md](rencana-orca-penyempurnaan.md). Sumber: CLI `orca`, `%USERPROFILE%\.orca\`, dan store Orca (`mode=ro`). Tidak ada setelan yang diubah saat audit.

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
