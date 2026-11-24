# Laporan audit 8 bot Orca (2026-11-24)

Salinan temuan dari rencana yang disetujui pemilik: [rencana-orca-bot-audit.md](rencana-orca-bot-audit.md) (bagian "Temuan" dan "Keputusan pemilik"). Rencana itu tetap sumber utama; berkas ini hanya mencatat status tindak lanjut.

Sumber bukti: `bot.json`, `SOUL.md`, `MEMORY.md`, `.orca/bot-tools.json` tiap bot, `orca bot list/tools --json`, `%APPDATA%/orca/bot-linked-skills/`, `wc -w`. Tidak terverifikasi (hanya ada di UI Orca): Permissions, Stale after, Notifications, Who can ask.

## Temuan dan status

| # | Temuan | Tindak lanjut | Status |
|---|---|---|---|
| 1 | Skill `supabase` + `supabase-postgres-best-practices` tertaut ke 8 bot (proyek SQLite, Supabase dilarang) | Lepas via UI Orca | Menunggu pemilik |
| 2 | Bot `claude` mewarisi MCP `cloudflare-api` (eksklusif Works Ops), `MCP_DOCKER`, `9remote` | NEVER "Cloudflare MCP (Works Ops only)" di 7 SOUL (selesai); matikan pewarisan via UI | SOUL selesai; UI menunggu pemilik |
| 3 | Protokol `lanjut` hilang di MEMORY.md semua bot | Satu baris bertanggal 2026-11-24 per bot | Selesai |
| 4 | MEMORY live ≠ isian doc | Keputusan pemilik: doc ikut live; `orca-bot-profiles.md` §3 disalin dari live | Selesai |
| 5 | Gerbang §0.7 butuh skill Claude yang tidak ada di bot Antigravity | Auditor → agent `claude` | Menunggu pemilik (UI) |
| 6 | Semua worker satu vendor | Backend + Debugger → agent `claude` | Menunggu pemilik (UI) |
| 7 | SOUL > 200 kata: UI 240, backup 219, Orchestrator 217, Debugger 206 | Dipangkas ≤200 | Selesai |
| 8 | SOUL Orchestrator tidak merutekan `Works Ops` | Ditambah di Orchestrator dan backup | Selesai |
| 9 | `orca-workflow.md` basi (7 bot, HANDOFF.md, CLI 1.4.271) | Diperbarui | Selesai |
| 10 | CLAUDE.md tidak menyebut Orca | Satu baris ditambah | Selesai |
| 11 | Folder orphan `%APPDATA%/orca/bot-linked-skills/6fcc055e-d2f7-44fd-a8d4-c9f180cd0663` kosong | Hapus (izin pemilik dulu) | Menunggu pemilik |
| 12 | Avatar `mascot:L2` dipakai Planner dan UI | Ganti avatar Works UI via UI | Menunggu pemilik |
| 13 | Slug `works-orchestrator-2` vs nama "Works Orchestrator" | Dicatat di `orca-workflow.md` | Selesai |
| 14 | Skill tertaut tak relevan (`megacave`, `ultracave`, `caveman-*`, `ponytail-gain/help`) | Opsional, via UI | Opsional |
| 15 | Format MEMORY Orca satu baris per fakta | Hanya tambah satu baris `lanjut`; SOP tidak dipindah | Ditunda |

## Keputusan pemilik (2026-11-24)
- Auditor, Backend, Debugger pindah ke agent `claude`; Orchestrator (backup), UI, Ops tetap `antigravity`.
- MEMORY.md live tetap ringkas; dokumen disesuaikan ke live.
- Akibat: 5 bot `claude` (Orchestrator, Planner, Auditor, Backend, Debugger) mewarisi `cloudflare-api`. Skill gerbang §0.7 (`code-review`, `securitymaxxing:diff`, `a11y-enforcer:a11y-check`, `vectorlab-ux-skills:ux-audit`) belum tentu ikut setelah ganti agent: cek `orca bot tools --bot <nama> --json`.
