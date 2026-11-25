# Rencana: routing provider / model / effort + fallback per bot dan worker Orca

## Context
Run Fase 25 gelombang 1 menunjukkan pemilihan worker tidak terkendali. Orchestrator tidak mengisi `--model/--effort`, sehingga:
- worker claude jalan di Sonnet **medium**;
- worker antigravity memakai bawaan `gemini-pro-orchestrator-neon`.

Orca tidak punya router. Pilihan worker hanya dari flag `orca orchestration worker-start --agent --model [--effort]`. `bot.json` hanya menyimpan `agent`. Model chat bot diambil dari setelan global atau pemilih di kotak chat.

Rencana lama (penyempurnaan Orca, A1–A9) sudah selesai dan di-merge (PR #744, #745). Rencana ini menggantikannya.

## Keputusan pemilik (2026-11-25)
1. Works Auditor dan Works Debugger **tetap Antigravity** (membatalkan keputusan #744 yang memindahkan keduanya ke claude).
2. Worker wajib flag eksplisit, semua di **Antigravity**:
   - Tier 1 (berat: backend/migrasi, audit, debug lintas-lapisan, uji Electron): `--agent antigravity --model gemini-4-neon-high`
   - Tier 2 (standar: UI, fitur menengah): `--agent antigravity --model gemini-4-neon-medium`
   - Tier 3 (mekanis: inventaris, dokumen, cek CI): `--agent antigravity --model gemini-4-hydrogen-medium`
   - "neon" = `gemini-4-neon-*`, **bukan** `gemini-pro-orchestrator-neon`. Effort ada di id model, jadi `--effort` tidak dipakai untuk antigravity.
3. Koordinator Works Orchestrator: **claude Opus 5.5 medium**.
4. Kuota Claude habis di tengah Run: **semua geser ke Antigravity**, termasuk koordinasi (Works Orchestrator (backup)) dan bot claude.

## Matriks akhir

| Bot / peran | Utama | Fallback saat kuota habis |
|---|---|---|
| Works Orchestrator | claude Opus 5.5 medium | Works Orchestrator (backup), Antigravity |
| Works Orchestrator (backup) | Antigravity `gemini-pro-orchestrator-neon` | Works Orchestrator (claude) |
| Works Planner | claude Opus 5.5 medium | Antigravity `gemini-4-neon-high` |
| Works Backend | claude Sonnet 5.5 high | Antigravity `gemini-4-neon-high` |
| Works Auditor | Antigravity `gemini-4-neon-high` | claude Sonnet 5.5 high |
| Works Debugger | Antigravity `gemini-4-neon-high` | claude Sonnet 5.5 high |
| Works UI | Antigravity `gemini-4-neon-medium` | claude Sonnet 5.5 medium |
| Works Ops | Antigravity `gemini-4-hydrogen-medium` | claude Haiku 5.5 low, lalu Codex Free |
| Worker Tier 1/2/3 | lihat keputusan 2 | claude Sonnet 5.5 high / medium / Haiku 5.5 low (`--agent claude --model … --effort …`) |

Aturan tambahan:
- Model chat bot Antigravity dipilih di kotak chat (tidak disimpan per bot). `MEMORY.md` tiap bot mencatat model yang diharapkan.
- Hierarki "worker ≤ koordinator" hanya berlaku di dalam satu vendor. Lintas vendor, tier ditentukan tabel ini.

## Langkah

### 1. Uji id model (baca-saja / murah, sebelum edit)
- Satu worker uji, tanpa worktree baru:
  `orca orchestration worker-start --spec "Balas OK lalu worker_done" --agent antigravity --model gemini-4-hydrogen-medium --worktree current`
- Cek `worker-show --full`: `launch.model` harus `gemini-4-hydrogen-medium`. Ulangi singkat untuk `gemini-4-neon-high`.
- Lalu `worker-release`.
- Bila id ditolak, berhenti dan laporkan.

### 2. Profil bot `%USERPROFILE%\.orca\bots\*` (edit langsung, bukan repo)
- `works-orchestrator-2/MEMORY.md` dan `works-orchestrator-backup/MEMORY.md`, langkah 5 Dispatch:
  - ganti "Spread vendors…" dengan aturan flag wajib per tier (keputusan 2);
  - tambahkan fallback Claude (baris worker di matriks);
  - tambahkan aturan "kuota Claude habis → semua ke Antigravity, Orchestrator serahkan ke backup".
- `MEMORY.md` 6 bot lain: satu baris bertanggal "Model (2026-11-25): utama …; fallback …" sesuai matriks.
- Auditor dan Debugger: hapus rujukan yang mengasumsikan claude, misalnya `zvec_grep` dan `claude-security`. Ganti dengan `graphify` dan `rg`.
- **Bahasa wajib (keputusan pemilik 2026-11-25):** setiap bot wajib menjawab pertanyaan dalam Bahasa Indonesia.
  - Tambahkan ke SOUL 8 bot satu baris: `Always answer in Bahasa Indonesia; code, commands, paths, and errors stay verbatim.`
  - Tambahkan ke MEMORY 8 bot satu baris bertanggal: `Bahasa (2026-11-25): jawab semua pertanyaan dalam Bahasa Indonesia; kode/perintah/path/error tetap persis.`
  - Works UI SOUL sekarang 196 kata. Pangkas sekitar 15 kata dari kalimat non-NEVER agar tetap ≤ 200.
  - Brief worker (`--spec-file`) juga menyertakan aturan bahasa yang sama.
- **Works Ops Full access (keputusan pemilik 2026-11-25):** izin Ops diubah dari Ask ke Full access (pemilik mengubahnya di UI Orca). Pengamannya dipindah ke profil:
  - SOUL NEVER, tambah satu butir: `Fix code, edit CI workflows, or modify runners on CI failure (diagnose with gh run view --log-failed and report only); run cleanup run/worktree rm, merge, or R2 publish without the owner's "ya" in chat first.`
  - MEMORY: SOP "CI gagal": `gh pr checks` / `gh run view --log-failed`, lalu ringkas akar masalah, lalu rekomendasikan bot atau worker perbaikan ke Orchestrator. Tanpa edit kode. Daftar aksi wajib konfirmasi chat: `orca workspace cleanup run`, `orca worktree rm`, merge PR, terbit R2.
  - Ops SOUL sekarang 147 kata. Setelah butir baru dan baris bahasa, harus tetap ≤ 200.
- SOUL tetap ≤ 200 kata dan NEVER utuh. Jangan sentuh `AGENTS.md`, `CLAUDE.md`, `bot.json` milik bot.

### 3. Dokumen repo: satu worktree `chore-orca-routing-model`, satu PR
- `docs/design/orca-workflow.md` §2: ganti tabel tier dan aturan routing dengan matriks di atas (id model persis). Catat bahwa effort Antigravity ada di id model.
- `docs/design/orca-bot-profiles.md`: matriks §2 (agent per bot: Auditor/Debugger = antigravity; izin Works Ops = Full access dengan konfirmasi chat untuk aksi destruktif) dan salin blok MEMORY dari langkah 2.
- `docs/design/rencana-orca-routing-model.md` (salinan rencana ini) dan `docs/status/orca-routing-model.md`.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, push, buka PR, berhenti. Merge hanya dengan izin pemilik.

### 4. Run yang sedang berjalan
Semua langkah ditunda sampai Run Fase 25 gelombang 1 selesai dan PR 25.0 (pensiun apple-design.md) di-merge (keputusan pemilik). Pemilik memberi aba-aba "lanjut routing". Rujukan apple-design di 6 berkas MEMORY bot dan SOUL Works UI ikut dibereskan saat itu. Run tidak diubah. Worker 25.7 (claude sonnet medium) dibiarkan selesai. Aturan baru berlaku untuk dispatch berikutnya.

## Verifikasi
- Langkah 1: `worker-show` menampilkan id model yang diminta.
- `grep -n "gemini-4-neon-high\|gemini-4-hydrogen-medium" ~/.orca/bots/works-orchestrator*/MEMORY.md` ada di keduanya.
- `grep -c "Model (2026-11-25)"` = 1 di tiap `MEMORY.md` 8 bot. `wc -w` SOUL ≤ 200.
- `grep -c "Bahasa Indonesia"` = 1 di tiap SOUL dan MEMORY 8 bot. Uji: chat bot dengan pertanyaan berbahasa Inggris, jawaban harus berbahasa Indonesia.
- Works Ops: `grep -n "log-failed" ~/.orca/bots/works-ops/SOUL.md` ada; `wc -w` ≤ 200.
- `orca bot list --json`: Auditor/Debugger = antigravity (sudah).
- Dispatch nyata berikutnya: `orca orchestration worker-list --json` menunjukkan `antigravity/gemini-4-*` sesuai tier.
