# Slimming profil bot Orca, kebijakan 34 skill global & handoff langsung
- Status: menunggu pemilik
- Diperbarui: 2026-11-24 10:35 WIB (sesi 38f87280, Antigravity)
- Branch / worktree: chore-orca-slimming-skill-policy di D:/VSCode/Works-AI-Agent/.claude/worktrees/chore-orca-slimming-skill-policy
- Langkah terakhir selesai: Audit baca-saja 34 skill global, live orca.exe agent list/skills, 6 screenshot UI Orchestration, bloat 14 blok, dan celah antar-engine; rencana terbuka tersimpan.
- Langkah berikutnya: Review 4 keputusan terbuka di main chat -> setujui rencana -> eksekusi perubahan (PR #742 + PR slimming).
- Menunggu: keputusan pemilik (4 pilihan di docs/design/rencana-orca-slimming-skill-policy.md Bagian 4)
- Rencana disetujui: belum (rencana terbuka di docs/design/rencana-orca-slimming-skill-policy.md)
- Bahan: PR #742 (chore-orca-prestage-brief @ 4880d759); docs/design/rencana-orca-slimming-skill-policy.md
- Aturan khusus alur: Rencana terbuka saja; belum ada suntingan ke orca-bot-profiles.md, orca-workflow.md, AGENTS.md, CLAUDE.md, atau PR #742, dan PR belum dibuka.

## Catatan
- Temuan audit lengkap (34 global skills, 5 skill hantu, koreksi bot-to-bot `orca.exe orchestration send --to orca_session_id`, live `ponytail full`/`caveman` di 7 bot, setting UI `Nested worker depth: 2 -> 1` & `Let coordinators approve worker permission prompts: ON`, bloat `-62,4%`, celah Codex `AGENTS.md`) dicatat di `docs/design/rencana-orca-slimming-skill-policy.md`.
- Menunggu persetujuan pemilik di main chat pada 4 keputusan terbuka sebelum memulai implementasi atau merge PR #742.
