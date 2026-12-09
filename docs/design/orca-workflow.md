# Panduan Runtime Orca (`stablyai/orca`) untuk Works

Adapter runtime Orca di atas kontrak ICM repo. Semua aturan lintas-agen (Git, DB, UI, CI, R2, `graphify`, Decision Gate) hidup di satu tempat dan **tidak diulang di sini**:
- Katalog root: [AGENTS.md](../../AGENTS.md)
- Kontrak modular: [docs/contracts/CONTEXT.md](../contracts/CONTEXT.md) ([git-ci-release.md](../contracts/git-ci-release.md), [backend-db.md](../contracts/backend-db.md), [ui-design.md](../contracts/ui-design.md), [orchestration.md](../contracts/orchestration.md))
- Profil 8 bot spesialis: [orca-bot-profiles.md](orca-bot-profiles.md) · Hook worktree: [orca.yaml](../../orca.yaml)
- Mockup terbaru (vault Obsidian) dan hierarki sumber desain (mockup vault + PLAN, lalu repo `stablyai/orca`): [mockup-acuan.md](mockup-acuan.md)

---

## 1. Setelan Lokal Orca & Worktree
- **Worktree & cabang:** `workspaceDir: D:\` + `nestWorkspaces` (`D:\Works-AI-Agent\<slug>`). Di *Settings → Git*: tanpa `branchPrefix`, `autoRenameBranchFromWork` OFF, `sourceControlAi.enabled` OFF, `refreshLocalBaseRefOnWorktreeCreate` ON. Setelah `orca worktree create`, cek `git branch --show-current` (`fase-N-M-slug` atau `fix-<slug>`).
- **Worktree hook:** aktifkan [orca.yaml](../../orca.yaml) (junction `node_modules` & `services/agent/.venv`, `.tmp-works-data/`, dan `scripts/status-kerja.sh` via `D:\Git\bin\bash.exe`).
- **Orchestration safety:** `nestedWorkerMaxDepth = 1` (worker tidak men-spawn worker), *Let coordinators approve worker permission prompts* = **OFF**, `orchestrationWorkerAutoReleaseEnabled = false` (Orchestrator wajib menjalankan `orca orchestration worker-release` setelah memproses worker), dan seluruh *Workspace cleanup* otomatis = **OFF** (pembersihan manual lewat 4 syarat di [git-ci-release.md](../contracts/git-ci-release.md)).
- **Windows CLI & computer-use:** panggil `orca` / `orca.exe` (bukan `orca.cmd`). Provider `orca computer` melaporkan `input.background=false` — setiap uji mengambil fokus jendela.

---

## 2. Routing Worker & Fallback Kuota

Setiap `orca orchestration worker-start` **wajib** menyertakan `--agent` dan `--model` eksplisit (jangan pakai bawaan). Effort Antigravity ada di id model: **jangan** pakai `--effort` untuk `--agent antigravity`, dan jangan pakai `gemini-pro-orchestrator-neon` untuk worker.

| Tier | Jenis Tugas | Utama | Fallback (limit/gagal) |
|---|---|---|---|
| **Tier 1 (berat)** | Backend/migrasi, audit, debug lintas-lapisan, uji Electron | `--agent antigravity --model gemini-4-neon-high` | `--agent antigravity --model gemini-4-neon-medium` (atau `--agent claude --model claude-sonnet-5-5 --effort medium` saat kuota Antigravity habis) |
| **Tier 2 (standar)** | UI, fitur menengah | `--agent antigravity --model gemini-4-neon-medium` | `--agent claude --model claude-sonnet-5-5 --effort medium` |
| **Tier 3 (mekanis)** | Inventaris, dokumen, cek CI | `--agent antigravity --model gemini-4-hydrogen-medium` | `--agent claude --model haiku --effort low` / Codex Free |

- Matriks model utama & fallback per bot (8 bot aktif) ada di [orca-bot-profiles.md](orca-bot-profiles.md) §2. Model chat bot dipilih di kotak chat (tidak disimpan per bot).
- Bila kuota Claude habis di tengah Run, tulis status ke `docs/status/<slug>.md`, commit & push, lalu lanjutkan di `Works Orchestrator (backup)` dengan `lanjut`.

---

## 3. Handoff, Spec Worker & Hemat Token

### Handoff `Works Planner` → `Works Orchestrator` (Pre-Stage)
Tanpa berkas `HANDOFF.md`; konteks lintas bot selalu lewat repo (`docs/status/<slug>.md`, `docs/design/rencana-<slug>.md`).
1. Setelah PR rencana di-merge dan `git -C D:/VSCode/Works-AI-Agent pull --ff-only`, `Works Planner` boleh menjalankan `orca orchestration run-create` dan `task-create --spec-file <path>` (tulis spec dengan alat file, **dilarang** heredoc). Planner dilarang memanggil `worker-start`, `run-use`, atau `worker_done`.
2. Beri tahu Orchestrator bila chat terbuka: `orca orchestration send --to orca_session_id:<chat_id> --type handoff --subject "<slug>" --body-file <path> --json` (id dari `orca agent list --json`). Orchestrator tetap berhenti di Decision Gate (`orca orchestration gate-create`).

### Aturan `--spec-file` Worker
Worker yang di-spawn `worker-start` tidak otomatis memuat `SOUL.md`/`MEMORY.md` bot. Setiap `--spec-file` wajib memuat:
1. Pointer ke `AGENTS.md` + **satu** kontrak domain di `docs/contracts/` yang relevan (plus [git-ci-release.md](../contracts/git-ci-release.md)) dan baris peran di [orca-bot-profiles.md](orca-bot-profiles.md). Spec worker UI wajib menyebut mockup vault di [mockup-acuan.md](mockup-acuan.md) (baca dari path vault, bukan salinan lama). Elemen yang menyebut penyedia/produk pihak ketiga wajib berlogo ([ui-design.md](../contracts/ui-design.md) butir 6).
2. Bahasa Indonesia untuk laporan/chat (kode/perintah/path/error persis), target berkas, kriteria selesai, dan titik berhenti di PR.
3. Hanya memakai `orchestration` untuk `ask` dan `worker_done` (tanpa `task-update`/`send` berkala).

### Hemat Token & Papan Bersih
1. **Planner tanpa kerja tangan:** Planner tidak menjalankan test, build, uji Electron, atau screenshot verifikasi (delegasikan ke worker/`Works Auditor`).
2. **Papan bersih:** Begitu worker selesai atau berhenti, tutup item dengan `orca bot item done|cancel|set` agar pengingat Orca tidak membangunkan koordinator berulang kali.
3. **Baca hasil sekaligus:** Koordinator membaca keluaran worker lewat `worker-read` setelah `worker_done`, dan memulai chat baru dengan `lanjut` di tiap gelombang Run.

---

## 4. Batasan Worker Antigravity di Orca
Worker Antigravity tidak otomatis dibangunkan oleh mail Orca (balasan tetap `handled:false`, `worker-show` tetap `activity=working`):
- **Di `--spec-file` Antigravity:** bertanya wajib blocking `orca orchestration ask --question "…" --wait --timeout-ms 1800000` (bila timeout, ulangi `ask --resume <message_id> --wait --timeout-ms 1800000`); jalankan `orca orchestration check --unread` sebelum commit dan sebelum membuka PR; selesaikan sampai PR lalu `worker_done`.
- **Koordinator:** instruksi susulan pasca-`worker_done` (perbaikan CI/revisi) dikirim lewat `worker-start` baru pada worktree yang sama (`--worktree path:<worktree>`). 2 menit setelah menjawab `ask`, cek `handled` di `orca orchestration inbox --json` — bila `false`, `worker-stop` lalu mulai ulang worker baru di worktree sama dengan instruksi di `--spec-file`. Bila `lastActivity > 15` menit tanpa keluaran baru, periksa dengan `worker-read`.
