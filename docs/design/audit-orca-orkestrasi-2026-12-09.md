# Audit Orca: orkestrasi banyak agent, routing, mode Terminal dan Chat (2026-12-09)

Status: **keputusan pemilik 2026-12-09** (KO-1..KO-7 di §5). Dokumen ini bahan desain; implementasi lewat irisan di [rencana-fase-25-34.md](rencana-fase-25-34.md) Fase 34, 37, 39, 40.

Sumber: kode `stablyai/orca` di GitHub (HEAD 2026-12-09), dibaca lewat `gh api` tanpa clone. Semua path di bawah relatif ke repo Orca. Audit sebelumnya: [audit-orca-lanjutan.md](audit-orca-lanjutan.md) (Orca v1.4.240, 2025-10-25). Bila berbeda, dokumen ini yang berlaku untuk orkestrasi dan mode mesin; keputusan §5 audit lama yang menolak "banyak CLI agent dengan split terminal" dan "dialek ACP per agen" **dicabut** oleh KO-2 dan KO-4.

## 1. Ringkasan

- Orca menjalankan agent dengan **dua cara terpisah**: mode Terminal (CLI agent di PTY, status dibaca dari hook + sinyal terminal) dan mode Chat (agent sebagai proses anak dengan protokol terstruktur: Claude Agent SDK, Codex app-server, atau ACP dengan dialek per agent).
- Orkestrasi memakai **satu SQLite** (`orchestration.db`): run, task DAG, dispatch (satu baris per penugasan worker), pesan bertipe, dan decision gate. Agent dibangunkan dengan **push** (mail membangunkan sesi), bukan polling oleh agent.
- Bot = identitas tetap (folder home dengan `SOUL.md`, `MEMORY.md`, `memory/`), menerima giliran dari mail, automation, Slack, atau selesainya kerja latar; jawaban akhir dikembalikan ke tempat permintaan berasal.

## 2. Mode Terminal (CLI)

| Bagian | Cara kerja Orca | Path |
|---|---|---|
| PTY | node-pty (ditambal) di proses main; ada jalur pty subprocess Rust | `config/patches/node-pty@1.1.0.patch`, `src/main/daemon/pty-subprocess/*` |
| Katalog peluncuran | Per agent: `detectCmd`, `expectedProcess`, `promptInjectionMode` (`argv` atau `flag-prompt`), pemisah prompt; argv resume; flag izin | `src/shared/agent-launch/catalog/tui-agent-config.ts`, `startup/tui-agent-startup.ts`, `startup/agent-resume-argv.ts`, `permissions/agent-permission-args.ts` |
| Env | `ORCA_PANE_KEY`, `ORCA_TAB_ID`, `ORCA_WORKTREE_ID`, `ORCA_AGENT_HOOK_PORT/TOKEN/ENDPOINT` | `src/main/ipc/pty/host-env/spawn-env-keys.ts` |
| Hook | Orca memasang hook terkelola per agent yang POST ke server hook loopback bertoken. Claude: SessionStart, UserPromptSubmit, Stop, PreToolUse, PostToolUse, PermissionRequest, PostCompact, SessionEnd, dst. Antigravity: skrip hook POST `/hook/antigravity`, spool ke disk bila env hilang | `src/main/agent-hooks/installation/managed-agent-hook-registry.ts`, `src/main/claude/hook-service.ts`, `src/main/antigravity/hook-script.ts` |
| Status | Urutan prioritas: **hook > OSC 7501 (Program Status Protocol) > glyph judul terminal**; mesin aturan "first match wins" | `src/main/agent-hooks/README.md`, `src/shared/program-status/osc-scanner.ts`, `src/shared/agent-status/title/agent-title-status.ts`, `src/main/runtime/agent-state-rules/` |
| Izin | Prompt TUI milik agent tetap berlaku; Orca hanya melihatnya lewat hook PermissionRequest/PreToolUse atau OSC `blocked kind=permission`. Agent yang tidak mengirim hook saat minta izin didaftar terpisah | `src/shared/agent-status/approval/hook-silent-approval-agents.ts` |

## 3. Mode Chat (native chat)

