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

- `--dangerously-skip-permissions` / full access tanpa izin: tidak (invarian K-24).
- Federasi antarmesin (`--on <server>`, peer mail), cloud relay, PTY hibernation, integrasi GitHub/Linear/Slack bawaan: tidak untuk sekarang.
- Mesin aturan status yang dipublikasikan lewat workflow GitHub Orca: tidak; aturan status Works dikunci di kode.
- **Batas mode Terminal (risiko KO-2):** di tab terminal, agent memakai aturan izinnya sendiri (seperti terminal biasa); kartu izin Works hanya tampil bila agent memanggil tool Works lewat MCP. Works tidak memasang hook yang memutuskan izin tanpa pemilik.

## 8. Belum terverifikasi

Titik spawn PTY persis dan argv penuh per agent TUI; argv peluncuran Codex app-server; isi dialek gemini/opencode/grok; cara Orca memicu compaction ACP; penyapu heartbeat dan nilai timeout; handler Slack masuk; nama berkas DB item bot. Dipastikan di ADR 34.0/37.0/39.0 masing-masing.
