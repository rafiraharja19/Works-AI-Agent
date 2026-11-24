# Audit setelan 8 bot Orca vs workflow Works

## Context
Pemilik pindah kerja ke Orca (v1.4.272) dengan 8 bot di `~/.orca/bots/`. Diminta: audit setelan bot terhadap workflow (`docs/design/orca-workflow.md`, `docs/design/orca-bot-profiles.md`, `CLAUDE.md`, `docs/PLAN.md`), lalu tentukan yang ditambah, diperbaiki, dihapus.

Sumber bukti: `bot.json`, `SOUL.md`, `MEMORY.md`, `.orca/bot-tools.json` tiap bot, `orca bot list/tools --json`, `%APPDATA%/orca/bot-linked-skills/`, `wc -w`.
Tidak terverifikasi: Permissions, Stale after, Notifications, Who can ask (hanya di UI Orca, tidak ada di file).

## Temuan

### Kritis (langgar aturan keras)
1. **Skill `supabase` + `supabase-postgres-best-practices` tertaut ke 8 bot.** Proyek SQLite; deskripsi skill memicu pada "migrations/schema" → bot memuat panduan Postgres/Supabase saat migrasi SQLite. Bertentangan dengan larangan Supabase. → **Hapus tautan di 8 bot.**
2. **Orchestrator & Planner (agent `claude`) mewarisi MCP `cloudflare-api`** dari config Claude Code. Doc: Cloudflare MCP eksklusif `Works Ops`. Juga mewarisi `MCP_DOCKER` & `9remote` (keduanya gagal konek). → Matikan pewarisan untuk bot itu (atau nonaktifkan server di scope user Claude Code bila tidak dipakai di luar Orca). Tambah `Cloudflare MCP` ke NEVER Orchestrator/Planner/Auditor (ada di doc, hilang di live).

### Tinggi (alur workflow putus)
3. **Protokol `lanjut` (auto-resume) tidak ada di MEMORY.md 8 bot.** Doc §1 & tiap profil Bot mewajibkannya; ini inti fallback model manual. → Tambah 1 baris per bot (teks dari doc profil masing-masing).
4. **MEMORY.md live ≠ isian doc.** Live = versi ringkas (Orchestrator 6 langkah tanpa bagian 3/4; Auditor tanpa bagian 3/4: alat audit UI, routing, git). Hilang antara lain: aturan "satu approval = satu gelombang", gerbang gelombang berikut, `zvec_grep_search` fallback, `Status: selesai`, header 14 baris status. → Selaraskan: tempel ulang isian doc §3, **atau** perbarui doc agar cocok dengan live. Rekomendasi: live mengikuti doc.
5. **Gerbang §0.7 bergantung skill Claude yang tidak ada di bot Antigravity.** `code-review`, `securitymaxxing:diff`, `a11y-enforcer:a11y-check`, `vectorlab-ux-skills:ux-audit` tidak tertaut; 6 bot memakai `antigravity`. Auditor/Backend/UI/Debugger tidak bisa menjalankan audit pra-PR. → Pilih: (a) Auditor pindah agent `claude` (Recommended, satu bot audit cukup), atau (b) tulis versi manual checklist di MEMORY.
6. **Semua worker bot di satu vendor (antigravity).** Aturan "sebar vendor proaktif" & fallback tidak bisa jalan; Tier 1 doc = Sonnet high. → Saran: Debugger/Backend → `claude` (Sonnet high), UI/Ops tetap `antigravity`; atau biarkan, karena worker dispatch bisa pilih agent per `worker-start`. Keputusan pemilik.

### Sedang (konsistensi)
7. **SOUL.md > 200 kata:** UI 240, Orchestrator-backup 219, Orchestrator 217, Debugger 206. → Pangkas ke ≤200.
8. **Orchestrator SOUL tidak merutekan `Works Ops`** (CI/cleanup). Doc punya. → Tambah.
9. **`orca-workflow.md` basi:** sebut "7 bot" (harus 8); `HANDOFF.md` di `~/.orca/bots/<slug>/` disebut sumber resume tapi tidak ada file & profil doc pakai repo (`docs/status`) → hapus rujukan HANDOFF; §5 cek CLI basi (`orca`, `agy`, `gemini` kini ada di PATH, Orca 1.4.272 bukan 1.4.271).
10. **CLAUDE.md "Alur main chat dan sesi worktree"** masih menggambarkan `start_session` Claude desktop; tidak menyebut Orca. → Tambah 1 baris: bila kerja via Orca, ikuti `orca-workflow.md` + `orca-bot-profiles.md`.