| Bagian | Cara kerja Orca | Path |
|---|---|---|
| Registry | `StructuredAgentRegistry`: definisi + adapter; registrasi ditolak bila flag kemampuan (fork, rewind) tidak punya metode adapter yang cocok | `src/main/native-chat/agent-session-wire/providers/structured-agent-registry.ts`, `src/shared/agent-session/capabilities/` |
| Claude | **Claude Agent SDK** (`canUseTool`, `OnUserDialog`), SDK menjalankan CLI `claude`; flag (`--mcp-config`, plugin-dir) diprobe per versi CLI; `mcpServers: true`, effort mengikuti model | `src/main/claude/claude-stream-json-connection.ts`, `claude/structured/launch/claude-structured-launch-flags.ts` |
| Codex | app-server JSON-RPC: `thread/start` (dengan `approval_policy`), approval `item/commandExecution/requestApproval`, `item/fileChange/requestApproval`, `item/tool/requestUserInput`, `mcpServer/elicitation/request`; satu app-server bisa dipakai bersama banyak chat | `src/main/codex/structured/*`, `src/main/codex/app-server/shared-servers/*` |
| ACP | JSON-RPC stdio, tipe digenerate dari skema; **dialek per agent** (antigravity, gemini, opencode, grok, hermes, goose, cursor, copilot, dll.): pemetaan notifikasi (`ignore`/`map`), presentasi request, effort, daftar model, laporan child session, compaction | `src/main/acp/generated/`, `src/main/acp/acp-dialects/`, `acp-dialect.ts` |
| Peluncuran ACP | `AcpLaunchSpec`: `args`, `parseResumeArgs`, `dialectForAuth`, `authMethod`, `scrubEnvironment`, `ownMcpServers`; urutan resolusi perintah: setelan, runtime terkelola, PATH, bawaan | `src/main/acp/launch/acp-launch-contract.ts` |
| Izin | Claude `canUseTool`; Codex `*/requestApproval`; ACP `session/request_permission` dijawab `answerAcpPermission` — **batal bila handler gagal, balasan rusak, atau opsi yang tidak ditawarkan** | `src/main/acp/protocol/acp-permission-requests.ts` |
| MCP | ACP: daftar `McpServer[]` dari MCP host + tool bot + `ownMcpServers`; agent yang mengabaikan MCP host dicatat. Claude lewat `--mcp-config` | `src/main/acp/launch/acp-structured-launch-mcp.ts`, `src/main/bots/bot-tools-acp.ts` |
| Resume | Lewat `parseResumeArgs`; ACP butuh kemampuan `loadSession` | — |

### Antigravity (`agy`)

- Perintah chat: `agy acp` (`src/shared/agent-launch/catalog/acp-chat-command-display.ts`); mengabaikan setelan Command terminal.
- Syarat: server melapor `agentInfo.name === 'Antigravity ACP Server'`, protocolVersion 1, `loadSession`; versi minimum `1.5.5` (`src/main/antigravity/antigravity-host-acp.ts`).
- Full access menambah `--dangerously-skip-permissions` (`antigravity-acp-launch-spec.ts`). **Works tidak mengadopsi ini** (invarian K-24: tanpa bypass izin).
- Auth: akun Google memakai home dan login `agy` sendiri; metode lain (API key) memakai home terpisah lewat `--gemini-dir` dan ACP `authenticate` (`agy-non-google-auth.ts`).
- Effort tertanam di id model (`<family>-<level>`, `<family>:<level>`), dipecah menjadi satu baris keluarga + pemilih effort (`antigravity-model-families.ts`).
- MCP: membaca server HTTP/SSE dari `config/mcp_config.json` milik agy; sejak 1.5.26 agy memuat servernya sendiri dan server bernama sama yang diteruskan menjadi salinan kedua (`antigravity-own-mcp-servers.ts`).

## 4. Orkestrasi dan routing

