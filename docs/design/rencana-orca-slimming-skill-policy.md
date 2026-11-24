# Rencana Terbuka: Slimming Profil Bot Orca, Kebijakan 34 Global Skills, Handoff Langsung & Sinkronisasi Engine

- **Status:** Rencana terbuka — menunggu keputusan pemilik sebelum eksekusi perubahan
- **Tanggal audit:** 2026-11-24 WIB
- **Baseline git:** `main @ 36eb9944`; PR terbuka `#742` (`chore-orca-prestage-brief @ 4880d759`, status `OPEN`, `CLEAN`, belum di-merge)
- **Berkas target status alur:** `docs/status/orca-slimming-skill-policy.md`

---

## 1. Ringkasan Eksekutif & Verdict

1. **`docs/design/orca-bot-profiles.md`, `docs/design/orca-workflow.md`, dan ke-7 pasang blok `SOUL.md`/`MEMORY.md` perlu diperbarui pasca-PR #742.** Audit baca-saja terhadap 34 global skills (`C:\Users\user\.agents\skills`), plugin terpasang, berkas konteks per-engine, output runtime `orca.exe`, dan PR #742 menemukan:
   - Instruksi toggle *Settings -> Skills* per bot tidak sesuai cara kerja Orca: ke-34 global skills otomatis masuk ke semua bot (`~ (34 skills)`), dan halaman *Orchestration skill* melaporkan `Agent coverage: All 6 detected agents have the skill.`
   - Lima nama skill wajib yang tercantum di profil dan workflow ternyata tidak terpasang ("skill hantu").
   - Total **7.562 kata** pada 14 blok `SOUL.md`/`MEMORY.md` (dalam dokumen gabungan **13.694 kata**) mengandung pengulangan lintas bot masif (**~62,4%** berpotensi dipangkas menjadi **~2.840 kata**), sehingga aturan tripwire kritis tenggelam (*lost-in-the-middle*).
   - Kebocoran bias dari plugin global `ponytail full` dan `caveman` terbukti aktif langsung pada Home Chat bot di mesin pemilik.
   - Kesenjangan visibilitas antar-engine menyebabkan Codex CLI hanya membaca `AGENTS.md` (23 baris / 423 kata) dan melewatkan `CLAUDE.md`, `GEMINI.md`, serta `apps/ui/GEMINI.md`.
2. **Koreksi penting dari 6 screenshot UI *Orchestration skill* dan verifikasi CLI `orca.exe`:**
   - **Bot-to-bot handoff langsung ternyata bisa:** Semua Home Chat bot yang sedang terbuka muncul pada `orca.exe agent list --json` dengan `kind: "chat"` dan `orcaSessionId` masing-masing (`Works Planner` di `claude`, 6 bot lain di `antigravity`). Artinya `Works Planner` dapat mengirim handoff langsung ke chat `Works Orchestrator` via `orca.exe orchestration send --to orca_session_id:<id> --type handoff --body-file ... --json`, dengan `HANDOFF.md` + `lanjut` tetap sebagai cadangan bila chat Orchestrator tertutup.
   - **Pengaman runtime di UI Orca:** Pengaturan `Nested worker depth` saat ini bernilai `2` dan harus diubah ke `1` agar *dispatched worker* tidak dapat men-spawn *worker* bertingkat di level runtime Orca.

---

## 2. Temuan Audit Terverifikasi

### 2.1 Inventaris 34 Global Skills (`C:\Users\user\.agents\skills`) & Plugin Aktif

Di *Works Planner / Settings / Skills*, Orca otomatis memuat `~ (34 skills)` dari `C:\Users\user\.agents\skills\*\SKILL.md` ke setiap bot dan worker tanpa pemasangan per bot. Dari 34 skill tersebut, **32/34 tidak memasang `disable-model-invocation: true`** (hanya `ultracave` dan `megacave` yang membatasi pemanggilan otomatis oleh model):

| Kelompok | Jumlah | Daftar Skill & Catatan Verifikasi |
|---|---:|---|
| **Orca** | 3 | `orchestration`, `orca-cli`, `orca-computer-use` (semua bertanda `Agents: Antigravity, Claude, Gemini, Shared (.agents)`) |
| **Engineering** | 6 | `investigate-first` (16L/92w), `lean-build` (18L/152w), `migration` (17L/104w), `safe-refactor` (16L/92w), `surgical-patch` (16L/93w), `verify-and-stop` (16L/98w) |
| **Cavecrew** | 1 | `cavecrew` (mendefinisikan subagen `cavecrew-investigator`, `cavecrew-builder`, `cavecrew-reviewer`) |
| **Caveman lokal/suara** | 9 | `caveman`, `ultracave` (`disable-model-invocation: true`), `megacave` (`disable-model-invocation: true`), `caveman-commit`, `caveman-compress`, `caveman-explore` (`model: haiku`), `caveman-help`, `caveman-review`, `caveman-stats` |
| **Caveman Cloud SaaS** | 6 | `caveman-discover`, `caveman-evidence-review`, `caveman-learn`, `caveman-manage`, `caveman-optimize`, `caveman-setup` |
| **Ponytail** | 6 | `ponytail` (`argument-hint: "[lite|full|ultra|off]"`), `ponytail-audit`, `ponytail-debt`, `ponytail-gain`, `ponytail-help`, `ponytail-review` |
| **Supabase / Postgres** | 2 | `supabase` (149L/1.778w), `supabase-postgres-best-practices` (64L/436w) |
| **Meta** | 1 | `find-skills` |

Selain 34 global skills, `~/.claude/plugins/installed_plugins.json` memasang **`ponytail@ponytail`** (`ponytail-help/SKILL.md:51` default `full` aktif otomatis tiap sesi; `.claude/settings.json:4` baru mematikan `PONYTAIL_MAP: "0"`, belum `PONYTAIL_DEFAULT_MODE`) dan **`caveman@caveman`** (`caveman-help/SKILL.md:42` default `caveman` aktif otomatis).

### 2.2 Instruksi UI Skills yang Keliru di PR #742

1. **`docs/design/orca-bot-profiles.md:109` (`§2` baris `Tools / Skills`) & `:571` (`§4` langkah 3):**
   - Menyuruh pemilik mengaktifkan `orca-cli` per bot, menambahkan `orchestration` penuh ke `Works Orchestrator`, dan *"aktifkan `orchestration` khusus `run-create`/`task-create` saja untuk Bot 2 `Works Planner` — tanpa `worker-start`"* melalui UI Settings.
   - Mencampur biner host (`Git Bash`, `gh`) sebagai entri `Tools / Skills`.
   - **Fakta:** Tidak ada toggle UI per bot untuk menyembunyikan `orchestration` / `orca-computer-use` atau membatasi subperintah `worker-start` pada Bot 2. Pembatasan peran wajib berada di `SOUL.md`, `MEMORY.md`, `--spec-file`, serta pengaturan runtime Orca `Nested worker depth = 1`.
