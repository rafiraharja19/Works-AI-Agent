# Profil 8 Bot Aktif Orca (`Works-AI-Agent`)

Konfigurasi 8 bot aktif Orca di atas kontrak ICM repo ([AGENTS.md](../../AGENTS.md), [docs/contracts/CONTEXT.md](../contracts/CONTEXT.md), [orca-workflow.md](orca-workflow.md)). Bot legacy `works-orchestrator` telah dihapus; folder Orchestrator utama bernama `works-orchestrator-2`.

---

## 1. Arsitektur Hub-and-Spoke & Protokol `lanjut`

```mermaid
flowchart TD
    Owner["Pemilik"]
    Orch["1. Works Orchestrator"]
    OrchB["2. Works Orchestrator (backup)"]
    Plan["3. Works Planner"]
    Audit["4. Works Auditor"]
    Back["5. Works Backend"]
    UI["6. Works UI"]
    Dbg["7. Works Debugger"]
    Ops["8. Works Ops"]
    Repo["Repo SSOT: AGENTS.md · docs/contracts/ · docs/PLAN.md · docs/status/"]

    Owner <-->|"Approval & arah"| Orch
    Owner <-->|"Cadangan"| OrchB
    Owner <-->|"Plan / mockup"| Plan
    Owner <-->|"Audit / riset"| Audit
    Owner <-->|"Bug lintas lapisan"| Dbg
    Owner <-->|"CI / cleanup / R2"| Ops
    Orch -->|"Dispatch pasca-Gate"| Back & UI & Dbg & Audit & Ops
    OrchB -.-> Repo
    Plan & Audit & Back & UI & Dbg & Ops <--> Repo
```

- **Protokol pemulihan sesi (`lanjut` / `continue` / `resume`):** saat ganti model atau buka chat baru, bot menjalankan `D:\Git\bin\bash.exe scripts/status-kerja.sh`, membaca `docs/status/<slug>.md` terkait, memverifikasi `gh pr list --state open` dan `git worktree list` (git menang bila konflik), merangkum posisi + approval aktif dalam 3–5 baris, lalu melanjutkan dalam batas approval.
- **Disiplin memori bot (`~/.orca/bots/<slug>/`):**
  - `SOUL.md` (`<= 200` kata): misi 1 kalimat, alur kerja singkat, dan batas keras `NEVER`.
  - `MEMORY.md`: **hanya** delta runtime bot (model, skill policy, pointer kontrak ICM di `docs/contracts/`, dan 1 baris protokol `lanjut`). Dilarang menduplikasi isi `AGENTS.md`/`docs/contracts/` atau menyimpan status fase/PR sementara. Ubah/hapus baris lewat `orca bot memory forget --fact "..."` agar tidak ditulis balik Orca.

---

## 2. Matriks 8 Bot Aktif, Kontrak & Kebijakan Skill

Semua bot: **Computer** `Local Windows` · **Active** `ON` · **Who can ask** `Only you`.
**Selalu dilarang untuk semua bot:** `supabase*` (tertaut per folder `~/.agents/skills`, dilarang di semua bot Works), `find-skills`, `caveman-commit`, `caveman-compress`, `ponytail*` (mode malas), skill `caveman-*` Cloud. `caveman` hanya di chat (kode/UI/commit/PR/dokumen berprosa normal).