| Bagian | Cara kerja Orca | Path |
|---|---|---|
| Penyimpanan | SQLite `<userData>/orchestration.db`. `runs`; `messages` (`from_handle`, `to_handle`, `subject`, `body`, `thread_id`, `payload`, `read`, `sequence`, prioritas normal/high/urgent; tipe: status, dispatch, worker_done, merge_ready, escalation, handoff, decision_gate, question, heartbeat); `deliveries`; `tasks` (`parent_id`, `spec`, `deps` JSON = sisi DAG, status pending/ready/dispatched/completed/failed/blocked); `dispatch_contexts` (assignee, `depth`, `retry_of_dispatch_id`, `failure_count`, `last_heartbeat_at`, `progress_note`, status termasuk `circuit_broken`); `decision_gates` (question, options, pending/resolved/timeout) | `src/main/runtime/orchestration/db/schema/create-core-tables-sql.ts`, `create-graph-tables-sql.ts` |
| Alamat | `dispatch:<id>` (tahan lama), `run:<id>`, `bot:<name>`, `bot:<name> --chat <id>`, `--chat new` (hanya handoff/question, bukan status); handle polos ke terminal diperingatkan tidak tahan lama | `messaging/recipient-routing.ts`, `messaging/bot-chat-address.ts` |
| Balasan | `reply --id` dikirim ke pengirim asli; pengirim yang tidak bisa diselesaikan ditolak, "rather than stored where nothing reads" | `resolveReplyRecipient` |
| Bangun | Push: mail membangunkan sesi (`RuntimeMessageWaiters`, `SleptMailboxWake`); kewajiban bangun dicatat di DB; giliran ditulis ke chat terstruktur atau prompt terminal. **Status tidak membangunkan** | `mailbox/runtime-message-waiters.ts`, `mailbox/routing/slept-mailbox-wake.ts`, `turn-delivery/send-agent-turn.ts` |
| Gagal | Circuit breaker: gagal ke-N dari 3 mengantre ulang; di ambang status `circuit_broken`; kegagalan worker dikirim ke coordinator lewat mail escalation; gate memblok ulang task | `coordinator/escalation/coordinator-escalation-triage.ts`, `workers/reports/worker-failure-escalation.ts`, `coordinator/decision-gates/` |
| Worker start | Validasi (batas waktu, deps, anggaran prompt) → penempatan workspace (worktree baru atau yang ada) → baris dispatch → ikat terminal → preamble ("selesaikan dengan satu worker_done", "task-update --note untuk progres", "kerjakan hanya tugas ini, tanpa subagen kecuali diminta") + `=== TASK ===` | `rpc/methods/orchestration/worker/worker-start-method.ts`, `worker/start/local-worker-start.ts`, `workers/launch/worker-dispatch-preamble.ts` |
| Konkurensi | `MAX_CONCURRENT_DEFAULT = 4`, satu terminal baru per tick, batas kedalaman `NESTED_WORKER_MAX_DEPTH_DEFAULT`; base usang ditolak | `coordinator/coordinator.ts`, `coordinator-stale-base-flag.ts` |
| Bersih-bersih | Worker sementara ditutup 2 menit setelah selesai (`WORKER_AUTO_CLOSE_GRACE_MS`), kecuali `--keep-open` | `src/shared/orchestration/workers/worker-auto-close.ts` |
| Bot | Home `~/.orca/bots/<bot>` (`SOUL.md`, `MEMORY.md`, `AGENTS.md`); giliran dari mail (`sendToBot` → `deliver()`), automation, Slack, selesainya kerja latar (giliran itu tidak memposting apa pun sendiri); jawaban dicatat sebagai jawaban permintaan; tanpa jawaban dan tanpa kerja berjalan, pengirim diberi tahu | `src/main/bots/bot-home.ts`, `bot-chat-delivery.ts`, `messaging/bot-request-outcome.ts`, `bot-background-completion-wakeup.ts` |

## 5. Keputusan pemilik (2026-12-09)