### Rendah (hapus/rapikan)
11. Folder orphan `%APPDATA%/orca/bot-linked-skills/6fcc055e-…` kosong (sisa bot legacy `works-orchestrator`). → Hapus.
12. Avatar `mascot:L2` dipakai Planner **dan** UI → ganti salah satu.
13. Slug folder `works-orchestrator-2` vs nama "Works Orchestrator" — biarkan (dikelola Orca), catat di doc agar resume tidak mencari `works-orchestrator`.
14. Skill tertaut yang tidak relevan semua bot: `megacave`, `ultracave`, `caveman-setup/manage/stats/help`, `ponytail-gain/help` → opsional dilepas untuk hemat konteks.
15. Format MEMORY Orca: "satu baris per fakta, bertanggal, detail di `memory/<topic>.md`". SOP multi-baris melawan konvensi ini. → Opsional: pindah SOP ke `memory/sop.md`, MEMORY.md satu baris penunjuk.

Yang sudah benar: batas NEVER (TaskuBuddy, works.db, actions-runner, main, force push, `git add -A`), isolasi `WORKS_DATA_DIR`+`NO_PROXY`, Cloudflare own-tool hanya di Ops (signed-in), GitHub tertaut 8 bot, Debugger di `fix-<slug>`, Ops 4 syarat cleanup tanpa `--force`, merge hanya izin eksplisit, `ci-ok`.

## Keputusan pemilik (2026-11-24)
- #5: **Works Auditor → agent `claude`.**
- #6: **Works Debugger + Works Backend → agent `claude`**; UI, Ops, Orchestrator (backup) tetap `antigravity`.
- #4: **Doc ikut live.** MEMORY.md tetap ringkas; doc `orca-bot-profiles.md` §3 disalin dari isi live; live hanya ditambah baris `lanjut` (#3) + perbaikan #2.
- Akibat: 5 bot `claude` (Orchestrator, Planner, Auditor, Backend, Debugger) mewarisi `cloudflare-api` → #2 berlaku ke 5 bot. Inherited plugin saat ini hanya `ponytail`, `caveman`; `securitymaxxing`/`a11y-enforcer`/`code-review` belum tentu ikut → cek setelah ganti agent.

## Rencana perbaikan (setelah disetujui)
Satu worktree docs `chore-orca-bot-audit`:
1. Tulis laporan ini ke `docs/design/audit-orca-bots-2026-11-24.md` (commit pertama).
2. Perbarui `docs/design/orca-workflow.md` (#9) dan `CLAUDE.md` (#10); perbarui `orca-bot-profiles.md`: §3 isian SOUL/MEMORY = salinan live (sesudah langkah 4–5), matriks §2 tambah baris agent per bot, skill tertaut, pewarisan MCP.
3. Commit `RAFI RAHARJA`, push, PR, berhenti (PR docs tunggu OK pemilik).

Di luar repo (`~/.orca`, dikerjakan setelah izin, per bot):
4. SOUL.md: pangkas #7, tambah #8 & Cloudflare NEVER (#2). Edit langsung (pemilik meminta).
5. MEMORY.md: tambah satu baris `lanjut` (#3) per bot, bertanggal. Tidak menambah SOP lain. Hapus baris hanya via `orca bot memory forget --fact "…"`.
6. Lepas skill supabase (#1) + opsional #14 via UI Orca *Bot → Skills*. Pewarisan MCP (#2) via UI/scope config — pemilik.
6b. Ganti agent Auditor/Backend/Debugger ke `claude` via *Settings → Agent and model* (pemilik, UI). Lalu `orca bot tools --bot <nama> --json` untuk cek `cloudflare-api` dan skill audit tersedia; bila skill §0.7 tidak ikut, catat di laporan.
7. Hapus folder orphan #11, ganti avatar #12 via UI.

## Verifikasi
- `wc -w ~/.orca/bots/*/SOUL.md` semua ≤200.
- `grep -L "lanjut" ~/.orca/bots/*/MEMORY.md` kosong.
- `ls %APPDATA%/orca/bot-linked-skills/*/skills | grep supabase` kosong.
- `orca bot tools --bot "Works Orchestrator" --json` tidak memuat `cloudflare-api`.
- Uji asap: New Chat Orchestrator (backup) → ketik `lanjut` → ringkasan 3–5 baris.
- `test_docs_sync` tidak perlu (tidak menyentuh `services/agent/docs`).