2. **`docs/design/orca-workflow.md:132` (`§5 Skills Resmi Orca`) & `:14` (`§1` langkah 4):**
   - Baris 132 berbunyi *"Aktifkan skill `orchestration` dan `orca-cli` di Orca Settings -> Skills"*, padahal keduanya otomatis termuat global (`~ (34 skills)`).
   - Baris 14 meminta Koordinator memakai `orchestration` dan `orca-cli` tanpa peringatan kebocoran `orchestration` ke Bots 2–7/worker dan tanpa batas `orca-cli` terhadap Electron CDP serta `git worktree remove` 4-syarat.

### 2.3 Lima Skill Hantu (Tidak Terpasang di Mesin Lokal)

Lima nama skill yang diwajibkan pada PR #742 **tidak ditemukan** di `C:\Users\user\.agents\skills`, `~/.claude/plugins/installed_plugins.json`, `~/.agents`, maupun `~/.codex` (`code-review` hanya ada sebagai folder marketplace yang belum diinstal di `~/.claude/plugins/marketplaces/claude-plugins-official/`):

- **Lokasi terdampak:** `orca-bot-profiles.md:292-293` (Bot 3 `Works Auditor`), `:346` (Bot 4 `Works Backend`), `:414` (Bot 5 `Works UI`), `:538` (Bot 7 `Works Debugger`), dan `orca-workflow.md:79` (`§3` `§0.7`).
- **Daftar 5 skill hantu:**
  1. `code-review`
  2. `securitymaxxing:diff`
  3. `a11y-enforcer:a11y-check`
  4. `a11y-enforcer:contrast`
  5. `vectorlab-ux-skills:ux-audit`
- **Dampak & pengganti:** Bot (terutama worker Codex dan Antigravity) dapat membuang giliran atau gagal mencari skill yang tidak ada. Ganti seluruh rujukan wajib dengan pemeriksaan repo eksplisit (`git diff main...HEAD --stat`, `rg`, traversal/`untrusted.py`/`permissions.py`/422-secret, HIG `§10` 17 butir & `§2.2` kontras `>= 4.5:1`) ditambah skill terpasang (`verify-and-stop`, `investigate-first`).

### 2.4 Bukti Runtime Langsung Orca & 6 Screenshot *Orchestration skill* UI Pemilik

#### A. Koreksi Bot-to-Bot Handoff (`orca.exe skills get orca-cli` + `orca.exe agent list --json`)

Pemeriksaan `orca.exe skills get orca-cli` dan `orca.exe agent list --json` menunjukkan seluruh 7 Home Chat bot aktif terdeteksi sebagai sesi chat ber-ID persisten (`orcaSessionId`, tetap sama lintas `/clear`):

| Bot Workspace | Engine (`agent`) | `kind` | `orcaSessionId` Terdeteksi | Bukti Status / Bias pada `lastAssistantMessage` |
|---|---|---|---|---|
| `Works Planner` | `claude` | `chat` | `c394e774-d9c5-4b29-b801-b6e7d3fe6fcd` | *"Ponytail full and caveman both on. Which project or work should I plan first?"* |
| `Works Auditor` | `antigravity` | `chat` | `8053ce73-0578-47bc-9156-cc9c0baee803` | *"Active. Send task."* |
| `Works Backend` | `antigravity` | `chat` | `785f351f-7ab9-406c-979e-cc19d8e380c0` | *"Active: caveman, ponytail full. Ready for task..."* |
| `Works Debugger` | `antigravity` | `chat` | `0b91d7b0-de54-42b5-b0dc-467c26f4eb7f` | *"Active. What bug or task should I work on?"* |
| `Works Ops` | `antigravity` | `chat` | `f4d02d5f-1258-42a0-a7aa-6e8cdbfd2876` | *"Both active. Terse replies, smallest complete change..."* |
| `Works UI` | `antigravity` | `chat` | `58e7103d-039f-498b-ad04-e44e0646a0f8` | *"Active: `caveman`, `ponytail full`. Ready for task..."* |
| `Works Orchestrator (backup)` | `antigravity` | `chat` | `5579b307-9dac-4cdf-952f-f862d5e7e9b1` | *"Ready. Terse replies, smallest complete changes (`ponytail` full)..."* |

*(Catatan: `Agent coverage` di Screenshot 1 menampilkan `All 6 detected agents have the skill` untuk daftar CLI agent terdeteksi oleh Orca, sedangkan `orca.exe agent list --json` mencatat 7 sesi Home Chat aktif tersebut — 6 di `antigravity` dan 1 di `claude`.)*

Fakta operasional penting dari `orca.exe skills get orca-cli`:
- **Perintah handoff langsung ke chat yang terbuka:**
  `orca.exe orchestration send --to orca_session_id:<chat-id> --type handoff --subject "<topik>" --body-file <file> --json`
- **Gotcha Windows yang wajib didokumentasikan:** Di Windows **wajib** memanggil `orca` / `orca.exe` (**jangan `orca.cmd`** karena `orca.cmd` menolak `orchestration send` dan `reply` akibat keterbatasan argumen multiline `cmd.exe`), dan **dilarang** memakai heredoc `<<` / here-string `<<<` (selalu tulis berkas lalu pakai `--body-file` / `--spec-file`).
- **Keamanan Decision Gate:** Dokumen `orca-cli` menegaskan *"Mail comes from you, not the user"* — artinya pengiriman `--type handoff` dari `Works Planner` tidak mensimulasikan persetujuan pemilik; `Works Orchestrator` tetap berhenti pada Decision Gate untuk meminta persetujuan pemilik sebelum men-spawn worker. Bila chat `Works Orchestrator` sedang tertutup, `HANDOFF.md` + instruksi ketik `lanjut` tetap dipakai sebagai cadangan.
- **Alasan `worker-start --spec-file` tetap wajib untuk worker implementasi/audit paralel:** Home Chat bot berbagi satu workspace `folder:<id>` tanpa isolasi cabang `fase-N-M-slug` dan tanpa siklus `ask`/`worker_done`, sedangkan `worker-start` memberi tiap worker worktree terisolasi dan pelaporan terstruktur ke Koordinator.

