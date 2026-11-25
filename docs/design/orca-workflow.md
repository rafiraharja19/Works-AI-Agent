# Panduan Orkestrasi Works via Orca (`stablyai/orca`)

Dokumen ini adalah sumber kebenaran bersama untuk semua Coordinator (Claude Code, Codex, Antigravity) yang menjalankan orkestrasi repo `Works-AI-Agent` melalui aplikasi desktop **Orca**. Pengaturan lengkap **8 bot spesialis Orca** (termasuk `Works Debugger`: `SOUL.md`, `MEMORY.md`, dan opsi UI) tersedia di [orca-bot-profiles.md](orca-bot-profiles.md) dengan arsitektur dua lapis: **`SOUL.md` dibatasi ketat `<= 200` kata** (ringkasan peran tingkat tinggi, petunjuk arah SOP, dan batas keras `NEVER`), sedangkan **`MEMORY.md`** (panjang tidak dibatasi; **dilarang** menyimpan status fase, nomor PR, atau daftar worktree sementara) memuat SOP terurut lengkap, gerbang kualitas domain, dan disiplin Git/PR/`graphify`. Aturan inti di [AGENTS.md](../../AGENTS.md), [CLAUDE.md](../../CLAUDE.md), [GEMINI.md](../../GEMINI.md), [apps/ui/GEMINI.md](../../apps/ui/GEMINI.md), [docs/PLAN.md](../PLAN.md), [docs/ARCHITECTURE.md](../ARCHITECTURE.md), dan [docs/status/README.md](../status/README.md) tetap berlaku penuh; isi `docs/history/` adalah arsip dan **jangan dipakai sebagai instruksi**.

---

## 1. Pola Multi-Coordinator Fleksibel

Coordinator dipilih saat memulai Run di Orca: **Claude Code** (Pro) atau **Antigravity** (keduanya aktif per audit live 2026-11-24, lihat [audit-orca-live-2026-11-24.md](audit-orca-live-2026-11-24.md)); Codex hanya paket Free (tugas ringan). Semua Coordinator mengikuti prosedur yang sama:

