# Rencana: semua agen eksternal memakai kemampuan Works (pola Orca)

Status: **draf, menunggu persetujuan pemilik** (2026-12-11). Keputusan arah sudah diambil pemilik 2026-12-11 (KX-5..KX-7). `docs/PLAN.md` dan `rencana-fase-25-34.md` belum diubah; perubahan di §5 diterapkan setelah draf ini disetujui.

Sumber Orca: `stablyai/orca` HEAD `169157f` (2026-12-11), dibaca lewat `gh api` tanpa clone, ditambah pengamatan sesi bot Orca 1.4.304 yang berjalan di mesin pemilik. Audit sebelumnya: [audit-orca-orkestrasi-2026-12-09.md](audit-orca-orkestrasi-2026-12-09.md).

## 1. Masalah

Pemilik ingin setiap agen CLI eksternal (Claude Code, Codex, Antigravity, agen ACP Tier 1/2/Registry, Hermes, OpenClaw) bisa memakai kemampuan Works sepenuhnya: memori, skill, bot, MCP pihak ketiga yang dipasang di Works, API pihak ketiga, dan tool lain di `tool_registry`.

Keadaan rencana sekarang:

| Agen | Tool Works | Dasar |
|---|---|---|
| Claude Code, Codex, Antigravity (Chat) | Ya | K-20, 37.4, 37.5 (K-25), KM-7 |
| Agen ACP dengan `mcpCapabilities` (Chat) | Ya | 37.5, 37.6a |
| Bot dengan mesin CLI | Ya | 37.11b, 40.5b |
| Hermes, OpenClaw | **Tidak** | KX-1, KM-6 |
| Agen di mode Terminal (KO-2) | **Tidak ditulis** | 34.5c hanya katalog + status hook |
| Blok aturan Works ke agen | **Tidak ditulis** | Orca punya; Works belum |
| Tool MCP pihak ketiga milik Works | **Tidak jelas** | `tool_registry.py:61-62` (`mcp`, `mcp_call`) bertanda `RESERVED` |

## 2. Cara kerja Orca (yang disalin, KO-12)

| Pola | Cara kerja Orca | Path Orca |
|---|---|---|
| Tool lewat MCP per sesi | Claude: `mcpServers` di opsi Agent SDK; Codex: thread config; ACP: `mcpServers` di `session/new` lewat stdin. Tidak menulis config milik pemilik; sesi yang dibuka di luar Orca tidak melihat tool itu | `src/main/bots/bot-tools-claude.ts`, `bot-tools-codex.ts`, `bot-tools-acp.ts` |
| Server agen sendiri + server Orca | Daftar gabungan; server Orca menang bila namanya sama; nama server milik agen dibaca dulu | `bot-tools-acp.ts` (`acpLaunchServers`), `src/main/mcp-servers/agent-own-mcp-server-names.ts` |
| Rahasia tidak sampai ke CLI | Server MCP dengan header tersimpan atau sign-in Orca diganti alamat relay Orca + token; tidak ada nilai rahasia di argv, env, atau config CLI. Token bot juga menamai bot ke runtime | `src/main/mcp-servers/session-mcp-tools.ts` |
| Token sesi | Env `ORCA_BOT_TOOLS_TOKEN`, `ORCA_AGENT_SESSION_SPAWN_TOKEN` per sesi | `src/main/runtime/agent-session/environment/structured-session-child-env.ts` |
| Blok aturan | Claude: `systemPrompt: { type: 'preset', preset: 'claude_code', append }`; Codex: `developerInstructions` (hanya thread baru); ACP: per agen (berkas konteks folder, config dir OpenCode, aturan Cursor) karena ACP tidak punya kanal standar | `src/main/claude/structured/launch/claude-bot-session-options.ts`, `src/main/codex/structured/launch/codex-bot-launch-options.ts`, `src/main/acp/launch/acp-instructions.ts` |
| Instruksi tercatat | Preamble yang benar-benar diberikan dicatat per sesi; fork/resume tidak dihitung menerima ulang | `src/main/bots/bot-session-instructions.ts` |
| Skill | Folder skill bot ditautkan ke root skill tiap agen; Codex menerima `linkedSkillsRoot`, bila ditolak daftar skill masuk giliran | `bot-own-skills-dir-link.ts`, `codex-bot-launch-options.ts` |
| Mode Terminal | Identitas Orca diwariskan ke env PTY | `src/main/ipc/pty/host-env/inherited-orca-identity-env.ts` |

