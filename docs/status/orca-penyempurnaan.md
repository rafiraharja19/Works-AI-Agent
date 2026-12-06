# Orca penyempurnaan: dokumen repo + profil 8 bot
- Status: selesai (sebelumnya: menunggu pemilik; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-24 (sesi worktree, Sonnet 5.5)
- Branch / worktree: claude/chore-orca-penyempurnaan-902884 di D:\VSCode\Works-AI-Agent\.claude\worktrees\chore-orca-penyempurnaan-902884
- Langkah terakhir selesai: bagian C (SOUL/MEMORY 8 bot dipangkas, di luar git) dan bagian B (workflow, profil, CLAUDE/AGENTS/GEMINI) di PR ini
- Langkah berikutnya: pemilik menutup PR #742 dan memberi izin merge PR #745; bagian D (Works Ops) setelah merge
- Menunggu: pemilik (tutup PR #742, izin merge PR #745, bagian D)
- Rencana disetujui: docs/design/rencana-orca-penyempurnaan.md
- Bahan: docs/design/audit-orca-live-2026-11-24.md

## Catatan
- Pemilik 2026-11-24: PR #742 dan rencana slimming digabung ke sini; worktree ikut Orca (`D:\Works-AI-Agent\<slug>`); toggle izin koordinator OFF; pangkas profil ringan sekitar 30%.
- Hasil C: 16 berkas bot di `%USERPROFILE%\.orca\bots\*` turun dari 3.593 ke 2.716 kata (-24%, bukan -30%: baseline sudah ringkas dan semua NEVER, isolasi DB, gerbang uji, Electron maks 3, dan baris `lanjut` dipertahankan). SOUL 111-173 kata. Baris MEMORY tidak ada yang dihapus; teks diganti di tempat. Salinan ada di `docs/design/orca-bot-profiles.md` §3.
- Sintaks bot-ke-bot diverifikasi: `orca orchestration send --to orca_session_id:<chat id> --type handoff --subject ... --body-file ...` (bukan `--to <orca_session_id>` polos). Pre-stage tanpa `HANDOFF.md`.
- Klaim "uji Electron tanpa mencuri fokus" dihapus dari UI MEMORY dan diganti catatan `input.background=false`. Rujukan skill hantu diganti "bila terpasang; bila tidak, checklist manual".
- Checklist pemilik (bukan tugas sesi ini): A1-A9 (rencana bagian A), tutup PR #742 dengan komentar "digantikan oleh PR ini" (cabang `chore-orca-slimming-skill-policy` ditandai `digantikan`, tidak dihapus), D (hapus worktree via Works Ops dengan 4 syarat, termasuk `audit-bot-workflow-settings-985ba2` dan `chore-orca-bot-audit-24d8e1`).
- Setelah merge: `git -C D:/VSCode/Works-AI-Agent pull --ff-only`. Uji `lanjut` di New Chat Works Orchestrator (backup).
- A6 diubah (keputusan pemilik): skill `supabase*` tidak bisa dilepas per skill (Orca menautkan per folder); diganti larangan di MEMORY 8 bot.
- Hasil checklist A (diverifikasi main chat dari `profile-state.db` mode=ro, `orca bot list/tools`, `bot.json`, 2026-11-24):
  - A1 selesai: `branchPrefix` none, `autoRenameBranchFromWork` false, `refreshLocalBaseRefOnWorktreeCreate` true, `sourceControlAi.enabled` false.
  - A2 selesai: `workspaceCleanupPolicy` merged/orchestrationWorkers/unchanged/inactive/automationRuns semua OFF; pembersihan hanya oleh Works Ops (4 syarat).
  - A3 selesai: `orchestrationCoordinatorApprovalsEnabled` false, `nestedWorkerMaxDepth` 1, `orchestrationWorkerAutoReleaseEnabled` false (pilihan pemilik): Orchestrator wajib `orca orchestration worker-release` setelah memproses hasil worker (ditambahkan ke SOP dan MEMORY 2 Orchestrator).
  - A4 selesai: claude = Orchestrator, Planner, Auditor, Backend, Debugger; antigravity = UI, Ops, Orchestrator (backup).
  - A5 dilaporkan pemilik; permission/stale/notif per bot tidak bisa dibaca dari berkas, tidak terverifikasi.
  - A6 diganti: Orca menautkan skill per folder (`~` = `C:\Users\user\.agents\skills`), jadi tidak bisa per skill; larangan `supabase*` di MEMORY 8 bot.
  - A7 diganti: MCP diwarisi dari user-scope `C:\Users\user\.claude.json` (`github`, `cloudflare-api`, `zvec_grep`, `MCP_DOCKER`, `9remote`); UI Orca tidak bisa memfilter per bot; cukup larangan Cloudflare MCP di SOUL bot claude (sudah ada).
  - A8 diganti: `securitymaxxing`/`a11y-enforcer`/`vectorlab-ux-skills` hanya ada di Claude Desktop, tidak bisa dipasang di CLI. Terpasang `claude-security@claude-plugins-official` (diwarisi bot claude) + `code-review` bawaan; a11y/UX = checklist manual `apple-design.md` §10 + §2.2.
  - A9 selesai: avatar Works UI `mascot:R3` (8 avatar unik); folder orphan `bot-linked-skills\6fcc055e...` dihapus.
  - Sisa untuk pemilik: tutup PR #742, OK merge PR #745, lalu bagian D.