1. **Orientasi papan kerja & status:** Baca papan kerja melalui **Git Bash** (`D:\Git\bin\bash.exe scripts/status-kerja.sh` atau `C:\Program Files\Git\bin\bash.exe scripts/status-kerja.sh`; **jangan** memakai `bash` bawaan Windows yang mengarah ke WSL). Baca berkas `docs/status/<slug>.md` terkait (format header 14 baris pertama di [docs/status/README.md](../status/README.md), set `Status: selesai` pada commit merge terakhir; bila isi status bertentangan dengan git, percayai git lalu perbaiki berkas status), dan baca **hanya** dokumen di baris/kolom `Baca` fase atau irisan aktif pada [docs/PLAN.md](../PLAN.md) / `docs/design/`. Checkout utama `D:\VSCode\Works-AI-Agent` hanya untuk baca, `git pull --ff-only`, dan `graphify update .`.
2. **Konteks tahan putus (`autoCompactWindow` `200000`):** [.claude/settings.json](../../.claude/settings.json) menyetel `autoCompactWindow` ke `200000` untuk main chat dan semua worktree (tanpa parameter per sesi). Coordinator dan semua worker wajib menyalin rencana yang disetujui ke `docs/design/rencana-<slug>.md` pada commit pertama cabang fitur serta langsung menulis progres, temuan (termasuk hipotesis/repro investigasi `fix-<slug>`), dan laporan audit ke `docs/status/<slug>.md` atau `docs/design/*.md`, lalu commit & push sebelum menunggu pemilik atau saat kuota menipis, serta membaca ulang berkas tersebut setelah compact. Untuk transisi model bot di tengah sesi, resume dari `docs/status/<slug>.md` + git/`gh`/`orca` (`MEMORY.md` bebas status sementara). **Dilarang** mengandalkan memori percakapan atau menyimpan hasil kerja di scratchpad, Temp, transkrip, atau `~/.claude/plans`.
3. **Pemecahan irisan & aturan paralelisme (4 aturan):** Pecah tugas besar menjadi sub-fase/irisan atau perbaikan kecil yang berdiri sendiri (berkas target, kriteria selesai, batas jelas). Dispatch worker paralel **hanya** untuk irisan/perbaikan dengan berkas kode terpisah (berlaku sama lintas cabang `fase-N-M-slug` dan `fix-<slug>`); pekerjaan yang menyentuh berkas kode sama wajib berjalan berurutan. Dua atau lebih sub-fase/perbaikan pada domain sama (mis. 2 backend atau 2 UI dengan berkas terpisah) tetap dijalankan paralel menggunakan **worker dan git worktree terpisah** per tugas (satu worker/worktree tidak dipakai ulang lintas sub-fase/perbaikan). Berkas indeks bersama (`docs/PLAN.md`, `docs/design/works-design.md` Lampiran A §11, `services/agent/docs/code-map.md`, `EXPECTED_OPERATIONS` di `services/agent/test_route_inventory.py`, serta dokumen sinkronisasi `services/agent/docs/`) tidak menghalangi paralelisme dan diselesaikan lewat `git merge origin/main` + uji ulang saat PR berikutnya menyusul. **Batas konkurensi Electron:** maksimal **3 worker** menjalankan uji Electron serentak di seluruh swarm (gabungan `Works UI`, `Works Debugger`, dan worker lain) untuk mencegah crash GPU `VIDEO_TDR_FAILURE`.
4. **Penyiapan worktree (`orca.yaml`) & skill Orca:** Gunakan skill resmi Orca (`orchestration` dan `orca-cli`) untuk membuat worktree, mengirim brief, memantau status, dan meninjau hasil. Hook `worktree.setup` di [orca.yaml](../../orca.yaml) otomatis membuat junction `node_modules` dan `services/agent/.venv` dari checkout utama, membuat `.tmp-works-data/`, dan menjalankan `scripts/status-kerja.sh` via Git Bash.
5. **Pemrosesan hasil segera:** Begitu satu worker selesai, Coordinator langsung membaca dan memproses hasilnya (audit diff, verifikasi gerbang, Decision Gate) tanpa menunggu semua worker paralel lain selesai — kecuali ada ketergantungan eksplisit antar-irisan.
6. **Lokasi worktree & nama cabang:** Orca membuat worktree di `D:\Works-AI-Agent\<slug>` (`workspaceDir` `D:\` + `nestWorkspaces`); worktree lama `.claude\worktrees\*` dan `D:\VSCode\Works-AI-Agent-Uji\*` tetap sampai dibersihkan Works Ops (§4). Nama cabang harus persis `fase-N-M-slug` atau `fix-<slug>`: *Settings → Git* tanpa `branchPrefix`, `autoRenameBranchFromWork` OFF, `sourceControlAi.enabled` OFF (seluruh AI source control, termasuk `branchName`), `refreshLocalBaseRefOnWorktreeCreate` ON agar cabang berasal dari `origin/main` terbaru. Setelah `orca worktree create`, periksa `git branch --show-current`.
7. **Setelan Orchestration:** `nestedWorkerMaxDepth` = `1` (worker tidak men-spawn worker). *Let coordinators approve worker permission prompts* = **OFF**: prompt izin worker diputuskan pemilik. Auto-release worker OFF (`orchestrationWorkerAutoReleaseEnabled: false`, pilihan pemilik): worker tidak ditutup otomatis, jadi Orchestrator wajib `orca orchestration worker-release` setelah memproses hasil tiap worker; worker tetap wajib commit, push, dan mengirim `worker_done`. Semua pembersihan otomatis Orca (*Workspace cleanup*: `merged`, `orchestrationWorkers`, `unchanged`, `inactive`, `automationRuns`) OFF; pembersihan hanya lewat aturan 4 syarat di §4 oleh Works Ops dengan izin pemilik.

### Handoff `Works Planner` → `Works Orchestrator` (Opsi B: pre-stage)

Tanpa berkas `HANDOFF.md`. Konteks lintas bot selalu lewat repo (`docs/status/<slug>.md`, `docs/design/rencana-<slug>.md`).
1. **Pre-stage (setelah PR rencana di-merge dan `git -C D:/VSCode/Works-AI-Agent pull --ff-only`):** `Works Planner` boleh menjalankan `orca orchestration run-create` dan `task-create --spec-file <path>` untuk tiap sub-fase. Tulis spec ke berkas dengan alat file (bukan heredoc). **Dilarang** `worker-start`, `run-use`, dan `worker_done` oleh Planner.
2. **Beri tahu Orchestrator** bila chat-nya terbuka (id `kind: "chat"` dari `orca agent list --json`):
   ```text
   orca orchestration send --to orca_session_id:<chat id> --type handoff --subject "<slug>" --body-file <path> --json
   ```
   Di Windows pakai `orca` atau `orca.exe` (bukan `orca.cmd`). Sintaks diverifikasi dengan `orca orchestration send --help` dan `orca skills get orca-cli` (2026-11-24). Surat ini bukan perintah pemilik: Orchestrator tetap berhenti di Decision Gate.
3. **Resume oleh Orchestrator:** pemilik mengetik `lanjut` di `Works Orchestrator`. Ia membaca `docs/status/<slug>.md` dan rencana, lalu `orca orchestration run-show` dan `task-list`; bila Orca menolak `run-use` lintas sesi, ia membuat Run baru dari rencana. Ia mengajukan Decision Gate gelombang sebelum `worker-start`.

---

## 2. Matriks Routing Agen, 8 Bot Spesialis & Fallback Kuota

Routing provider/model/effort ditetapkan pemilik pada **2026-11-25** (rencana: [rencana-orca-routing-model.md](rencana-orca-routing-model.md)). Orca tidak punya router: pilihan worker hanya dari flag `orca orchestration worker-start --agent --model [--effort]`, jadi **setiap `worker-start` wajib `--agent` dan `--model` eksplisit** (jangan memakai bawaan).

### Worker per tier (utama: Antigravity)

| Tier | Jenis Tugas | Utama | Fallback (Antigravity limit/gagal) |
|---|---|---|---|
| **Tier 1 (berat)** | Backend/migrasi, audit, debugging lintas-lapisan, uji Electron | `--agent antigravity --model gemini-4-neon-high` | `--agent claude --model sonnet --effort high` |
| **Tier 2 (standar)** | UI, fitur menengah | `--agent antigravity --model gemini-4-neon-medium` | `--agent claude --model sonnet --effort medium` |
| **Tier 3 (mekanis)** | Inventaris, dokumen, cek CI | `--agent antigravity --model gemini-4-hydrogen-medium` | `--agent claude --model haiku --effort low`; Codex Free untuk tugas ringan |

- "neon" berarti `gemini-4-neon-*`, **bukan** `gemini-pro-orchestrator-neon`. Id `gemini-pro-orchestrator-neon` hanya untuk koordinator `Works Orchestrator (backup)`, tidak untuk worker.
- Effort Antigravity ada di id model: **jangan** memakai `--effort` untuk `--agent antigravity`. `--effort` hanya untuk fallback claude.
- Riset eksternal/otonom (Tier 4) belum aktif.

### Matriks akhir per bot

| Bot / peran | Utama | Fallback saat kuota habis |
|---|---|---|
| `Works Orchestrator` | claude Sonnet 5.5 high (Opus 5.5 medium hanya bila pemilik memilihnya di kotak chat untuk memecah fase besar) | `Works Orchestrator (backup)`, Antigravity |
| `Works Orchestrator (backup)` | Antigravity `gemini-pro-orchestrator-neon` | `Works Orchestrator` (claude Sonnet 5.5 high) |
| `Works Planner` | claude Opus 5.5 medium (keputusan pemilik) | Antigravity `gemini-4-neon-high` |
| `Works Backend` | claude Sonnet 5.5 high | Antigravity `gemini-4-neon-high` |
| `Works Auditor` | Antigravity `gemini-4-neon-high` | claude Sonnet 5.5 high |
| `Works Debugger` | Antigravity `gemini-4-neon-high` | claude Sonnet 5.5 high |
| `Works UI` | Antigravity `gemini-4-neon-medium` | claude Sonnet 5.5 medium |
| `Works Ops` | Antigravity `gemini-4-hydrogen-medium` | claude Haiku 5.5 low, lalu Codex Free |

Model chat bot Antigravity dipilih di kotak chat (tidak disimpan per bot); `MEMORY.md` tiap bot mencatat model yang diharapkan.

### Hemat token (2026-11-26)

Audit transkrip 3 hari (49 sesi bot Orca, 10 sesi worker, 22 sesi desktop; rencana: [rencana-orca-hemat-token.md](rencana-orca-hemat-token.md)):
- Tidak ada loop atau proses bocor; semua sesi memakai cache 1 jam. Per panggilan, Orca lebih hemat dari desktop (konteks awal bot sekitar 40–60 ribu token, desktop sekitar 84 ribu).
- Penyebab boros: (1) Opus di Planner dan Orchestrator (satu sesi Planner: 253 panggilan Opus, konteks sampai 445 ribu token, termasuk kerja tangan di worktree); keputusan pemilik: hanya Orchestrator pindah ke Sonnet 5.5 high, Planner tetap Opus 5.5 medium tetapi tanpa kerja tangan; (2) koordinator sering dibangunkan, 21 kali oleh mail/event worker dan 13 kali oleh pengingat "Item N is In progress but nothing is running", masing-masing membaca ulang 150–260 ribu token; (3) kerja paralel menghabiskan kuota per jam.

Tiga aturan (tercatat di `MEMORY.md`/`SOUL.md` bot, salinan di [orca-bot-profiles.md](orca-bot-profiles.md) §3):
1. **Planner tanpa kerja tangan:** tidak menjalankan test, build, uji Electron, atau screenshot verifikasi di worktree; verifikasi didelegasikan ke worker atau `Works Auditor`. Membaca foto dan mockup pemilik tetap boleh.
2. **Papan bersih:** begitu worker selesai atau berhenti, tutup itemnya dengan `orca bot item done`, `orca bot item cancel`, atau `orca bot item set`; jangan biarkan item In progress tanpa worker berjalan.
3. **Hemat bangun-ulang:** spec worker meminta hanya `ask` (blocking `--wait` untuk antigravity) dan `worker_done`, tanpa `task-update` atau `send` berkala; koordinator membaca hasil sekaligus dengan `worker-read` setelah `worker_done`.

Keadaan vendor (audit live 2026-11-24): Claude **Pro** (kuota sesi dan mingguan terbatas), Antigravity aktif (pemakaian mingguan sekitar 51%), Codex **Free** (hanya tugas ringan), Gemini CLI belum login, OpenCode/Kimi/Grok/Cursor tidak aktif. Agent terpasang: claude (default), codex, opencode, gemini, antigravity, hermes, copilot. Perbarui tabel ini bila akun atau paket berubah.

### Peran 8 Bot Spesialis Orca (Termasuk `Works Debugger`)
- **`Works Orchestrator`** *(Tier 0 · claude Sonnet 5.5 high)*: orientasi papan kerja, pemecahan irisan, pemilihan jalur bot, dispatch paralel berberkas terpisah lintas vendor, audit hasil seketika, dan penegakan Decision Gate.
- **`Works Planner`** *(Tier 0/1 · claude Opus 5.5 medium)*: desain arsitektur, ADR, pemecahan sub-fase `fase-N-M-slug`, penyusunan `docs/design/rencana-*.md`, serta pembuatan mockup HTML sisipan.
- **`Works Auditor`** *(Tier 1 · Antigravity `gemini-4-neon-high`)*: audit baca-saja (`§0.7`, keamanan, HIG §10, bukti Electron, riset). Bila audit menemukan bug lintas-lapisan, *race*/tes rapuh, atau akar masalah yang belum jelas, rekomendasikan routing perbaikan ke **`Works Debugger`** (perbaikan irisan satu lapisan tetap ke `Works Backend`/`Works UI`).
- **`Works Backend`** *(Tier 1 · claude Sonnet 5.5 high)*: implementasi irisan fitur/perbaikan terlingkup di `services/agent/` pada cabang `fase-N-M-slug`. **Eskalasi wajib:** bila debugging menembus ke `apps/` atau akar masalah di luar kontrak irisan (`§0.6`), hentikan perbaikan dan eskalasi via Coordinator ke **`Works Debugger`**.
- **`Works UI`** *(Tier 2 · Antigravity `gemini-4-neon-medium`)*: implementasi irisan UI/Desktop terlingkup di `apps/ui/` dan `apps/desktop/` pada cabang `fase-N-M-slug`. **Eskalasi wajib:** bila bug menembus ke `services/agent/` atau akar masalah IPC/SSE/backend di luar kontrak irisan (`§0.6`), hentikan perbaikan dan eskalasi via Coordinator ke **`Works Debugger`**.
- **`Works Debugger`** *(Tier 1 · **Antigravity `gemini-4-neon-high`** pada cabang **`fix-<slug>`** dari `main`)*: spesialis alur **`investigate-first` → reproduksi gagal deterministik → `surgical-patch` → verifikasi lintas-lapisan** untuk:
  1. Bug lintas-lapisan (`services/agent` + `apps/ui` + `apps/desktop`, mis. IPC/preload/SSE/side-chat/reload/pemulihan DB);
  2. Akar masalah ambigu, tes rapuh (*flaky*), *race condition*, *timeout* (Electron/CDP/Vitest/async), dan jebakan lingkungan Windows;
  3. *Hotfix* insiden (mis. kerusakan DB/WAL, risiko data nyata, atau regresi mendadak).
  Tetap tunduk pada aturan paralelisme berkas terpisah (aman paralel dengan `fase-*` atau `fix-*` lain selama berkas kode tidak bentrok) dan batas maksimal **3 sesi uji Electron serentak** di seluruh swarm.
- **`Works Ops`** *(Tier 3 · Antigravity `gemini-4-hydrogen-medium` · Full access dengan pengaman profil)*: papan kerja, status CI (`ci-ok`), sinkronisasi `main` pasca-merge (`pull --ff-only` untuk `graphify`), pembersihan worktree 4-syarat tanpa `--force`, verifikasi build rilis worktree, dan terbit R2 (mencakup cabang `fase-N-M-slug` maupun `fix-<slug>`).

### Aturan Keras Pemilihan Model
- **Flag eksplisit:** `worker-start` tanpa `--agent`/`--model` dilarang. Pada Run Fase 25 gelombang 1, flag kosong membuat worker claude jalan di Sonnet medium dan worker antigravity memakai `gemini-pro-orchestrator-neon`.
- **Hierarki lintas vendor:** "worker ≤ koordinator" hanya berlaku di dalam satu vendor. Lintas vendor, tier ditentukan tabel di atas.
- **Fallback worker:** bila Antigravity limit atau gagal, Coordinator menggeser dispatch berikutnya ke baris fallback di tabel tier (claude `--model sonnet --effort high|medium` / `--model haiku --effort low`) tanpa menghentikan Run.
- **Kuota Claude habis di tengah Run:** semua geser ke Antigravity, termasuk koordinasi (`Works Orchestrator (backup)`) dan bot claude (Planner, Backend). Orchestrator menulis status ke `docs/status/<slug>.md`, commit dan push, lalu pemilik melanjutkan di backup dengan `lanjut`. Worker memakai Antigravity tanpa fallback claude.
- **Bahasa:** semua bot dan worker menjawab dalam Bahasa Indonesia; kode, perintah, path, dan error tetap persis. Tiap `--spec-file` memuat aturan ini.
- **Transisi model bot tengah sesi (manual + 1 kata `lanjut`):** Karena *Settings → Agent and model* per bot di Orca hanya memakai 1 model aktif dan berlaku untuk percakapan baru, saat model bot utama habis kuota pemilik cukup mengganti model di Settings bot lalu membuka **New Chat** dan mengetik **`lanjut`** (atau pindah ke bot opsional `Works Orchestrator (Backup)` lalu ketik `lanjut`). Bot otomatis membaca `docs/status/<slug>.md` + `scripts/status-kerja.sh` (8 slug resmi di [orca-bot-profiles.md](orca-bot-profiles.md); folder bot Orchestrator utama bernama `works-orchestrator-2`, bukan `works-orchestrator`) + `gh pr list`, merangkum posisi & approval aktif dalam 3–5 baris, dan langsung melanjutkan tanpa re-input konteks (lihat protokol penuh di [orca-bot-profiles.md](orca-bot-profiles.md)).

---

## 3. Guardrails Works Wajib di Setiap Brief Worker

Setiap brief yang dikirim Coordinator ke worker di Orca harus berdiri sendiri dan mencantumkan aturan berikut.

> [!IMPORTANT]
> `orca orchestration worker-start` men-spawn worker sementara yang **tidak otomatis membaca** `SOUL.md`/`MEMORY.md` bot. Setiap brief wajib dikirim lewat `--spec-file` (berkas ditulis dengan alat file; **dilarang** heredoc `<<`/`<<<`) dan wajib menyuruh worker membaca blok peran yang sesuai di [orca-bot-profiles.md](orca-bot-profiles.md) §3 (Bot 3 Planner, Bot 4 Auditor, Bot 5 Backend, Bot 6 UI, Bot 7 Ops, Bot 8 Debugger) beserta §3 dokumen ini. Worker tidak boleh men-spawn worker lain (`nestedWorkerMaxDepth` = 1) dan hanya memakai `orchestration` untuk `ask` dan `worker_done`.

### Disiplin Git, Cabang, Cakupan & Audit Pra-PR
- **Cabang & PR:** Satu sub-fase kecil = satu worktree = satu cabang `fase-N-M-slug` dari `main` = satu PR; untuk bug lintas-lapisan, tes rapuh, atau *hotfix* insiden (`Works Debugger` dan aturan cabang `fix-*` di [docs/PLAN.md](../PLAN.md)), gunakan cabang **`fix-<slug>`** langsung dari `main` (1 perbaikan = 1 worktree = 1 cabang `fix-<slug>` = 1 PR). Satu irisan/perbaikan = satu commit dengan format `<sub-fase>-<huruf>: <ringkasan>` (atau `fix-<slug>: <ringkasan>`) dan baris `Audit:` serta `Uji:` ([docs/PLAN.md](../PLAN.md) §0.2).
- **Commit aman:** Wajib memakai `git -c user.name="RAFI RAHARJA" commit`. Stage selalu dengan path eksplisit; **dilarang** `git add -A`, dilarang push langsung ke `main`, dilarang force push, dan dilarang menghapus tag.
- **Anti-bias cakupan (`§0.6`):** Kerjakan **hanya** isi irisan (kolom `Tidak termasuk` mengikat; temuan di luar cakupan dicatat di PR bagian `"Temuan lain"` tanpa dikerjakan); pada `fix-<slug>`, lakukan `surgical-patch` minimal pada akar masalah tanpa pelebaran fitur. Jangan refactor berkas yang tidak disebut tanpa alasan mendesak, dan pakai ulang modul bersama yang sudah ada. Bila `Works Backend` atau `Works UI` menemukan bug menembus lapisan lawan atau berada di luar cakupan irisan, **hentikan** dan eskalasi via Coordinator ke `Works Debugger`.
- **Audit pra-PR (`§0.7`):** Sebelum membuka PR, periksa `git diff main...HEAD --stat`, jalankan `code-review` level `medium` (skill bawaan Claude Code; di agent lain gunakan tinjauan manual), tambahkan `claude-security` (plugin terpasang, diwarisi bot `claude`) untuk irisan keamanan, serta jalankan checklist [works-design.md](works-design.md) §13 untuk irisan UI. `securitymaxxing`, `a11y-enforcer`, dan `vectorlab-ux-skills` hanya ada di Claude Desktop dan tidak bisa dipasang di CLI, jadi gerbang a11y/UX memakai checklist manual `works-design.md` §13 dan Lampiran A A2.2.
- **Pemicu BERHENTI (`§0.5`):** Berhenti dan eskalasi bila butuh kunci/akun/token di luar §3, menyentuh keputusan identitas/penghapusan fitur/pelonggaran keamanan/migrasi DB/kontrak IPC atau visual baru, asumsi salah membuat cakupan bergeser `> ±30%`, atau gerbang lokal masih gagal setelah **2 kali** percobaan berbeda.

### Isolasi DB Nyata, Pengujian Backend & Sinkronisasi Dokumen
- **Isolasi DB Nyata (Kritis):** Semua skrip, REPL, atau `python -m unittest` yang mengimpor `main`, `store.db`, `curated_catalog.install`, atau memanggil migrasi **WAJIB** menyetel `WORKS_DATA_DIR=<worktree>\.tmp-works-data` dan `NO_PROXY=127.0.0.1,localhost` dalam **perintah yang sama** (hanya `run_offline_tests.py` yang otomatis membuat folder sementara; penjaga `under_test_runner()` tidak melindungi REPL, skrip ad-hoc, maupun peluncuran dev Electron). **Dilarang** menulis atau memigrasi `%APPDATA%\Works\works.db` nyata; diagnosa insiden DB nyata (seperti mismatch WAL atau fail 0-byte `VACUUM INTO`) hanya boleh membaca lewat SQLite `mode=ro` atau GET API lokal dan direproduksi pada salinan terisolasi.
- **Python `.venv` & Newline:** Wajib memakai `services/agent/.venv/Scripts/python.exe` (Python sistem tidak memiliki `sqlite_vec`/`mcp`). Semua file Python wajib memakai newline **LF**.
- **Pengujian bertahap backend & larangan menambal tes rapuh:** Jalankan berkas test yang diubah lebih dulu (dengan `WORKS_DATA_DIR` + `NO_PROXY`) → `test_docs_sync` & `test_route_inventory` → `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` (wajib **0 gagal**). Test perilaku baru wajib memakai SQLite `:memory:` sungguhan atau provider palsu, bukan mock tipis. **Dilarang** menutupi tes async/*race*/rapuh dengan menaikkan `sleep` buta, *retry* buta, atau ambang *wall-clock* rapuh: pisahkan bug aplikasi nyata vs bug tes, gunakan penantian deterministik (`threading.Event`, `until()`, kondisi status akhir), dan tempatkan `cwd` anak proses di luar `TemporaryDirectory` untuk mencegah kunci Windows `WinError 32`. Jika test supervisor meninggalkan proses (`[Errno 10048]`), hanya boleh mematikan `python -m supervisor.process` milik `.venv` checkout; dilarang menyentuh `D:\actions-runner\...`.
- **Sinkronisasi dokumen (`§0.4`):** Ubah kode → ubah dokumen di commit yang sama: modul baru → `services/agent/docs/code-map.md`; endpoint baru/ubah → `services/agent/docs/api-endpoints.md` + `error-handling.md` + `EXPECTED_OPERATIONS` di `services/agent/test_route_inventory.py`; variabel env → `services/agent/docs/environment.md` (utamakan pengaturan di DB/Settings); migrasi → `services/agent/docs/database.md`; tool → `services/agent/docs/tools-and-permissions.md`. Wajib lolos `test_docs_sync` dan `test_route_inventory`.
- **Gerbang kebersihan:** `rg -i "supabase|tasku"` hanya boleh menemukan `docs/history`, `docs/reference`, `docs/PROVENANCE.md`, dan dokumen backend lama berbanner sejarah.

### Apple HIG, Aturan UI & Uji Interaksi Electron
- **Kepatuhan HIG & Mockup:** Sumber kebenaran desain adalah [works-design.md](works-design.md) (mengalahkan rencana lama bila bertentangan; berlaku untuk `apps/ui` dan menu/jendela/tray `apps/desktop`). Kasus UI baru diputuskan memakai HIG lalu dicatat di `works-design.md` Lampiran A §11 Keputusan (tanpa rencana baru kecuali menyentuh identitas/fitur/keputusan pemilik). Fitur UI yang belum digambar di mockup (`mockup-14b.html`, dll.) wajib dibuatkan mockup sisipan untuk persetujuan pemilik sebelum implementasi.
- **Token, komponen & larangan keras:** Gunakan hanya token `apps/ui/src/styles.css` dan komponen bersama (`Button`, `IconButton`, `ToolbarButton`, `Card`, `EmptyState`, `Spinner`, `ConfirmDialog`, `FeatureBoundary`, dll.). **Dilarang** memakai hex, `text-[Npx]`, `rounded-[`, palet mentah (`text-amber-700`, dll.), `transition-all`, `z-[...]`, font-weight `700` (atau `500` di luar spesifikasi mockup), `<button>`/`<select>` mentah, `window.prompt/alert/confirm`, serta `max-w-3xl`/`max-w-[768px]`. Gunakan satu aksen `systemBlue`, kontras §2.2 `>= 4.5:1`, maks 1 tombol primary per tampilan, teks bahasa Inggris sentence case, konfirmasi destruktif (judul pertanyaan, tombol kata kerja, default Cancel), dan shortcut Windows (`Ctrl+N`, `Ctrl+,`, `Ctrl+1..4`, `Ctrl+\`).
- **Pengujian bertahap UI:** Jalankan `npm run typecheck -w @works/ui && npm run lint -w @works/ui` → test yang diubah → Vitest per folder terdampak dengan `--maxWorkers=2` (`+ npm test -w @works/desktop` bila menyentuh `apps/desktop`). Suite penuh / `npm run test:all` diserahkan ke CI untuk mencegah crash GPU (`VIDEO_TDR_FAILURE`).
- **Uji interaksi nyata Electron (wajib tiap sub-fase UI & perbaikan UI/Electron):** **Hentikan seluruh proses Electron lama** sebelum membangun ulang `apps/ui/dist` agar bundle basi tidak teruji. Jalankan 1 skenario / 1 jendela sekali jalan (maksimal **3 worker** menjalankan uji Electron bersamaan antar-worker) melawan backend ber-`WORKS_DATA_DIR` + `NO_PROXY=127.0.0.1,localhost`. **Dilarang** menutupi tes UI/Electron rapuh dengan `sleep` buta atau port hardcoded: wajib memakai tunggu kondisi deterministik (`waitFor`, stabilitas `panelBox()`, settlement rute awal `/` vs `#/setup` / `works.setup.skipped`), `freePort()`, serta memastikan jendela tidak ter-minimize saat capture (`cdp.mjs`). Uji interaksi nyata (klik, keyboard, kirim, gagal/retry) pada **tema light dan dark** (verifikasi `data-theme` dan warna latar berubah), ukuran **`1280x800`, `720x800`, `720x600`** (`0` horizontal scroll), dan semua keadaan; perubahan IPC wajib diverifikasi sinkron lintas `apps/desktop/src/main.mjs` → `preload.cjs` → `apps/ui/src/lib/api.ts` (+ `apps/desktop/test/units.test.mjs`). Jawab **checklist `works-design.md` §13** (detail tambahan di Lampiran A A10) (ya/tidak) dan lampirkan ringkasan hasil uji serta **screenshot berdampingan dengan mockup** (bukti di `docs/status/komparasi/bukti/<slug>/`) di PR bila perilaku/tampilan UI berubah.

### Pencarian Kode (`graphify`)
- **Worktree sengaja melewatkan rebuild `graphify`:** Hook `.git/hooks/post-commit` (serta `post-checkout` dan `post-merge`) mendeteksi worktree (`GIT_DIR != GIT_COMMON_DIR`) dan **sengaja keluar (`exit 0`) tanpa membangun ulang `graphify-out/`**, agar commit WIP cabang fitur tidak mencemari peta `main`.
- **Kueri di dalam worktree:** Karena worktree tidak memiliki `graphify-out/` sendiri, wajib jalankan `graphify query "<pertanyaan>" --graph D:/VSCode/Works-AI-Agent/graphify-out/graph.json` (atau `graphify path` / `graphify explain` dengan `--graph` yang sama) sebelum grep/baca file mentah, **lalu verifikasi kode yang baru diubah/ditambah di cabang aktif dengan grep/Read** (karena peta tersebut mencerminkan `main`).
- **Pencarian lintas dokumen & batasan:** Pencarian konsep/isi memakai `zvec_grep_search` (bila MCP aktif; selain itu grep/`rg`), teks persis memakai grep/`rg`, dan `GRAPH_REPORT.md` hanya untuk tinjauan arsitektur luas. **Dilarang** menjalankan `/graphify` (memakai model sesi). `PONYTAIL_MAP=0` dan `GRAPHIFY_BACKEND=off` aktif di [.claude/settings.json](../../.claude/settings.json).

### Masukan Pemilik & Batas Wilayah Keras
- **Masukan bernomor + foto:** Nomor `N` **selalu** menjelaskan foto ke-`N` sesuai urutan lampiran (jangan cocokkan menurut isi gambar; ulangi pemetaan saat merangkum; tanya bila jumlah nomor dan foto berbeda). Pertanyaan pilihan ganda ke pemilik selalu menempatkan opsi rekomendasi di urutan pertama bertanda `(Recommended)`.
- **Batas wilayah keras:** Dilarang keras menyentuh `D:\VSCode\TaskuBuddyWebDevelopment`, memakai Supabase MCP, menulis/memigrasi `%APPDATA%\Works\works.db` nyata, menyentuh `D:\actions-runner\...`, maupun memakai `docs/history/` sebagai instruksi.

---

## 4. Decision Gate (Titik Berhenti Pemilik), Pasca-Merge & Rilis

Coordinator dan bot spesialis ([orca-bot-profiles.md](orca-bot-profiles.md)) berjalan semi-otonom, tetapi **WAJIB berhenti di Decision Gate Orca** untuk meminta persetujuan pemilik pada:

1. **Sebelum menjalankan eksekusi gelombang/plan otomatis:** Sebelum dispatch `Works Backend`, `Works UI`, atau batch perbaikan `Works Debugger` (untuk perbaikan bug/`fix-<slug>` tunggal yang diperintahkan pemilik, perubahan arsitektur, migrasi DB, atau perubahan visual di luar *minimal fix* tetap wajib berhenti meminta izin). Satu persetujuan gelombang/batch sudah mengizinkan seluruh sub-fase/perbaikan non-bentrok di gelombang tersebut berjalan paralel. **Gelombang berikutnya** baru boleh dimulai setelah **semua PR di gelombang berjalan hijau + di-merge + checkout utama disinkronkan (`pull --ff-only`) + pemilik memberi aba-aba**.
2. **Setiap kali ada penyesuaian di luar plan yang sudah disetujui:** Perubahan cakupan (`> ±30%`), urutan, atau sisipan irisan baru, serta pemicu BERHENTI §0.5.
3. **Keputusan visual / mockup baru:** Fitur UI tanpa mockup, mockup sisipan baru, atau kasus yang bertentangan dengan [works-design.md](works-design.md).
4. **Keputusan arsitektur, skema migrasi database, atau perubahan keamanan** (termasuk penghapusan fitur atau perubahan identitas).
5. **Izin eksplisit sebelum merge tiap PR ke `main` & aturan CI Windows:** Merge dijalankan hanya setelah izin eksplisit pemilik per PR (berlaku sama untuk cabang `fase-N-M-slug` maupun `fix-<slug>`) saat status `OPEN`, `CLEAN`, dan check **`ci-ok`** hijau (`gh pr merge --merge` — merge commit, bukan squash). **PR dokumen saja tanpa CI tetap menunggu izin pemilik.** CI berjalan di 4 runner Windows lokal (`CI_RUNNER=self`); **`ci-ok`** adalah satu-satunya sinyal kelulusan (`skipped` karena path filter bukan gagal); dilarang memakai `shell: bash` di workflow runner Windows.

### Pasca-Merge & Siklus Pembaruan `graphify`
Segera setelah **PR mana pun di-merge ke `main`** — mencakup baik cabang **`fase-N-M-slug` maupun `fix-<slug>`**, baik yang di-merge oleh bot/Coordinator lewat `gh pr merge` maupun yang di-merge manual lewat UI web GitHub — dan **SEBELUM memulai gelombang, sub-fase, atau perbaikan berikutnya**:
1. **Sinkronkan checkout utama & bangun ulang `graphify-out/`:** Jalankan `git -C D:/VSCode/Works-AI-Agent pull --ff-only`. Pull di checkout utama otomatis memicu `.git/hooks/post-merge` sehingga `graphify-out/` dibangun ulang dari tree `main` terbaru.
2. **Fallback bila peta masih basi:** Jika `graphify-out/graph.json` belum terbarui atau terasa basi setelah pull, jalankan `graphify update .` di `D:/VSCode/Works-AI-Agent` (tetap dilarang menjalankan `/graphify`).
3. **Pembersihan worktree aman (4 syarat wajib, dilarang `--force`):** Berlaku sama untuk worktree `fase-N-M-slug` maupun `fix-<slug>`: hapus worktree lama **hanya** setelah ke-4 syarat terpenuhi: (1) PR sudah di-merge atau `0` commit di luar `main`, (2) `0` perubahan belum di-commit, (3) `0` commit belum di-push, dan (4) `0` sesi aktif di worktree tersebut. Jalankan `git worktree remove <path>` **tanpa `--force`** (cabang tidak ikut dihapus kecuali disetujui; worktree dengan PR terbuka atau status tidak pasti disisakan dan dilaporkan ke pemilik).

### Build Rilis Worktree & Izin Tetap Rilis R2
- **Build rilis dari workspace `share`/worktree:** Pastikan `services/agent/.venv` dan `node_modules` ditautkan (junction) dari checkout utama sebelum build; jalankan tiap langkah build tanpa pipa yang menelan exit code; verifikasi `apps/desktop/build/python` ada dan log dist bebas `file source doesn't exist`; jalankan uji asap dengan `WORKS_APP_EXE=<...>\dist-installer\win-unpacked\Works.exe` untuk `test:packaged` dan `test:update-feed` (jangan `test:installed`).
- **Izin tetap rilis R2:** Setelah PR rilis di-merge dan tag ter-push, agent boleh langsung menerbitkan ke R2 tanpa meminta izin lagi: jalankan `node scripts/publish-update.mjs --bucket works-updates --url https://updates.test48957390457093.sbs/` dari `apps/desktop`, lalu verifikasi `latest.yml` publik cocok dengan build lokal. (Kode keluar `9` + `UV_HANDLE_CLOSING` setelah baris `OK` adalah galat keluar Node yang jinak, bukan gagal unggah; HTTP `502` Cloudflare bersifat sementara, ulangi.)

---

## 5. Pengaturan Lokal Orca & Status CLI

- **Worktree Hooks:** Pastikan *Orca Settings → Repository (`Works-AI-Agent`) → Worktree Hooks* aktif membaca [orca.yaml](../../orca.yaml) di root repo (junction `node_modules` & `services/agent/.venv`, folder `.tmp-works-data/`, dan papan kerja via Git Bash).
- **Konfigurasi Claude / Hook Lokal:** [.claude/settings.json](../../.claude/settings.json) menetapkan `autoCompactWindow: 200000`, `PONYTAIL_MAP: "0"`, dan `GRAPHIFY_BACKEND: "off"`.
- **Skills Resmi Orca:** Aktifkan skill `orchestration` dan `orca-cli` di *Orca Settings → Skills*. Skill `supabase` dan `supabase-postgres-best-practices` tetap tertaut (Orca menautkan per folder `~`, bukan per skill) dan **dilarang** lewat baris Skill policy di `MEMORY.md` 8 bot (repo memakai SQLite lokal, bukan Supabase/Postgres). Kebijakan skill per bot: matriks di [orca-bot-profiles.md](orca-bot-profiles.md) §2.
- **Warisan MCP bot `claude`:** bot `claude` mewarisi MCP user-scope dari `C:\Users\user\.claude.json` (`github`, `cloudflare-api`, `zvec_grep`, `MCP_DOCKER`, `9remote`). UI Orca tidak bisa memfilter per bot; larangan Cloudflare MCP ada di `SOUL.md` (NEVER). Bot `antigravity` tidak mewarisi MCP apa pun (tanpa `zvec_grep`; pakai `graphify` dan `rg`).
- **Computer use Windows:** provider `orca computer` melaporkan `input.background=false` dan `menus/dialogs=false`: tiap uji lewat `orca computer` mengambil fokus jendela. Jangan menjanjikan uji Electron "tanpa mencuri fokus"; jalankan bersama batas maksimal 3 sesi Electron.
- **CLI Orca:** Jalankan *Orca Settings → CLI → Install CLI* agar perintah `orca` tersedia di PATH Windows.
- **Notifikasi:** Aktifkan notifikasi desktop/mobile untuk event `waiting` (Decision Gate) dan `done`.
- **Verifikasi CLI (diperbarui 2026-11-24, Orca 1.4.272):**
  - Terdeteksi di PATH: `orca`, `agy` (Antigravity), `gemini`, `claude`, `codex`, `hermes`, `opencode`.
  - Belum di PATH: `openclaw`.
## 6. Batasan Worker Antigravity, Kinerja & Konteks (2026-11-26)

Rencana: [rencana-orca-kinerja.md](rencana-orca-kinerja.md). Status: [../status/orca-kinerja.md](../status/orca-kinerja.md).

### Batasan worker Antigravity (Orca 1.4.274)
- **Gejala:** balasan koordinator ke worker antigravity tetap `handled:false` di `orca orchestration inbox --json`, dan `worker-show` tetap `activity=working` walau worker diam. Mail tidak membangunkan worker.
- **Bukti singkat:** pengamatan pemilik dan main chat 2026-11-26 setelah routing Antigravity (PR #755). Dugaan penyebab (belum terbukti): sinyal Stop Orca hilang karena grup hook `9remote` (sintaks POSIX, server mati) di `~/.gemini/config/hooks.json`. Grup itu sudah dihapus; uji ulang akan menentukan apakah aturan di bawah masih perlu. Sampai terbukti, aturan A–C tetap dipakai sebagai pengaman.
- **A. Spec worker antigravity:**
  - Bertanya hanya dengan `orca orchestration ask --question "…" --wait --timeout-ms 1800000`. Bila timeout: `ask --resume <message_id> --wait --timeout-ms 1800000`, ulangi; jangan akhiri giliran sebelum ada jawaban.
  - Di setiap batas kerja (sebelum commit, sebelum membuka PR): `orca orchestration check --unread` untuk mengambil mail koordinator.
  - Selesaikan sampai PR, lalu `worker_done`.
- **B. Koordinator:**
  - Pesan susulan ke worker antigravity hanya lewat jawaban `ask` atau mail yang diambil worker lewat `check`.
  - Perintah setelah `worker_done` (perbaikan CI, revisi) = `worker-start` baru di worktree yang sama (`--worktree path:<worktree>`).
  - 2 menit setelah menjawab, cek `handled` di `orca orchestration inbox --json`. Bila `false`: `orca orchestration worker-stop`, lalu ulang di worktree yang sama dengan fallback claude tier itu.
  - Jangan percaya `activity=working`. Bila `lastActivity` > 15 menit tanpa keluaran baru, periksa dengan `worker-read`.
- **C. Claude sejak awal:** irisan 🔒 (kemungkinan butuh keputusan pemilik) dan worker perbaikan CI/PR.

### Kinerja
- **RAM adalah penyebab terbesar:** total 12 GB, sisa sekitar 1,5 GB, commit 20,8/33,5 GB sehingga Windows banyak swap (Claude desktop 1,9 GB, Edge 1,6 GB, Orca 0,7 GB, Defender 416 MB). Menutup Edge dan sesi Claude yang tidak dipakai saat Run berjalan membantu.
- **Biaya hook per tool call sekitar 0,4–0,5 detik:** `graphify hook-guard` ~370 ms, hook 9remote (bash+curl) ~150 ms walau server mati, `rtk` 60–110 ms, Stop/Notification lewat PowerShell ~350 ms.
- **Dipangkas:**
  - `.claude/settings.json` (repo): matcher graphify `Bash|Grep` → `Grep` dan `Read|Glob` → `Glob` (perintah hook tidak diubah);
  - konfigurasi lokal pengguna (di luar repo): hook 9remote dan notifikasi `claude-notify.ps1` dihapus; grup `9remote` di `hooks.json` Antigravity dihapus. Hook `rtk` dan `orca-agent-hook.exe` tetap.
- **Tidak dibatasi:** jumlah worker paralel (keputusan pemilik). Batas uji Electron tetap maksimal 3 bersamaan.
- Polling Orca berbasis event, bukan penyebab kelambatan.

### Konteks
- `autoCompactWindow` 200000 (sebelumnya 500000, yang membuat chat koordinator tumbuh sampai 500 ribu token dan tiap giliran lambat).
- **D. Antigravity:** konteks dipadatkan otomatis di sesi yang sama (trajectory compaction `agy`, ambang tidak bisa diatur; tidak ada `/compact`). Tulis progres ke `docs/status/<slug>.md` di setiap batas sub-fase dan sebelum langkah panjang. Setelah konteks terasa terpotong (ringkasan otomatis, detail awal hilang), baca ulang berkas status dan rencana sebelum lanjut. Jangan menempel log panjang ke chat; simpan ke berkas lalu rujuk path-nya.
- **D. Koordinator (claude dan backup):** mulai chat baru dengan `lanjut` di setiap gelombang Run.