| ID | Keputusan |
|---|---|
| KO-1 | Pola Orca diadopsi **penuh, bertahap**, di atas yang sudah ada (`workflows.py`, `agent_tasks`, `process_manager`, `worktrees.py`), bukan penjadwal kedua |
| KO-2 | **Mode Terminal**: agent CLI (Claude Code, Codex, Antigravity) bisa dijalankan di tab terminal Works dengan chip status dari hook (prioritas hook > OSC 7501 > judul). Izin di mode ini milik TUI agent (batas diterima, lihat §7) |
| KO-3 | **Claude mode Chat memakai Claude Agent SDK Python** (`claude-agent-sdk`); izin lewat callback `can_use_tool` ke kartu Works, menggantikan rencana `--permission-prompt-tool` |
| KO-4 | Adapter **ACP umum + dialek per agent** pindah ke Fase 37 (37.6a) karena Antigravity memakai `agy acp`; Hermes/OpenClaw di Fase 40 menjadi dialek di atasnya |
| KO-5 | Store orkestrasi model Orca: run, task + deps (DAG), dispatch, pesan bertipe, decision gate; wake push; circuit breaker gagal 3 kali; preamble worker + `worker_done`; tutup otomatis worker sementara |
| KO-6 | **Batas worker serentak dan kedalaman bisa diatur** pemilik (bawaan 4 dan 1, seperti Orca dan `nestedWorkerMaxDepth=1`) |
| KO-7 | **Bot bisa berkomunikasi dengan Bot lain** dengan batasan Orca: alamat `bot:<name>` (opsional chat), `new` hanya untuk handoff/question, status tidak membangunkan, balasan ke pengirim asli, jawab sekali tanpa ucapan terima kasih, kedalaman dibatasi KO-6, semua tool tetap lewat `bot_policy` dan kartu izin Works |
| KO-8 | **Coordinator tidak boleh menyetujui izin worker** (pola Orca `orchestrationCoordinatorApprovalsEnabled` ditolak). Izin hanya dijawab pemilik (K2) |
| KO-9 | Agent dibuka sebagai **Chat** secara bawaan untuk Claude Code, Codex, dan Antigravity; agent berbasis CLI (Hermes, OpenCode, dan sejenisnya) bawaan **Terminal**. Pemilik bisa mengubah per agent |
| KO-10 | Setelan orkestrasi berada di **pane Settings sendiri** "Orchestration", bukan di Bots |
| KO-11 | **Trust folder otomatis ditolak**: agent yang dijalankan Works tidak melewati prompt "trust this folder" milik agent |
| KO-12 | **Aturan adopsi Orca** (dicatat di `PLAN.md` Aturan kerja): desain yang sudah ada di mockup Works tidak menyalin tampilan Orca; cara kerja/backend yang setara di Orca disalin dari repo lalu disesuaikan dengan Works, tidak ditulis dari nol; daftar ditolak (§7) wajib dibuang dari kode yang disalin |
| KO-13 | *(2026-12-10)* **Codex lewat SDK resmi `openai-codex` (Python, repo `openai/codex` `sdk/python`)**, bukan klien JSON-RPC sendiri. `approval_handler` Works wajib dan gagal-tertutup (tanpa handler = batal), karena handler bawaan SDK **menerima** semua `*/requestApproval` (melanggar T-1, K2); `codex_bin` menunjuk CLI milik pemilik, runtime bawaan SDK tidak dipakai; versi dipin di ADR 37.0 dan `requirements.lock` |
| KO-14 | *(2026-12-10)* **ACP lewat SDK resmi `agent-client-protocol` (Python, org `agentclientprotocol`)** sebagai transport 37.6a; dialek per agent tetap disalin dari Orca `src/main/acp/acp-dialects/` (KO-12) |
| KO-15 | *(2026-12-10)* **Katalog agent data-driven** dengan pola Orca `ACP_LAUNCH_SPECS` (`src/main/acp/launch/acp-launch-registry.ts`): satu entri per agent (perintah, argumen, env, dialek, akun, versi minimum, penemuan model, penyampaian instruksi, sumber rilis). Menambah agent = satu entri + dialek opsional, bukan irisan baru |
| KO-16 | *(2026-12-10)* **ACP Registry resmi** (`cdn.agentclientprotocol.com/registry/v1/latest/registry.json`, 47 agent per 2026-12-10) menjadi sumber penemuan dan pemasangan. Unduhan `binary` wajib cocok sha256 dan dikonfirmasi pemilik; distribusi `npx` dipin versinya dan dikonfirmasi pemilik; agent tanpa dialek memakai ACP generik. KO-9 berlaku: agent berbasis CLI bawaan dibuka di Terminal |
| KO-17 | *(2026-12-10)* **Mode Terminal mencakup seluruh katalog Orca (±47 agent)**: cukup perintah deteksi dan perintah jalan, tanpa flag lewati-izin (T-1); status hook hanya untuk agent yang punya provider hook di Orca, sisanya cadangan OSC/judul |
| KO-18 | *(2026-12-10)* **Agent tanpa jalur izin tidak boleh di mode Chat**: agent ACP yang tidak mengirim `session/request_permission` (atau setara) hanya tersedia di Terminal; dicek per agent di ADR 40.0 dan dibuktikan test negatif |
| KO-19 | *(2026-12-10)* **Logo agent**: sumber pertama SVG `icon` dari ACP Registry (disanitasi); bila tidak ada, PNG `src/shared/agent-icons/` Orca (repo MIT, merek milik vendor) ≤ 64 px; tiap logo dicatat di `PROVENANCE.md`; tanpa keduanya = ikon generik. Kontrak `ui-design.md` §6 diubah untuk PNG ini |

## 6. Peta adopsi ke irisan Works

| Pola Orca | Irisan Works |
|---|---|
| Server hook loopback + status hook/OSC/judul | 34.5b 🔒 |
| Katalog peluncuran TUI + agent di tab terminal + chip status | 34.5c |
| Registry dengan validasi kemampuan | 37.1 (catatan) |
| Claude Agent SDK + `can_use_tool` | 37.2, 37.3 (revisi) |
| Izin tiga protokol, batal bila rusak/tidak ditawarkan | 37.3 (revisi) |
| ACP umum + dialek | 37.6a 🔒 (dulu 40.1) |
| Antigravity lewat `agy acp` (versi, `loadSession`, effort di id model, MCP) | 37.6b 🔒 (revisi) |
| Store orkestrasi | 39.1a 🔒 |
| Coordinator, batas, circuit breaker, preamble, auto-close | 39.2b 🔒 |
| Mailbox, wake push, gate, Bot↔Bot | 39.3b 🔒, 39.5b |
| Panel run/task/worker/gate + setelan batas | 39.7b |
| Dialek Hermes/OpenClaw | 40.1 (revisi), 40.2, 40.3 |

## 7. Tidak diadopsi dan batas

