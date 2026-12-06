# Audit setelan 8 bot Orca
- Status: selesai (sebelumnya: menunggu pemilik; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-24 (sesi chore-orca-bot-audit, Sonnet)
- Branch / worktree: claude/chore-orca-bot-audit-24d8e1 di D:\VSCode\Works-AI-Agent\.claude\worktrees\chore-orca-bot-audit-24d8e1
- Langkah terakhir selesai: SOUL (<=200 kata) + MEMORY `lanjut` live; doc disinkronkan; PR dibuka
- Langkah berikutnya: pemilik menjalankan checklist UI Orca di bawah, lalu merge PR
- Menunggu: keputusan pemilik (checklist UI + merge PR)
- Rencana disetujui: docs/design/rencana-orca-bot-audit.md
- Bahan: docs/design/audit-orca-bots-2026-11-24.md
- Aturan khusus alur: jangan edit AGENTS.md/CLAUDE.md/bot.json bot; berhenti di PR, jangan merge.

## Checklist pemilik (UI Orca)
- [ ] Lepas skill `supabase` + `supabase-postgres-best-practices` dari 8 bot
- [ ] Matikan pewarisan `cloudflare-api`/`MCP_DOCKER`/`9remote` untuk bot claude
- [ ] Ganti agent Auditor/Backend/Debugger ke claude
- [ ] Ganti avatar Works UI (bentrok `mascot:L2` dengan Planner)
- [ ] Izinkan hapus folder kosong `%APPDATA%\orca\bot-linked-skills\6fcc055e-d2f7-44fd-a8d4-c9f180cd0663`
- [ ] Orca Settings → Git: matikan `branchPrefix: git-username` dan `autoRenameBranchFromWork` (cabang harus `fase-N-M-slug`/`fix-<slug>`)
- [ ] Pasang plugin `securitymaxxing`, `a11y-enforcer`, `vectorlab-ux-skills` di Claude Code CLI (gerbang §0.7 bot claude)
- [ ] Matikan `workspaceCleanupPolicy` (merged, orchestrationWorkers); pembersihan oleh Works Ops
- [ ] Hapus rrule `FREQ=DAILY;BYHOUR=0;BYMINUTE=0` dari automasi "Works Ops CI Failed Alert"
- [ ] Cek di UI: Permissions (Planner = Accept edits; Auditor/Ops = Ask for approval), Stale after, Who can ask, Notifications. Skill `supabase` global: lepas tautan per bot, jangan hapus folder `~/.claude/skills`