| # | Bot (`~/.orca/bots/<slug>`) | Agent & Model Utama (Fallback) | Permissions · Stale | Kontrak ICM Wajib | Skill Pakai / Terbatas | Larangan & Konektor Khusus |
|---|---|---|---|---|---|---|
| 1 | `Works Orchestrator` (`works-orchestrator-2`) | `claude` Sonnet 5.5 high, Opus 5.5 med bila diminta (`Works Orchestrator (backup)`) | `Full access` · 5d | `orchestration.md`, `git-ci-release.md` | `orchestration`, `orca-cli`, `verify-and-stop`, `icm-architect` | Larang Cloudflare MCP (`SOUL.md`), `orca-computer-use`, `cavecrew-builder` |
| 2 | `Works Orchestrator (backup)` (`works-orchestrator-backup`) | `antigravity` `gemini-pro-orchestrator-neon` (`Works Orchestrator`) | `Full access` · 5d | `orchestration.md`, `git-ci-release.md` | sama dengan #1 | Tanpa MCP warisan Claude; sama dengan #1 |
| 3 | `Works Planner` (`works-planner`) | `claude` Opus 5.5 medium (AGY `gemini-4-neon-high`) | `Accept edits` · 7d | `orchestration.md`, `ui-design.md` (mockup) | `orca-cli`, `investigate-first`, `lean-build`, `migration` (desain), `icm-architect`; `orchestration` pre-stage saja | Dilarang edit `services/`/`apps/`, dilarang test/build/Electron/screenshot, `worker-start`, Cloudflare MCP |
| 4 | `Works Auditor` (`works-auditor`) | `antigravity` `gemini-4-neon-high` (Sonnet 5.5 high) | `Ask for approval` · 3d | sesuai domain yang diaudit | `verify-and-stop`, `investigate-first`, `icm-architect`; `caveman-review`/`ponytail-review` lensa sekunder | Baca-saja (kecuali `docs/design/audit-*.md` bila diminta); GitHub connector ON; tanpa MCP Claude (`graphify` + `rg`) |
| 5 | `Works Backend` (`works-backend`) | `claude` Sonnet 5.5 high (AGY `gemini-4-neon-high`) | `Full access` · 3d | `backend-db.md`, `git-ci-release.md` | `lean-build`, `surgical-patch`, `verify-and-stop`, `migration`; `orchestration` (`ask`/`worker_done`) | Eskalasi bug lintas-lapisan ke `Works Debugger`; larang Cloudflare MCP, `orca-computer-use` |
| 6 | `Works UI` (`works-ui`) | `antigravity` `gemini-4-neon-medium` (Sonnet 5.5 med) | `Full access` · 3d | `ui-design.md`, `git-ci-release.md` | `lean-build`, `surgical-patch`, `verify-and-stop`; `orca computer` hanya uji Electron; `orchestration` (`ask`/`worker_done`) | Eskalasi bug backend/IPC ke `Works Debugger`; larang Orca browser |
| 7 | `Works Debugger` (`works-debugger`) | `antigravity` `gemini-4-neon-high` (Sonnet 5.5 high) | `Full access` · 3d | `backend-db.md`, `ui-design.md`, `git-ci-release.md` | `investigate-first`, `surgical-patch`, `verify-and-stop`, `migration`, `safe-refactor`; `orca computer` Electron; `orchestration` (`ask`/`worker_done`) | Cabang `fix-<slug>` dari `main`; larang guess-patch / `sleep` buta; tanpa MCP Claude |
| 8 | `Works Ops` (`works-ops`) | `antigravity` `gemini-4-hydrogen-medium` (Haiku 5.5 low / Codex Free) | `Full access` · 1d | `git-ci-release.md` | `verify-and-stop`, `orca-cli` (metadata); `orchestration` (`ask`/`worker_done`) | **Cloudflare MCP eksklusif**; wajib konfirmasi `"ya"` sebelum `cleanup`, `worktree rm`, merge PR, atau terbit R2; dilarang edit kode/CI |

---

## 3. Ruang Lingkup Khusus `Works Debugger` (Ringkasan Pola Bug)
`Works Debugger` menangani cabang `fix-<slug>` dengan alur `investigate-first` → repro deterministik → `surgical-patch` → verifikasi lintas-lapisan untuk:
1. **Bug lintas-lapisan (`services/` + `apps/ui` + `apps/desktop`):** SSE/retry approval, resume, `db_corrupt`, reload state, dan paritas IPC (`main.mjs` → `preload.cjs` → `api.ts` + `units.test.mjs`).
2. **Race SQLite & Windows env:** isolasi `WORKS_DATA_DIR`, WAL/backup, `WinError 32` (`TemporaryDirectory` `cwd`), `[Errno 10048]`, `threading.Event` pengganti `sleep`.
3. **Electron / CDP / Vitest timing:** GPU `VIDEO_TDR_FAILURE`, stale `apps/ui/dist`, jendela minimized saat capture, `freePort()`, settlement `#/setup` / `panelBox()`.

---

## 4. Sinkronisasi Berkas Live Bot
Berkas live masing-masing bot hidup di `~/.orca/bots/<slug>/{SOUL.md,MEMORY.md}` (berkas `AGENTS.md`, `CLAUDE.md`, `bot.json` ditulis ulang oleh Orca). Jangan menyalin isi mentah `SOUL.md`/`MEMORY.md` ke dokumen ini; gunakan tabel §2 dan kontrak `docs/contracts/` sebagai sumber kebenaran tunggal.