**Daftar ditolak (aturan ketat).** Butir di bawah tidak boleh masuk Works walau ikut terbawa dalam kode Orca yang disalin. Worker wajib (1) membuang jalurnya, bukan hanya mematikan dengan setelan; (2) menambah test negatif yang membuktikan jalur itu tidak ada (flag tidak pernah dirakit, setelan tidak ada di skema, rute atau tool tidak terdaftar); (3) menyebut butir yang dibuang di deskripsi PR; (4) irisan yang menyalin kode dekat butir ini memakai audit `securitymaxxing:diff`. Mengubah daftar ini butuh keputusan pemilik baru.

| ID | Ditolak | Sumber Orca | Alasan |
|---|---|---|---|
| T-1 | ~~Full access / `--dangerously-skip-permissions` / mode YOLO / "Approve for me" yang menyetujui tanpa pemilik~~ **Dicabut khusus mode Full access (keputusan pemilik 2026-12-15, [audit-orca-menyeluruh-2026-12-15.md](audit-orca-menyeluruh-2026-12-15.md) §F)** | `permissions/agent-permission-args.ts`, `YOLO_TUI_AGENT_ARGS`, `antigravity-acp-launch-spec.ts` | K-24 |
| T-2 | Coordinator menyetujui izin worker | `orchestrationCoordinatorApprovalsEnabled`, `coordinator-approvals-copy.ts` | K2, KO-8 |
| T-3 | Trust folder otomatis saat agent dijalankan | `AgentWorkspaceTrustSetting`, `agent-workspace-trust` | KO-11 |
| T-4 | Link publik (artefak, skill, bot) tanpa permintaan eksplisit pemilik | `settings/artifacts`, `share-skills`, `shared-links` | Privasi |
| T-5 | Telemetri anonim dan pelaporan crash ke layanan luar | `src/main/telemetry`, `crash-reporting` | Privasi, lokal-dulu |
| T-6 | Hook yang memutuskan izin atau mengubah argumen tool | `agent-hooks` (bagian keputusan) | A7 (26.1), KO-2 |

Batas lain:
- `--dangerously-skip-permissions` / full access tanpa izin: tidak (invarian K-24, T-1).
- Federasi antarmesin (`--on <server>`, peer mail), cloud relay, PTY hibernation, integrasi GitHub/Linear/Slack bawaan: tidak untuk sekarang.
- Mesin aturan status yang dipublikasikan lewat workflow GitHub Orca: tidak; aturan status Works dikunci di kode.
- **Batas mode Terminal (risiko KO-2):** di tab terminal, agent memakai aturan izinnya sendiri (seperti terminal biasa); kartu izin Works hanya tampil bila agent memanggil tool Works lewat MCP. Works tidak memasang hook yang memutuskan izin tanpa pemilik.

## 8. Belum terverifikasi

Titik spawn PTY persis dan argv penuh per agent TUI; argv peluncuran Codex app-server; isi dialek gemini/opencode/grok; cara Orca memicu compaction ACP; penyapu heartbeat dan nilai timeout; handler Slack masuk; nama berkas DB item bot. Dipastikan di ADR 34.0/37.0/39.0 masing-masing.

## 9. Peta fitur PLAN Works vs Orca

Sumber Orca: HEAD `1960fc9` (2026-12-09), lisensi MIT. Label: **Salin** = salin cara kerja/backend dari repo Orca lalu sesuaikan (KO-12); bagian UI yang sudah punya mockup Works tetap mengikuti mockup; **Opsional** = pemilik memutuskan saat fase dibuka; **Sendiri** = Orca tidak punya atau arsitekturnya beda. Butir ditolak ada di §7.