#### B. Empat Pengaturan UI *Orchestration skill* (Screenshot 1) & 5 Pola Bawaan (Screenshot 2–6)

1. **`Agent coverage`:** `All 6 detected agents have the skill.` -> Mengonfirmasi `orchestration` tersedia menyeluruh untuk semua agent CLI.
2. **`Nested worker depth`:** Saat ini **`2`**. Caption UI Orca menyatakan: *"1 keeps the agent tree flat: a coordinator dispatches workers, and those workers do not dispatch."* -> **Rekomendasi keras:** ubah ke **`1`** agar runtime Orca memblokir spawn bertingkat dari Bots 3–7 maupun worker ephemeral, menjaga batas maks 3 sesi Electron (`VIDEO_TDR_FAILURE`).
3. **`Auto-close finished workers`:** Saat ini **`ON`** (*menutup terminal/chat worker 2 menit setelah selesai kecuali dipilih Keep open*). -> Biarkan `ON`, tetapi wajibkan worker meng-commit, push, memperbarui `docs/status/<slug>.md`, membuka PR, dan mengirim `worker_done` sebelum idle; cantumkan pula flag `--keep-open` / `orca.exe orchestration worker-keep-open --dispatch <dispatch_id>` bila pemilik ingin terus memantau atau berinteraksi di chat worker tersebut.
4. **`Let coordinators approve worker permission prompts`:** Saat ini **`ON`**. Caption UI Orca menegaskan *"You still see Allow and Deny, and the first answer wins."* -> Berisiko koordinator menyetujui izin shell/tool sebelum pemilik sempat menolak (*Deny*). Masuk Keputusan Terbuka #3.
5. **Lima pola prompt `/orchestration` bawaan (Screenshot 2–6):** *Hand off an active task*, *Hand off to another worktree*, *Run a phased workflow*, *Run independent work in parallel*, dan *Split a large change into smaller PRs*.
6. **Bukti langsung engine & bias plugin:** 6 dari 7 Home Chat berjalan di **`antigravity`** (memuat aturan global `~/.gemini/config/plugins/`, bukan `.claude/settings.json`), dan 5 bot secara eksplisit melaporkan `ponytail full` dan `caveman` aktif pada pesan pembuka mereka.

### 2.5 Bias & Konflik 34 Global Skills