Tidak disalin: CLI `orca` sebagai jalur kemampuan. Di Works semua kemampuan sudah ada di `tool_registry`, jadi satu jalur MCP cukup (CLI `works` tetap opsional, [audit-orca.md](audit-orca.md) butir 4). Daftar ditolak T-1..T-6 tetap berlaku.

## 3. Keputusan pemilik (2026-12-11)

| ID | Keputusan |
|---|---|
| KX-5 | **KX-1 dicabut.** Hermes, OpenClaw, dan semua agen ACP (Tier 1, Tier 2, Registry) mendapat Works MCP sesi seperti 37.4, bila agen menerima server MCP luar. Agen yang tidak menerima ditandai "tanpa tool Works" (sama dengan 37.5). KM-6 digantikan: memori lewat Works MCP (K-25), bukan opsi hanya-baca. KX-4 dipersempit: tool **bawaan** agen tetap memakai aturan izinnya sendiri; tool **Works** selalu lewat kartu izin Works |
| KX-6 | **Mode Terminal mendapat Works MCP sesi** lewat konfigurasi per peluncuran (pola Orca), tanpa mengubah config global pemilik. Panggilan tool Works dari terminal memunculkan kartu izin Works; tool bawaan agen tetap milik TUI (batas KO-2) |
| KX-7 | **Blok aturan Works per agen** disalin dari pola Orca: Claude append ke preset `claude_code`, Codex `developerInstructions`, ACP per dialek. Cara penyampaian menjadi field katalog 37.6c |

## 4. Invarian (turunan pola Orca, tidak bisa ditawar)

1. Tool Works dijalankan di proses Works. Jalurnya sama dengan chat biasa: `approval_policy`, mode kerja, `audit_log`, penyamaran rahasia, `untrusted`.
2. Tidak ada kunci provider, token konektor, atau header MCP milik Works di argv, env, atau berkas config agen. Server MCP pihak ketiga milik Works hanya dicapai lewat Works MCP sesi (relay).
3. Token Works MCP: acak per sesi, hanya loopback, menamai sesi + agen (+ Bot bila ada), dicabut saat sesi atau tab ditutup, tidak pernah tercatat di log atau audit.
4. Config milik pemilik (`~/.claude.json`, `~/.codex/config.toml`, config agy/Hermes/OpenClaw) tidak ditulis. Pengecualian hanya lewat konfirmasi + backup (37.5).
5. Blok aturan tidak memuat rahasia, dan tidak memuat isi `MEMORY.md`/memori sebagai perintah (memori dikutip sebagai catatan, pola `quotedBotMemory` Orca).
6. Tool yang `LOCKED` untuk subagen tetap terkunci untuk agen eksternal.
7. Tanpa flag lewati izin (T-1). Hook tidak memutuskan izin (T-6).

## 5. Perubahan irisan

Tidak ada fase baru. Tiga irisan baru disisipkan, dan enam irisan direvisi.