| Fase Works | Fitur | Padanan Orca | Label | Catatan |
|---|---|---|---|---|
| 26c | Kartu Connect (sign in/approve/install) | `src/shared/connector-*`, `bot-tool-sign-in.ts`, `HostAccountSignInPrompt` | Salin (sebagian) | Tambah "Copy sign-in link" + keadaan "menunggu sign-in" |
| 30 | Settings polish | `settings/navigation/*` (search entry per setelan, deep link, grup) | Opsional | Search per setelan + deep link `open-agent-settings.ts` |
| 31.1 | Rincian konteks / ContextCard | `acp-dialects/*-context-usage.ts`, mobile `use-mobile-structured-context-usage.ts` | Opsional | Orca hanya angka pemakaian; stacked bar milik Works |
| 31.3 | Cek versi + updater dependency | `src/main/agent-cli-update/` (latest release, `agent-cli-model-requirements.json`), `components/agent-cli-update/` (card, toast, failed dialog) | **Salin** | Pola kartu update per CLI + dialog gagal |
| 31.5 | Menu tray | `src/main/tray/system-tray.ts`, `tray-attention-icon.ts` | Opsional | Ikon "perlu perhatian" saat agent minta izin |
| 32 | Remote, Web Push, PWA | Orca Mobile (app native) + relay | Sendiri | Arsitektur beda; jangan disalin |
| 32 | Health checks | `src/main/environment-doctor`, `diagnostics`, `PrivacyDiagnosticBundleControls` | Opsional | Pola "doctor" + bundel diagnostik |
| 32 | Web search Brave, riset mendalam | — | Sendiri | |
| 33 | Tab workspace, split 1–4, MRU, restore | `components/tab-group/` (`TabGroupSplitLayout`, `TabGroupSplitNodeTree`, drag/drop zone), `layout-owner`, `remote-layout-snapshot` | **Salin** | Split berbasis pohon node + drop zone tepi |
| 33 | Menu `+` 3 lapis | `tab-bar/create-entry/` (`TabBarCreateEntry`, `TabBarAgentPickerEntry`, open-tab search) | **Salin** | Menu `+` dengan pencarian + pemilih agent |
| 34.4–34.5 | Terminal node-pty + xterm | `src/main/pty`, `daemon`, Settings Terminal | **Salin** | Batas "Maximum running terminals" + batas PTY sistem, Manage sessions (kill) |
| 34.5b–c | Hook status + agent di tab terminal | `agent-hooks`, `agent-status`, OSC 7501 | **Salin** | Sudah di PR #910 |
| 34.6–34.7 | Tab browser + halaman tab baru | `browser-pane/new-tab/` (workspace card, linked items, server row) | **Salin** | |
| 34.7 | Menu ⋯ browser, DevTools | `browser-pane/devtools-dock`, `history` | Salin (sebagian) | DevTools dock opsional |
| 34.9 | Grab element + Draw | `browser-pane/annotate/` (grab banner, `MarkupOverlay`, drawing, `BrowserAnnotationSendMenu`, batas lampiran, kartu pending) | **Salin** | Sangat dekat; tetap tandai `untrusted` |
| 34.12–34.13 | Impor bookmark, cookie | `browser-pane/import/` (dialog kategori + kartu hasil), `src/main/browser/cookies/sources/*` (Chrome decrypt, Firefox, Safari), `windows-dpapi` | Salin UI, cookie 🔒 | Dekripsi cookie berisiko tinggi; ADR 33.0 |
| 34 (tidak di PLAN) | Password browser, page prompts, agent cursor | `browser-passwords`, `browser-pane/page-prompts`, `agent-cursor` | Opsional | |
| 35 | Bot inti, SOUL/MEMORY, Settings > Bots | `src/main/bots`, `settings/bots/` (`BotSoulEditor` + preview, `BotMemoryList`/`History`, `BotToolsSection`, `BotConnectorsSection`, `BotGeneralSettings`) | **Salin** | Izin awal per Bot: "Own settings" / "selalu mulai di mode X" |
| 35 | Impor Orca | `bot-import-sources.ts`, `src/cli/bots/bot-import.ts`, `BotImportNudge` | **Salin** | Baca sumber, tolak berkas kredensial |
| 35 | Memory upkeep Bot | `BotTidyUpSection` (tiap malam/minggu, berhenti setelah 10 gagal) | **Salin** | Works sudah punya `memory-upkeep-card`; samakan aturan gagal beruntun |
| 35 | Look around (saran) | `BotLookAroundSection` | Opsional | Read-only, pakai kuota |
| 35 | Popover Usage · all agents | `components/stats/` (`UsageOverviewPane`, per agent), `rate-limits` | **Salin** | |
| 36 | Terminal + Quick Commands | `settings/terminal/`, `terminal-quick-commands` (global/per proyek) | **Salin** | |
| 36 | Shortcuts remap + konflik | `settings/shortcuts/` (recorder, diagnostik, terminal policy, reset) | **Salin** | |
| 36 | Galeri Artifacts | `settings/artifacts` (link publik) | Opsional | Works lokal; link publik ditolak tanpa pemilik |
| 36 | Stats | `stats/` (daily chart, breakdown, recent sessions) | **Salin** | |
| 36 | Setup checklist | `settings/setup-guide/` | **Salin** | |
| 36 | Privacy guard | `settings/privacy` (telemetri + bundel diagnostik) | Sendiri | Maksud beda; bundel diagnostik opsional |
| 37 | Mesin CLI (Claude SDK, Codex, Antigravity ACP) | `native-chat`, `claude/structured`, `codex/structured`, `acp/` | **Salin** | PR #910 |
| 37 (baru 37.11c) | Settings > **Agents** | `settings/agents/` (default agent, Open agents as, katalog + path/args/env, chip izin, status hooks, cek update) | **Salin** | Tanpa Full access; trust folder ditolak |
| 37.11 | Chat behaviour | `settings/chat/` (queue follow-ups, stop idle agents after, resume setelah restart, env shell allowlist, turn diffs/PR/CI lines) | **Salin** | |
| 37.11 | Lanjut otomatis saat limit reset, compact Claude diam, suggested prompts | `chat-behavior-search.ts` | Opsional | Mati bawaan (K-23) |
| 40.4 | Models & keys per mode | `settings/accounts/` (Antigravity: baris CLI `agy`, akun Google read-only) | Salin (read-only) | Works tidak menyimpan token |
| 38 | Menu `/` | `acp/options/acp-session-slash-command.ts` | **Salin** | Perintah slash dari agent ACP masuk menu `/` |
| 38 | Popular MCPs | `McpServersCatalog`, `McpServerAgentsGroup` (toggle per agent), "Move to Orca" + backup | **Salin** | Konfirmasi sebelum ubah berkas MCP milik agent |
| 39 | Sesi worktree, orkestrasi | `runtime/orchestration`, `worktree-creation/` (antrean pesan saat worktree dibuat) | **Salin** | PR #910; antrean pesan = tambahan |
| 39.5b | Worktree Cleanup | `settings/workspace-cleanup/` (otomatis, manual, proteksi, preview, chip alasan) | **Salin** | Cek ulang perubahan sebelum hapus |
| 39.7b | Pane Orchestration | `settings/orchestration/` (depth, auto-close) | **Salin** + Sendiri | Batas serentak tidak ada di Orca (hardcode 4) |
| 39.3b | Bot↔Bot | `PairedServerAgentAccessSwitch` (per komputer) | Sendiri | Allowlist per Bot + batas laju milik Works |
| 40 | Agen ACP (Hermes, OpenClaw) | `acp/acp-dialects/` (hermes, goose, opencode, ...), `src/main/hermes`, `openclaude` | **Salin** | Bawaan Terminal untuk agent berbasis CLI |
| 41–42 | Kanal WA/Telegram, grup | Orca: Slack/Discord/GitHub/Linear lewat connector | Sendiri | |
| R.4 | Computer Use | `src/main/computer`, `src/cli/computer` | Opsional | Bahan ADR |