- **`orchestration`:** Deskripsi luas (*"split, parallelize or fan out... use Orca workers"*) memicu Bots 2–7 & worker menjalankan `worker-start` bertingkat atau Bot 2 merampas loop Orchestrator pada Opsi B.
- **`orca-computer-use` & `orca-cli`:** `orca-computer-use` membajak GUI jendela OS via aksesibilitas alih-alih Vitest + Electron CDP deterministik (`cdp.mjs`, `freePort()`, `panelBox()`). `orca-cli` memilih *"Orca browser"* dan perintah worktree Orca dibanding Electron CDP serta prosedur aman 4-syarat `git worktree remove` (tanpa `--force`) + `git pull --ff-only`.
- **`cavecrew` / `caveman-explore` / `caveman-review` / `caveman-commit` / `caveman-compress`:**
  - `cavecrew` & `caveman-explore` mencari dengan `Glob`/`Grep`/`Read` **sebelum** `graphify --graph`, `cavecrew` sendiri memperingatkan klaim ketiadaan (`No match.`/`No issues.`) tidak selalu andal, dan `cavecrew-builder` mengedit tanpa invariant `MEMORY.md`.
  - `caveman-commit` mewajibkan Conventional Commits tanpa body/trailer dan mengabaikan `git -c user.name="RAFI RAHARJA" commit` serta format `<sub-fase>-<huruf>:` / `fix-<slug>:` beserta `Audit:` / `Akar masalah:` / `Uji:`.
  - `caveman-compress` mengirim isi penuh berkas ke penyedia model dan menimpa `AGENTS.md`/`CLAUDE.md`/`MEMORY.md` dengan cadangan di luar repo (`%LOCALAPPDATA%\caveman-compress\backups\`), berisiko merusak jangkar `test_docs_sync` dan aturan berbahasa Indonesia.
- **`caveman*` & `ponytail*`:**
  - Suara `caveman`/`ultracave`/`megacave` berisiko bocor ke teks UI (harus bahasa Inggris sentence case), komentar kode, `HANDOFF.md`, `docs/status/*.md`, `rencana-*.md`, pesan commit, deskripsi PR, dan pilihan Decision Gate `ask`.
  - `ponytail` (*"Lazy senior dev mode... Take the first option that fully works"*, komentar `shortcut:`, `ponytail-audit` *"not file by file"*, `ponytail-review` melewati temuan `shortcut:`) **sangat berbahaya** bagi `Works Debugger` (memicu guess-patching / `sleep` buta), `Works Auditor` (melewatkan cek file/keamanan/HIG `§10`), serta `Works UI`/`Backend` (memangkas state mockup, light/dark, 3 ukuran, atau `test_docs_sync`).
- **Kebisingan 25/34 skill:** `supabase` (1.778w) + `supabase-postgres-best-practices` (436w) menginjeksi pemicu Postgres/Supabase MCP ke repo SQLite lokal yang **melarang keras** menyentuh `D:\VSCode\TaskuBuddyWebDevelopment` maupun Supabase MCP; ditambah 6 Caveman Cloud SaaS (termasuk `caveman-setup` yang mengarahkan SDK ke `gateway.caveman.so`) dan `find-skills`.
- **Manfaat positif 6 engineering skills:** `investigate-first`, `surgical-patch`, `verify-and-stop`, `safe-refactor`, `lean-build`, dan `migration` memungkinkan `MEMORY.md` Bots 3–7 mendelegasikan alur kerja generik ke skill terpasang sehingga isi `MEMORY.md` cukup menyimpan aturan spesifik Works.

### 2.6 Audit Bloat, Duplikasi, Dilusi Perhatian & Kesenjangan Antar-Engine

#### A. Pengukuran Eksak Dokumen PR #742

- **`docs/design/orca-workflow.md`:** **137 baris, 3.586 kata, 29.691 karakter** (dibanding `main`: 118L, 3.044W, 25.017C). Rincian: Intro `6L/116W` | `§1` `27L/722W` | `§2` `33L/875W` | `§3` `39L/1.202W` | `§4` `22L/546W` | `§5` `10L/125W`.
- **`docs/design/orca-bot-profiles.md`:** **578 baris, 10.108 kata, 83.028 karakter** (dibanding `main`: 565L, 9.489W, 77.634C). Prose di luar 14 blok kode = **171L / 2.462W** (`§1` saja `91L / 1.502W`, `§2` `26L / 554W`, `§4` `18L / 334W`). Total gabungan kedua berkas = **13.694 kata** (`112.719 karakter`), di luar `AGENTS.md`/`CLAUDE.md`/`GEMINI.md` dan 34 global skills.

| Bot | `SOUL.md` (L / W / C) | `MEMORY.md` (L / W / C) | `§1..§4` MEM (W) | Total (W) | Kepadatan & Baris Raksasa MEM |
|---|---:|---:|---|---:|---|
| 1. `Works Orchestrator` | 16L / 175W / 1.465C | 35L / 1.235W / 9.750C | 144 / 619 / 178 / 294 | **1.410W** | 43,1 kata/baris; 7 baris `>= 60W`; maks **116W** (`L169`) |
| 2. `Works Planner` | 17L / 178W / 1.451C | 29L / 903W / 7.585C | 136 / 465 / 138 / 164 | **1.081W** | 39,7 kata/baris; 4 baris `>= 60W`; maks **94W** (`L229`) |
| 3. `Works Auditor` | 16L / 159W / 1.288C | 29L / 682W / 6.021C | 132 / 317 / 87 / 146 | **841W** | 29,7 kata/baris; 2 baris `>= 60W`; maks **66W** (`L299`) |
| 4. `Works Backend` | 16L / 158W / 1.343C | 38L / 793W / 6.911C | 117 / 262 / 211 / 203 | **951W** | 24,6 kata/baris; 1 baris `>= 60W`; maks **72W** (`L365`) |
| 5. `Works UI` | 16L / 162W / 1.333C | 34L / 838W / 7.239C | 110 / 358 / 201 / 169 | **1.000W** | 30,0 kata/baris; 2 baris `>= 60W`; maks **78W** (`L420`) |
| 6. `Works Ops` | 15L / 174W / 1.280C | 29L / 671W / 5.220C | 89 / 336 / 98 / 148 | **845W** | 29,2 kata/baris; 3 baris `>= 60W`; maks **72W** (`L463`) |
| 7. `Works Debugger` | 16L / 171W / 1.423C | 45L / 1.263W / 10.998C | 235 / 546 / 252 / 230 | **1.434W** | 32,5 kata/baris; 2 baris `>= 60W`; maks **92W** (`L537`) |
| **JUMLAH (7 bot)** | **112L / 1.177W / 9.583C** | **239L / 6.385W / 53.724C** | — | **7.562W** | Rata-rata `SOUL` 168,1W; rata-rata `MEM` 912,1W |

#### B. Matriks Duplikasi Lintas Bot & Redundansi Internal

| Aturan / Boilerplate Berulang | `SOUL` (x/7) | `MEM` (x/7) | `orca-workflow` | Prose `profiles` | Total Kemunculan |
|---|---:|---:|---:|---:|---:|
| `HANDOFF.md` + `lanjut` (`176W` Bot 1, `221W` Bot 2, `62–85W` Bots 3–7) | 7/7 | 7/7 | 8 | 16 | **49** |
| Routing / eskalasi ke `Works Debugger` | 2/7 | 5/7 | 12 | 10 | **34** |
| Rujukan `apple-design.md` / HIG | 3/7 | 5/7 | 9 | 1 | **30** |
| `D:\Git\bin\bash.exe` / `status-kerja.sh` | 3/7 | 7/7 | 1 / 5 | 6 / 6 | **28** |
| Larangan `/graphify` + `PONYTAIL_MAP=0` | 3/7 | 7/7 | 3 | 0 | **27** |
| Python `.venv` / `test_docs_sync` + `test_route_inventory` | 0–1/7 | 5/7 | 6–7 | 0 | **23–24** |
| Larangan push `main` / force push + `pull --ff-only` | 2–4/7 | 4–7/7 | 2–6 | 0–2 | **22–23** |
| `WORKS_DATA_DIR` + `NO_PROXY` | 1–2/7 | 6/7 | 3 | 0–1 | **19** |
| `graphify-out/graph.json` (`--graph`) | 3/7 | 6/7 | 2 | 0 | **18** |
| Protokol *Opsi B* / larangan `worker-start` (5 salinan hampir identik) | 1/7 | 2/7 | 6 | 7 | **18** |
| `works.db` / `TaskuBuddy` / `Supabase MCP` / `actions-runner` | 1–7/7 | 7/7 | 1–2 | 0–1 | **13–16** |
| `RAFI RAHARJA` / larangan `git add -A` | 2–4/7 | 7/7 | 1 | 0 | **12** |
| `autoCompactWindow: 500000` / larangan scratchpad | 0/7 | 6–7/7 | 1–3 | 0–1 | **7–10** |

Dilusi *lost-in-the-middle* ditemukan jelas: Bot 1 menyisipkan aturan wajib `--spec-file` `MEMORY.md` di tengah peluru **116 kata** pada `L169` (kata ke-547 / 44,3% isi file); Bot 7 menempatkan `§0.5 BERHENTI` pada kata ke-466 (36,9%) serta mengulang `WORKS_DATA_DIR`, `freePort()`, `panelBox()`, `works.setup.skipped`, `threading.Event`, dan token HIG tiga kali lintas `§1`, `§2`, dan `§3`.

#### C. Peta Visibilitas Antar-Engine & Drift Dokumen Repo

| Engine | Berkas Repo Auto-Load | User Config / Hooks Auto-Load | Yang TIDAK Auto-Load | Kesenjangan Kritis |
|---|---|---|---|---|
| **Claude Code** | `CLAUDE.md` (49L/910w), lazy `apps/ui/CLAUDE.md` (`@apple-design.md` = 414L/10.959w), `.claude/settings.json` | `~/.claude/CLAUDE.md` (28L/439w `zvec-grep`), `~/.claude/settings.json` (`ponytail`+`caveman`) | `AGENTS.md`, `GEMINI.md`, `apps/ui/GEMINI.md`, `.agents/hooks.json` | `CLAUDE.md` tidak memuat `WORKS_DATA_DIR`, `works.db`, `NO_PROXY`, `D:\Git\bin\bash.exe`, `D:\actions-runner`, `test_docs_sync`, `rg supabase\|tasku`, `VIDEO_TDR_FAILURE`, `§0.5–§0.7`. `apps/ui/CLAUDE.md:6` **usang** (tanpa `--maxWorkers=2` & Electron light/dark). |
| **Antigravity / Gemini** | `AGENTS.md` (23L/423w), `GEMINI.md` (69L/1.257w), `apps/ui/GEMINI.md` (8L/118w), `.agents/hooks.json` | `~/.gemini/GEMINI.md` (42L/653w), `~/.gemini/settings.json` | `CLAUDE.md`, `apps/ui/CLAUDE.md`, `.claude/settings.json` | Sudah memuat ~2.333w sebelum prompt bot. `GEMINI.md:6` masih menulis `bash scripts/status-kerja.sh`; belum merujuk `test_docs_sync`/`test_route_inventory`, `rg supabase\|tasku`, `§0.5–§0.7`. |
| **Codex CLI (`0.171.0`)** | **HANYA `AGENTS.md` (23L/423w)** | `~/.codex/AGENTS.md` (28L/439w), `~/.codex/config.toml`, `~/.codex/hooks.json` | `CLAUDE.md`, `GEMINI.md`, `apps/ui/{CLAUDE,GEMINI}.md`, `.claude/settings.json` | **Titik buta berat:** `AGENTS.md` tidak memuat `WORKS_DATA_DIR`, `works.db`, `D:\Git\bin\bash.exe`, `graphify --graph`, `PONYTAIL_MAP=0`, `pull --ff-only`, `D:\actions-runner`, `test_docs_sync`/`test_route_inventory`, `rg supabase\|tasku`, `VIDEO_TDR_FAILURE`/`--maxWorkers=2`/maks 3 Electron/light-dark, daftar lengkap larangan token UI, `§0.5–§0.7`, `ci-ok`, R2. |
| **Ephemeral Worker (`--spec-file`)** | Hanya berkas engine di atas | Hanya hooks/34 skills + `--spec-file` | **`%USERPROFILE%\.orca\bots\*\MEMORY.md` & `SOUL.md` tidak otomatis dibaca** | Wajib ditunjuk eksplisit di `--spec-file` (`orca-workflow.md §3` + `MEMORY.md` Bot 3–7). |

Drift antar dokumen repo lain yang terdeteksi: `AGENTS.md:5`, `CLAUDE.md:6`, `GEMINI.md:6`, `docs/status/README.md:3` masih menulis `bash scripts/status-kerja.sh` (jebakan WSL bila bukan `D:\Git\bin\bash.exe`); `docs/PLAN.md:322-323` masih mencantumkan `npm run test:all` lokal dan viewport `720/1280/1920`, bertentangan dengan `GEMINI.md:55-57` & `orca-workflow.md` (`--maxWorkers=2`, `test:all` di CI, `1280x800`/`720x800`/`720x600`).

---

## 3. Rencana Perbaikan Usulan (Siap Eksekusi Pasca-Persetujuan)

### 3.1 Matriks Kebijakan 34 Global Skills (Tanpa Menghapus Skill Global)

`orca-workflow.md §3` akan menjadi satu sumber resmi kebijakan 34 skill global dengan 5 pagar anti-bleed tetap (larang `caveman-commit`, larang `caveman-compress`, `cavecrew`/`caveman-explore` hanya sesudah `graphify --graph` & `cavecrew-builder` dilarang, larang `ponytail` mode "lazy"/`shortcut:`/skip cek, dan wajib prosa normal pada kode, komentar, UI English sentence case, pesan commit, PR, `HANDOFF.md`, `docs/status/*.md`, `rencana-*.md`, dan Decision Gate):

| Peran / Cakupan | Panggil Eksplisit | Batasi dengan Guardrail | Larang / Abaikan |
|---|---|---|---|
| **1. `Works Orchestrator`** | `orchestration` (loop koordinator penuh), `orca-cli` (metadata/worktree/agent list/handoff), `verify-and-stop` (gerbang PR) | `caveman` (chat saja; dilarang di `HANDOFF.md`, Decision Gate, `--spec-file`) | `orca-computer-use`, `cavecrew-builder`, `caveman-commit`, `caveman-compress`, `ponytail*`, `supabase*`, `caveman-*` Cloud, `find-skills`, `ultracave`/`megacave` |
| **2. `Works Planner`** | `orchestration` (**Opsi B saja:** `run-create`, `task-create --spec-file` pasca-merge), `orca-cli` (`orca.exe orchestration send --type handoff` / `agent list` + `orca bot item` RO), `investigate-first`, `lean-build` (pemecahan irisan & `Tidak termasuk`), `migration` (desain rencana) | `caveman` (dilarang di `PLAN.md`, `rencana-*`, `HANDOFF.md`, opsi pemilik) | **`orchestration worker-start`/`run-use`/`worker_done`**, `orca-computer-use`, `cavecrew*`, `caveman-commit`, `caveman-compress`, `ponytail*`, `surgical-patch`, `safe-refactor`, `supabase*`, `caveman-*` Cloud, `find-skills` |
| **3. `Works Auditor`** | `verify-and-stop` (bukti RO), `investigate-first` (jejak celah/akar masalah) | `ponytail-review` / `caveman-review` (lensa sekunder saja; tetap wajib cek penuh per berkas, HIG `§10`, `path:line`, & laporkan `shortcut:`), `orca-cli` (`bot item` RO), `orchestration` (`ask`/`worker_done` saja jika di-dispatch) | **Perintah koordinator `orchestration` (`worker-start`, dll.)**, `orca-computer-use`, `cavecrew-builder`, `cavecrew-investigator`/`caveman-explore` sebelum `graphify --graph`, **`ponytail` (lazy)**, `caveman-commit`, `caveman-compress`, skill pengedit (`lean-build`/`surgical-patch`/`safe-refactor`/`migration`), `supabase*`, `caveman-*` Cloud, `find-skills` |
| **4. `Works Backend`** | `lean-build` (irisan `services/agent/` terikat `Tidak termasuk`), `surgical-patch`, `verify-and-stop` (gerbang bertahap), `migration` (jika migrasi SQLite), `safe-refactor` (jika tercantum) | `orchestration` (**`ask`/`worker_done` saja**), `orca-cli` (`bot item`), `caveman-explore` (pasca-`graphify --graph`), `caveman` (chat saja; prosa normal di `.py`/docs/commit/PR/`HANDOFF.md`) | **Perintah koordinator `orchestration`**, `orca-computer-use`, `cavecrew-builder`, **`caveman-commit`**, `caveman-compress`, **`ponytail`**, **`supabase*`**, `caveman-*` Cloud, `find-skills` |
| **5. `Works UI`** | `lean-build` (irisan `apps/ui`/`apps/desktop` sesuai `apple-design.md`), `surgical-patch`, `verify-and-stop` (`typecheck`/`lint`/Vitest `--maxWorkers=2`/Electron CDP/`§10`) | `orchestration` (**`ask`/`worker_done` saja**), `orca-cli` (`bot item`; **dilarang `"Orca browser"`**), `caveman` (dilarang di teks UI English sentence case, commit, PR, `HANDOFF.md`) | **Perintah koordinator `orchestration`**, **`orca-computer-use`**, `cavecrew-builder`, **`caveman-commit`**, `caveman-compress`, **`ponytail`** (dilarang pangkas state mockup/light+dark/3 ukuran), `supabase*`, `caveman-*` Cloud, `find-skills` |
| **6. `Works Ops`** | `verify-and-stop` (papan kerja, `ci-ok`, `worktree remove` 4-syarat, R2 `latest.yml`) | `orca-cli` (metadata RO; `git worktree remove` tanpa `--force` + `git status --short` + `gh` tetap otoritatif), `orchestration` (**`ask`/`worker_done` saja**) | **Perintah koordinator `orchestration`**, `orca-computer-use`, `cavecrew*`, `caveman-commit`, `caveman-compress`, `ponytail*`, skill edit kode, `supabase*`, `caveman-*` Cloud, `find-skills` |
| **7. `Works Debugger`** | **`investigate-first`** (hipotesis berperingkat lintas lapisan), **`surgical-patch`** (repro + perbaikan minimal), **`verify-and-stop`** (matikan proses Electron/supervisor macet + gerbang berlapis), `migration` (pemulihan DB pasca-`§0.5`) | `orchestration` (**`ask`/`worker_done` saja**), `orca-cli` (`bot item`; tanpa `"Orca browser"`), `safe-refactor` (jika fix race butuh ekstraksi seam), `caveman` (dilarang di `docs/status`, akar masalah PR, commit) | **Perintah koordinator `orchestration`**, **`orca-computer-use`**, `cavecrew-builder`, **`ponytail` (larangan keras: tanpa guess-patching, `sleep` buta, `shortcut:`, atau lompat trace)**, `caveman-commit`, `caveman-compress`, `supabase*`, `caveman-*` Cloud, `find-skills` |
| **Worker Ephemeral (`--spec-file`)** | Skill engineering sesuai peran + `orchestration` (**`ask` & `worker_done` saja**) | Guardrail peran induk (`workflow §3` + `MEMORY.md` Bot 3–7, `graphify --graph`, `WORKS_DATA_DIR`, `NO_PROXY`, tanpa voice bleed) | **`orchestration worker-start`/`run-create`/`task-create`/`run-use`**, `orca-computer-use`, `cavecrew-builder`, `caveman-commit`, `caveman-compress`, `ponytail*`, `supabase*`, `caveman-*` Cloud, `find-skills` |

### 3.2 Konsolidasi Sumber Tunggal & Target Pemangkasan (`-62,4%` Blok Profil)

- **`docs/design/orca-workflow.md` (`3.586W -> ~1.900W`, `-47%`):** Menjadi satu-satunya sumber `§3` SOP Bersama (Git/`RAFI RAHARJA`/stage eksplisit/no push `main`, `WORKS_DATA_DIR`+`NO_PROXY`+`works.db` ban, `D:\Git\bin\bash.exe`, `.venv`/Python LF, `graphify --graph`/no `/graphify`/`PONYTAIL_MAP=0`/`pull --ff-only`/`graphify update .`, `§0.4–§0.7`, templat `HANDOFF.md` `<= 15L` + protokol `lanjut`, `autoCompactWindow` & larangan scratchpad, serta Matriks Kebijakan 34 Global Skills). `§5` diperbarui agar menjelaskan auto-load `~ (34 skills)`, pengaturan UI `Nested worker depth = 1`, `Auto-close` (`--keep-open`), izin worker, dan perintah Windows `orca.exe`.
- **`docs/design/orca-bot-profiles.md` prose luar (`2.462W -> ~750W`, `-70%`):** Mempertahankan diagram Mermaid, ringkasan `§1`, tabel `§2` yang sudah dikoreksi (tanpa menyuruh toggle skill manual per bot dan memisahkan biner host dari skill), serta checklist `§4` (termasuk `Nested worker depth = 1`). Menjadikan target `SOUL.md` `<= 100W` (`75–80W`) dan mewajibkan setiap `--spec-file` menunjuk **keduanya**: `docs/design/orca-workflow.md` `§3` + `MEMORY.md` peran `Bot 3`–`Bot 7`.
- **Taruh 30–40 kata tripwire kritis di baris 1–3 setiap `MEMORY.md`** agar terbaca pada awal konteks oleh semua engine:

| Bot | `SOUL` (`Cur -> Tgt`) | `MEMORY` (`Cur -> Tgt`) | Total (`Cur -> Tgt`) | Hemat | Dipindah / Dipangkas | Dipertahankan Inline (Tripwire + Delta Peran) |
|---|---:|---:|---:|---:|---|---|
| **1. `Works Orchestrator`** | 175 -> **80** | 1.235 -> **420** | 1.410 -> **500** | **-64,5%** | Prosa `graphify` (364W), `autoCompactWindow`/scratchpad, duplikat detail Tier, daftar field `HANDOFF` (176W), ulangan git/`RAFI`/`TaskuBuddy`/`actions-runner` | Top 35W tripwire (`read-only` main, Decision Gates, larangan skill); 4 aturan paralel (incl. `merge origin/main` & maks 3 Electron); sebar vendor; `--spec-file` (tanpa heredoc) rujuk `workflow §3` + `MEMORY` Bot 3–7; alih `lanjut` / `--type handoff` Opsi B; audit segera 1-worker; `pull --ff-only` + `graphify update .`; `ask_question` `(Recommended)`, foto `N->N`, `ci-ok` + skill resmi |
| **2. `Works Planner`** | 178 -> **80** | 903 -> **320** | 1.081 -> **400** | **-63,0%** | Daftar token HIG berulang (`apple-design.md` + `AGENTS.md`), mekanik `graphify` (190W), ulangan penuh `HANDOFF` (221W), prosa `autoCompactWindow` | Top 30W tripwire (`NO code edits`, **`NEVER worker-start`**); `PLAN.md` + `status-kerja.sh` + `graphify --graph`; mockup HTML gate + foto `N->N` + `(Recommended)`; Gerbang 1 sebelum edit `PLAN.md`/PR; commit #1 `rencana-<slug>.md` + `*(baru)*` + `test_docs_sync`; alur handoff Opsi B (`run-create`/`task-create --spec-file` + `send --type handoff` + `HANDOFF.md`) + skill resmi |
| **3. `Works Auditor`** | 159 -> **75** | 682 -> **250** | 841 -> **325** | **-61,4%** | Ulangan `WORKS_DATA_DIR`/git/`RAFI`/`graphify`/token/viewport/compact; **hapus 5 ghost skills** | Top 30W tripwire (`read-only`, `WORKS_DATA_DIR`+`NO_PROXY`, `works.db mode=ro`); `graphify --graph` -> `rg`/`read` cabang; cek keamanan backend (traversal/`untrusted.py`/`permissions.py`/422-secret/LF/`rg supabase\|tasku`/`test_docs_sync`/no blind `sleep`); HIG `§10` + `§2.2 >= 4.5:1` + light/dark `data-theme` + bukti mockup; rekomendasi `Works Debugger` vs `Backend`/`UI`; ringkas `HANDOFF` + skill (`verify-and-stop`, `investigate-first`) |
| **4. `Works Backend`** | 158 -> **75** | 793 -> **280** | 951 -> **355** | **-62,7%** | Katalog modul `§0.6` (rujuk `PLAN.md §0.6`), ulangan `graphify`/git/`HANDOFF`/compact/bans | Top 35W tripwire (`WORKS_DATA_DIR`+`NO_PROXY`, `.venv`, LF `.py`, `works.db` ban, `RAFI RAHARJA`, `worker-start` ban); `§0.2` (`<= 15m`) -> `§0.5`; test `:memory:`/fake first; 5-dokumen `§0.4`; uji bertahap (`unittest` -> `test_docs_sync`+`test_route_inventory` -> `run_offline_tests.py` + `rg supabase\|tasku`); `[Errno 10048]`; eskalasi ke `Works Debugger`; ringkas `HANDOFF` + skill resmi |
| **5. `Works UI`** | 162 -> **75** | 838 -> **320** | 1.000 -> **395** | **-60,5%** | Duplikat prosa UX `apple-design.md`, ulangan `graphify`/git/`HANDOFF`/compact; **hapus ghost skills** | Top 30W tripwire (`WORKS_DATA_DIR`+`NO_PROXY`, kill Electron sebelum rebuild `apps/ui/dist`, maks 3 Electron, `worker-start` ban, `orca-computer-use` ban); mockup/`§11`/K1–K12/daftar token terlarang/K11 `data-*`; `typecheck`+`lint`+Vitest `--maxWorkers=2`; Electron 1-jendela 2 tema (`data-theme`+bg) 3 ukuran (`1280x800`/`720x800`/`720x600`) 0-hscroll + `§10` + screenshot berdampingan mockup; eskalasi `Works Debugger` + skill resmi |
| **6. `Works Ops`** | 174 -> **75** | 671 -> **240** | 845 -> **315** | **-62,7%** | Penjelasan `graphify` (133W), prosa `HANDOFF` (62W), ulangan `git add -A`/`RAFI`/bans | Top 25W tripwire (`read-only`/ringan, no `--force`, no `actions-runner`, no self-merge, `worker-start` ban); `status-kerja.sh` + `gh pr list/checks` + `git worktree list`; pasca-merge wajib `pull --ff-only` (+ `graphify update .`); 4-syarat `git worktree remove`; aturan `ci-ok`; build rilis worktree (`junction` + no-pipe + `WORKS_APP_EXE` `test:packaged`/`test:update-feed` + R2 `publish-update.mjs` catatan exit 9/502) + skill resmi |
| **7. `Works Debugger`** | 171 -> **80** | 1.263 -> **470** | 1.434 -> **550** | **-61,6%** | Pengulangan 3x lintas `§1/§2/§3`, hapus baris-6 duplikat dari tabel, **hapus ghost skills** | Top 35W tripwire (`fix-<slug>` dari `main`, `WORKS_DATA_DIR`+`NO_PROXY`, `works.db mode=ro`, no guess-patch/blind `sleep`, `worker-start` ban, `ponytail` ban); `investigate-first` -> repro deterministik -> `§0.5` -> `surgical-patch` -> gerbang berlapis; **tabel kompak 5 kelas jebakan** (DB/WAL, Windows GPU `VIDEO_TDR_FAILURE`/`freePort`, Async/`threading.Event`/`sideChatsReady`, Boot `#/setup`/`?c=`/`panelBox()`, IPC 3-layer + resume tree/pool); **4 output wajib** |
| **TOTAL (7 bot)** | **1.177 -> 540** | **6.385 -> 2.300** | **7.562 -> 2.840** | **-62,4%** | — | **100% invariant keselamatan & tabel jebakan terjaga di seluruh engine** |

### 3.3 Penyelarasan Berkas Engine & Repo (Opsional per Keputusan #4)

- **`AGENTS.md`:** Tambah ~120W blok invariant bersama (DB `WORKS_DATA_DIR`/`NO_PROXY`/`works.db`, `D:\Git\bin\bash.exe`, `graphify --graph`, `PONYTAIL_MAP=0`, `D:\actions-runner`, `test_docs_sync`/`test_route_inventory`, `rg -i "supabase|tasku"`, `--maxWorkers=2`, maks 3 Electron/`VIDEO_TDR_FAILURE`, `§0.5–§0.7`, anti-bleed `caveman`/`ponytail`) agar Codex CLI tidak buta aturan proyek.
- **`CLAUDE.md` & `apps/ui/CLAUDE.md`:** `CLAUDE.md` merujuk `@AGENTS.md` dan memakai `D:\Git\bin\bash.exe`; `apps/ui/CLAUDE.md` diselaraskan dengan `apps/ui/GEMINI.md` (`--maxWorkers=2`, Electron light/dark 3 ukuran).
- **`GEMINI.md:6`, `docs/status/README.md:3`, `docs/PLAN.md:322-323`:** Perbarui perintah `status-kerja.sh` menjadi `D:\Git\bin\bash.exe scripts/status-kerja.sh` dan selaraskan `PLAN.md` dengan `--maxWorkers=2` serta `1280x800`/`720x800`/`720x600`.
- **`.claude/settings.json`:** Tambahkan `"PONYTAIL_DEFAULT_MODE": "off"` dan `"CAVEMAN_DEFAULT_MODE": "manual"` (sehingga hanya aktif saat dipanggil eksplisit, bukan menimpa semua bot Claude secara diam-diam; tetap perhatikan bahwa bot ber-engine `antigravity` tetap membutuhkan pagar anti-bleed di `AGENTS.md` / `MEMORY.md`).

### 3.4 Checklist Invariant Anti-Over-Trimming

Setiap suntingan akhir wajib memastikan aturan-aturan berikut tetap eksplisit terbaca di semua engine (`Claude`, `Codex`, `Antigravity`, worker `--spec-file`):
- Isolasi DB: `WORKS_DATA_DIR=<folder sementara>`, larangan sentuh `%APPDATA%\Works\works.db`, `D:\VSCode\TaskuBuddyWebDevelopment`, dan Supabase MCP.
- Eksekusi Windows: `NO_PROXY=127.0.0.1,localhost`, `D:\Git\bin\bash.exe`, Python newline LF, kill proses `.venv` (`[Errno 10048]`) dan Electron lama sebelum rebuild `apps/ui/dist`, jangan sentuh `D:\actions-runner\...`.
- Disiplin Git & PR: `git -c user.name="RAFI RAHARJA" commit`, `git add` path eksplisit (tanpa `git add -A`), dilarang push `main`/force push, `git worktree remove` 4-syarat tanpa `--force`, `ci-ok`, pasca-merge `git -C D:/VSCode/Works-AI-Agent pull --ff-only` + `graphify update .`.
- Gerbang & orkestrasi: `§0.5` & Decision Gate melalui `Works Orchestrator` (zero silent pivot), larangan `worker-start` di Bots 2–7 & worker ephemeral, pointer ganda `--spec-file` (`orca-workflow.md §3` + `MEMORY.md` peran), anti-bleed 34 skill, `HANDOFF.md` + `lanjut`, dan tabel 5 kelas jebakan + 4 output wajib `Works Debugger`.

### 3.5 Rencana Verifikasi Saat Eksekusi

1. Assert Python terstruktur pada `orca-bot-profiles.md` & `orca-workflow.md`: seluruh 14 blok ada, `SOUL <= 100W`, setiap `MEMORY` memiliki `## 1.`..`## 4.` + `HANDOFF.md` + `lanjut` + tripwire teratas, pure LF, nol status PR/branch/fase fana di `MEMORY.md`, nol 5 skill hantu (`code-review`, `securitymaxxing`, `a11y-enforcer`, `vectorlab-ux-skills`).
2. Pemeriksaan lintas engine (`AGENTS.md`, `CLAUDE.md`, `apps/ui/CLAUDE.md`, `orca-workflow.md`, `orca-bot-profiles.md`) memverifikasi checklist §3.4 di atas.
3. Uji terisolasi (`WORKS_DATA_DIR=<worktree>\.tmp-works-data`, `NO_PROXY=127.0.0.1,localhost`): `.venv/Scripts/python.exe -m unittest test_docs_sync test_route_inventory` dan `rg -i "supabase|tasku"`.
4. Bila berkas non-docs ikut berubah (`.claude/settings.json` atau `apps/ui/`), tunggu check `ci-ok` hijau sebelum izin merge pemilik; setelah PR di-merge, jalankan `git -C D:/VSCode/Works-AI-Agent pull --ff-only`.

---

## 4. Empat Keputusan Terbuka untuk Pemilik (Sebelum Eksekusi Perubahan)

1. **Strategi PR terhadap PR #742 (`chore-orca-prestage-brief @ 4880d759`):**
   - **(Recommended) Opsi 1:** Merge PR #742 lebih dulu (dengan izin pemilik) -> `git -C D:/VSCode/Works-AI-Agent pull --ff-only` -> buka PR baru bersih dari cabang ini (`chore-orca-slimming-skill-policy`) agar histori Opsi B terpisah dan perubahan config engine tervalidasi `ci-ok`.
   - **Opsi 2:** Tumpuk seluruh revisi ke cabang PR #742 sebelum merge (membatalkan baseline QA #35 dan mencampur 2 scope).
   - **Opsi 3:** Tahan PR #742 dan jadikan rencana ini arsip rujukan dahulu.
2. **Model Handoff `Works Planner -> Works Orchestrator`:**
   - **(Recommended) Opsi A (Hibrida):** `Works Planner` melakukan Pre-Stage Run (`run-create` + `task-create --spec-file`) lalu mengirim `--type handoff` langsung ke chat `Works Orchestrator` melalui `orca.exe orchestration send --to orca_session_id:<id> --body-file ... --json`, plus tetap menulis `HANDOFF.md` sebagai cadangan bila chat Orchestrator sedang tertutup.
   - **Opsi B (Manual murni):** `Works Planner` hanya Pre-Stage Run + menulis `HANDOFF.md`, lalu pemilik mengetik `lanjut` di `Works Orchestrator`.
   - **Opsi C (Tanpa Pre-Stage Run):** `Works Planner` mengirim ringkasan via `orchestration send --type handoff`, lalu `Works Orchestrator` membuat Run dari nol.
3. **Kebijakan Toggle UI `Let coordinators approve worker permission prompts`:**
   - **(Recommended) Matikan (`OFF`)** di UI Orca agar setiap prompt izin tool/shell worker tetap menunggu keputusan langsung pemilik.
   - **Biarkan `ON`**, tetapi pasang deny-list keras dan instruksi `orca orchestration deny` pada `SOUL.md`/`MEMORY.md` `Works Orchestrator`.
4. **Cakupan Berkas Revisi:**
   - **(Recommended) Lengkap:** Docs Orca (`orca-bot-profiles.md`, `orca-workflow.md`) + penyelaras engine (`AGENTS.md`, `CLAUDE.md`, `apps/ui/CLAUDE.md`, `GEMINI.md`, `docs/status/README.md`, `docs/PLAN.md`) + `.claude/settings.json` (`PONYTAIL_DEFAULT_MODE=off`, `CAVEMAN_DEFAULT_MODE=manual`).
   - **Docs + Engine `.md` saja:** Semua di atas tanpa menyentuh `.claude/settings.json`.
   - **Hanya 2 berkas Orca:** Hanya `docs/design/orca-bot-profiles.md` & `docs/design/orca-workflow.md`.

### Tindakan Manual UI Orca yang Disarankan Langsung
- Pada halaman **Orchestration skill** di UI Orca, ubah **`Nested worker depth`** dari **`2`** menjadi **`1`**.