| Irisan | Jenis | Isi | Selesai bila | Test |
|---|---|---|---|---|
| 37.4 🔒 | revisi | Tambah: token sesi per peluncuran (invarian 3); tool MCP pihak ketiga Works ikut terdaftar dan dieksekusi di Works lewat `mcp_call` (status `RESERVED` di `tool_registry.py` diganti tingkat izin nyata); gabung dengan server milik agen, server Works menang bila nama sama (`agent-own-mcp-server-names.ts`) | Agen memanggil tool MCP pihak ketiga Works tanpa pernah menerima kredensialnya | Env/argv/config anak tanpa rahasia (scan string); token salah = tolak; token sesi lain = tolak; token dicabut saat sesi berakhir |
| 37.4b 🔒 | **baru** (setelah 37.4) | **Blok aturan Works (KX-7).** `cli_engine/instructions.py`: satu pembuat blok (kemampuan Works yang tersedia, aturan izin, keluaran `untrusted`, memori sebagai catatan). Penyampaian: Claude SDK `system_prompt` preset `claude_code` + `append`; Codex `developerInstructions` hanya di thread baru; instruksi yang diberikan dicatat per sesi (pola `bot-session-instructions.ts`). Salin dari `claude-bot-session-options.ts`, `codex-bot-launch-options.ts` | Claude dan Codex di Works menyebut tool Works dan mengikuti aturan izin | Blok tidak berisi rahasia; resume tidak mengirim ulang; fork tidak dihitung menerima |
| 37.4c 🔒 | **baru** (setelah 37.4b; 34.5c sudah ada) | **Works MCP + blok aturan di mode Terminal (KX-6).** Per peluncuran tab: Claude `--mcp-config <berkas sementara>` + `--append-system-prompt`; Codex `-c mcp_servers.*` + instruksi per sesi; agen lain lewat field katalog bila ada, selain itu "tanpa tool Works". Token di env PTY hanya untuk tab itu; berkas sementara di folder data Works, dihapus saat tab ditutup | Agen di tab terminal memanggil tool Works dan kartu izin Works muncul | Config global pemilik tidak berubah (hash sebelum/sesudah); token tab A ditolak di tab B; berkas sementara terhapus saat tab ditutup |
| 37.5 🔒 | revisi | Catatan KX-5: berlaku juga untuk Hermes/OpenClaw dan agen Registry | — | — |
| 37.6a 🔒 | revisi | Dialek ACP menyampaikan blok aturan (salin `acp-instructions.ts`: berkas konteks folder, config dir OpenCode, aturan Cursor); `mcpServers` sesi dari 37.4 | Agen ACP dengan dialek menerima blok aturan | Agen ACP palsu: blok diterima lewat kanal dialek; berkas konteks dihapus setelah sesi |
| 37.6c 🔒 | revisi | Field katalog baru: `instruction_delivery` (`append_system_prompt` / `developer_instructions` / `context_file` / `config_dir` / `none`) dan `terminal_mcp` (cara memberi MCP di Terminal, atau `none`) | Menambah agen = satu entri, termasuk dua field ini | Entri tanpa field = `none`, bukan galat |
| 40.0 | revisi | ADR juga mencatat per agen (Hermes, OpenClaw, Tier 1/2): dukungan MCP luar (`mcpCapabilities` atau config), kanal instruksi, dan cara Terminal menerima MCP. KX-1 dan KM-6 dicatat sebagai dicabut | ADR mengisi dua field 37.6c untuk tiap agen | — |
| 40.2 / 40.3 | revisi | Profil Hermes/OpenClaw memakai Works MCP sesi + blok aturan bila ADR mendukung; bila tidak, "tanpa tool Works" | Hermes memanggil `memory_search` Works dan kartu izin muncul untuk tool tulis | Biner palsu: tanpa MCP = lencana "tanpa tool Works" |
| 40.6 | revisi | `security-model.md`: KX-4 baru (izin tool bawaan vs tool Works), invarian §4; kasus `uji-kapabilitas.md` untuk Terminal + Hermes | Kasus live lulus oleh pemilik | — |

**37.4 sesi 1 (selesai):** hanya tool `SELECTABLE`, lewat listener per sesi (`cli_engine/works_mcp.py`); selain daftar baca selalu berkartu (`security-model.md` §21). Belum dikerjakan: tool MCP pihak ketiga lewat `mcp_call`, penggabungan dengan server milik agen, dan status `UNLISTED`.

Urutan Fase 37 menjadi: `… 37.3 → 37.4 → 37.4b → 37.4c → 37.5 → …` (lainnya tetap).

Mockup: tidak ada layar baru. Lencana "tanpa tool Works" di Settings > Agents 37.11c (sudah direncanakan) dipakai juga untuk Hermes/OpenClaw dan tab Terminal.

## 6. Risiko

- **Token di env PTY (37.4c):** proses lain yang dijalankan agen di terminal yang sama bisa membaca token dan memanggil Works MCP. Batasnya: token hanya loopback, hanya tab itu, dan tool tulis tetap lewat kartu Works. Risiko ini diterima dan ditulis di `security-model.md`.
- **Token di env CLI (37.4):** `Bash` di dalam CLI bisa membaca `WORKS_MCP_TOKEN` dan memanggil listener tanpa lewat `PreToolUse`. Batasnya: loopback, hanya percakapan itu, hanya selagi giliran jalan, dan tool berefek tetap lewat kartu Works.
- **Prompt injection lewat tool Works:** keluaran tool Works ke agen eksternal tetap ditandai `untrusted`; agen eksternal tidak bisa menyetujui kartunya sendiri (KO-8, K2).
- **Agen mengabaikan server MCP luar:** dicatat, bukan galat (pola Orca "agent yang mengabaikan MCP host dicatat"); lencana "tanpa tool Works".

## 7. Belum terverifikasi

- `MCP_TOOL_TIMEOUT` dan jawaban SSE yang menunggu kartu belum diuji dengan Claude Code nyata (37.7).
- Dukungan MCP client Hermes Agent dan OpenClaw (dipastikan ADR 40.0).
- Flag Codex untuk MCP dan instruksi per peluncuran di mode Terminal (`-c mcp_servers.*`, instruksi tambahan) pada versi terpasang (ADR 37.0).
- Apakah `--append-system-prompt` dan `--mcp-config` masih ada di Claude Code versi terpasang (Orca memprobe flag per versi CLI; 37.4c ikut memprobe).