### Fitur Orca yang belum ada di PLAN (kandidat Cadangan)

| Fitur Orca | Path | Label |
|---|---|---|
| Agent Session Search (cari isi semua sesi) | `components/session-search`, `src/main/ai-vault` | Opsional (kuat) |
| Anotasi diff AI (komentar di diff → agent) | `components/diff-comments`, readme `annotate-ai-diffs` | Opsional (kuat) |
| Drag berkas ke agent | readme `drag-files-to-agents` | Opsional |
| Design mode browser | readme `design-mode` | Opsional |
| Panel ports | `components/ports` | Opsional |
| Notifikasi "Agent needs input / task complete" | `settings/notifications` | **Salin** (ke 34.5c/39.3) |
| Perf notices (disk penuh, history besar) | `perf-notices` | Opsional |
| Floating workspace, mobile emulator, SSH host, pet | berbagai | Tidak perlu |


## 10. Settings Orca yang menopang fitur ini

Path relatif ke `src/renderer/src/components/settings/`. Tampilan mengikuti mockup Works (37.0b, 39.0); yang diambil dari Orca adalah isi setelan, perilaku, dan teks penjelas.

| Pane Orca | Isi yang diambil | Irisan Works |
|---|---|---|
| Agents (`agents/`) | Default agent; Open agents as (Chat/Terminal, per agent, KO-9); katalog per agent (terdeteksi, versi, Install, path binary, argumen, env, chip izin); status hooks (off = hook terkelola dicopot); cek update CLI. Tanpa Full access (T-1) dan tanpa trust folder (T-3) | 37.11c *(baru)* |
| Orchestration (`orchestration/`) | Nested worker depth (bawaan 1), Auto-close finished workers (2 menit); Works menambah batas worker serentak (bawaan 4, Orca hardcode `MAX_CONCURRENT_DEFAULT`) dan ambang circuit breaker hanya-baca (3). Tanpa coordinator approvals (T-2) | 39.7b |
| Chat UI (`chat/`) | Queue follow-ups, Stop idle agents after, resume setelah restart, env shell allowlist, turn diffs/PR/CI lines; lanjut saat limit reset dan compact idle = opsional, mati bawaan (K-23) | 37.11 |
| AI Provider Accounts (`accounts/providers/Antigravity*`) | Baris CLI `agy` (terpasang, versi, update) di 37.11c; akun Google hanya-baca dan notice `AGY_ADC_AUTH` di 40.4; Works tidak menyimpan token | 37.11c, 40.4 |
| MCP servers (`mcp-servers/`) | Toggle server per agent, konfirmasi sebelum mengubah berkas MCP milik agent, pindah ke Works dengan backup | 37.5 |
| Bots (`bots/`) | Izin awal per Bot ("Own settings" / selalu mulai di mode X), tools turunan hanya-baca; Works menambah allowlist Bot↔Bot per Bot + batas laju (Orca hanya switch per komputer) | 35.x, 39.7b |
| Notifications (`notifications/`) | Agent needs input, Agent task complete, suppress while focused | 34.5c, 39.3 |
| Terminal (`terminal/session-management/`) | Maximum running terminals + batas PTY sistem, Manage sessions | 36 |
| Workspace Cleanup (`workspace-cleanup/`) | Aturan otomatis, manual, proteksi, preview, cek ulang sebelum hapus | 39.5b |

## 11. Multi-agent: arsitektur Orca dan agent tambahan (2026-12-10)

Sumber: Orca `stablyai/orca` HEAD `d2a80c2` (2026-12-10), dibaca lewat `gh api` tanpa clone; ACP Registry dan PyPI dicek pada tanggal yang sama.

**Lapisan Orca.**

| Lapisan | Path Orca | Isi | Irisan Works |
|---|---|---|---|
| Katalog | `src/renderer/src/lib/agent-catalog/`, `src/shared/agent-launch/catalog/tui-agent-config.ts`, `tui-agent-detection-commands.ts` | 47 agent: perintah deteksi, perintah jalan, nama, logo | 34.5c (KO-17), 37.6c (KO-15) |
| Chat Claude | `src/main/claude/structured/` | `@anthropic-ai/claude-agent-sdk` | 37.2 |
| Chat Codex | `src/main/codex/structured/` | Klien app-server JSON-RPC sendiri | 37.6 memakai `openai-codex` (KO-13) |
| Chat ACP | `src/main/acp/` (`launch/acp-launch-registry.ts`, `acp-dialects/`) | ±22 spec ACP + dialek | 37.6a (KO-14), 37.6c, 40.1–40.1c |
| ACP Registry | `src/main/acp/registry/` | Penemuan + pemasangan build resmi (sha256) | 40.7 (KO-16) |
| Hook status | `src/shared/agent-hook-listener/providers/` | Provider untuk 21 agent | 34.5b |
| Updater CLI | `src/main/agent-cli-update/agent-cli-update-agents.ts` | 19 agent; tidak mencakup Gemini, Kiro, Droid, Cline, OpenClaw | 31.3 data-driven |
| Akun | `src/shared/agent-accounts/` | Hanya Claude, Codex, Antigravity | 40.4 |
| Ikon | `src/shared/agent-icons/` | 40 PNG | Logo 37.11d (KO-19) |

Pengecualian: Pi memakai RPC sendiri; OpenClaw di Orca hanya Terminal (tanpa spec ACP); Hermes dan OpenClaw tidak ada di ACP Registry.

**SDK resmi.**

| Paket | Versi 2026-12-10 | Catatan |
|---|---|---|
| `claude-agent-sdk` (PyPI) | dipin ADR 37.0 | 37.2 |
| `openai-codex` (PyPI, `openai/codex` `sdk/python`) | 0.175.0 | Klien app-server stdio bertipe; `approval_handler` bawaan menerima semua izin, wajib diganti (KO-13). `@openai/codex-sdk` (npm) TypeScript, tidak dipakai |
| `agent-client-protocol` (PyPI, org `agentclientprotocol`) | 1.1.0 | 37.6a (KO-14) |

**Agent tambahan untuk Chat (keputusan pemilik 2026-12-10).** Semua lewat ACP 37.6a; bisa Chat hanya bila lolos KO-18.

| Tier | Agent | Irisan |
|---|---|---|
| 1 | Gemini CLI, GitHub Copilot CLI, OpenCode, Cursor CLI, Qwen Code | 40.1b |
| 2 | Goose, Kiro, Factory Droid, Cline, Kilo, Auggie, Grok, Kimi, Devin | 40.1c |
| Registry | Agent lain di ACP Registry (ACP generik, tanpa dialek) | 40.7 |
| Terminal saja | Seluruh katalog Orca (aider, amp, crush, continue, rovo, mistral-vibe, dan lainnya) | 34.5c |
| Tidak dijadwalkan sebagai Chat | Agent regional/niche (qoder-cn, codebuddy, mimo, zcode, trae, dsh, omp, ante, muse, jcode, reasonix, codebuff, freebuff, autohand, command-code, prime-agent); tetap bisa di Terminal atau lewat Registry | — |
