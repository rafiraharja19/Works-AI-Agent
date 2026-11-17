# Inventaris fitur enam repo rujukan dan perbandingannya dengan Works

Tanggal: 2026-11-17. Lanjutan dari [audit-rujukan-eksternal.md](audit-rujukan-eksternal.md); laporan itu menilai enam keinginan pemilik, dokumen ini memindai semua fitur yang tampak di permukaan tiap repo. Baca-saja; tidak ada kode Works yang diubah. Rencana: [rencana-adopsi-rujukan.md](rencana-adopsi-rujukan.md).

SHA sama dengan audit sebelumnya (diperiksa ulang, tidak berubah): hermes-agent `458a0046ad6c`, openclaw `53278c30303f`, opencode `a0777f318202`, orca `37beab43271f`, ponytail `96608e078b2d`, caveman `9b243662ff98`. Works: HEAD `477c0327` (1.10.0).

## Ringkasan

<!-- RINGKASAN -->

## Cara membaca
- **Bukti** repo luar ditulis `repo/path:baris`. Untuk fitur yang berupa paket atau folder, buktinya adalah berkas manifes atau berkas masuknya; isi folder tidak selalu dibaca.
- **Status di repo:** `S` = ada di kode dan terdaftar di permukaan pengguna (tool, perintah, manifes plugin); `E` = repo sendiri menandainya eksperimental atau opt-in; `K` = hanya klaim di README/dokumen. **Kestabilan tidak saya uji**; `S` berarti "terpasang di kode", bukan "terbukti andal".
- **Label Works:** `=` sudah ada, setara atau lebih baik · `P` sudah ada, perlu diperbaiki · `S+` sudah ada, perlu disempurnakan · `+` belum ada, layak ditambahkan · `×` belum ada, tidak relevan atau ditolak.
- Fakta dan penilaian dipisah: kolom Works dan Bukti adalah fakta; Label, Nilai, Ukuran, Risiko, Catatan adalah penilaian.

## Matriks utama

<!-- MATRIKS -->

## Asumsi dan hal yang tidak terverifikasi

<!-- ASUMSI -->

---

# Lampiran: inventaris mentah per repo

## L.1 Hermes Agent (`458a0046ad6c`)

| Kategori | Fitur | Deskripsi singkat | Bukti | Status |
|---|---|---|---|---|
| Provider & model | 39 paket provider model | anthropic, gemini, openrouter, bedrock, vertex, deepseek, xai, lmstudio, ollama-cloud, dst. sebagai plugin | `hermes-agent/plugins/model-providers/` (39 subfolder) | S |
| Provider & model | Pool kredensial dan fallback | Beberapa kunci per provider, rotasi, cadangan | `agent/credential_pool*.py`, `agent/fallback*.py` | S |
| Provider & model | Login langganan (Codex, Qwen, Nous) | Provider `openai-codex`, `qwen-oauth`, `nous` | `plugins/model-providers/openai-codex`, `qwen-oauth`, `nous` | S |
| Provider & model | `/model`, `/reasoning`, `/fast` | Ganti model, tingkat penalaran, mode cepat per sesi | `hermes_cli/commands.py:191`, `:224`, `:227` | S |
| Provider & model | Mixture of Agents `/moa` | Satu prompt dijalankan lewat preset beberapa model lalu digabung | `hermes_cli/commands.py:168`; `agent/moa*.py` | S |
| Provider & model | Model bantu (auxiliary) per tugas | Model kecil terpisah untuk ringkas, judul, tinjauan | `agent/auxiliary*.py` | S |
| Memori & konteks | MEMORY.md + USER.md beku | Dua berkas kecil, snapshot di prompt sistem | `tools/memory_tool.py:2-5` | S |
| Memori & konteks | Tinjauan latar belajar sendiri | Fork agent menulis memori/skill setelah giliran | `agent/background_review.py:1-6` | S |
| Memori & konteks | `/refine` | Tinjau percakapan sekarang, simpan pelajaran | `hermes_cli/commands.py:158` | S |
| Memori & konteks | `session_search` | Cari percakapan lama | `tools/session_search_tool.py:950` | S |
| Memori & konteks | Penyedia memori pihak ketiga | byterover, retaindb sebagai plugin | `plugins/memory/` | S |
| Memori & konteks | Kompresi konteks `/compress` | Ringkas percakapan, manual atau otomatis | `hermes_cli/commands.py:115`; `agent/context_compressor*.py` | S |
| Memori & konteks | `/rewind`, `/undo`, `/retry`, `/branch` | Kembali ke prompt lama untuk sunting/cabang; cabang sesi | `hermes_cli/commands.py:100`, `:103`, `:105`, `:110` | S |
| Memori & konteks | Berkas konteks proyek | AGENTS.md dan sejenisnya dimuat dan dipindai | `agent/context_file*.py`; `tools/threat_patterns.py:1-9` | S |
| Memori & konteks | Linimasa belajar `/journey` | Graf dan linimasa apa yang dipelajari | `hermes_cli/commands.py:142`; `agent/learning_graph.py` | S |
| Tool/skill/plugin/MCP | Tool berkas, terminal, proses | `read_file`, `write_file`, `patch`, `search_files`, `terminal`, `process_manage` | `tools/file_tools.py:1421-1448`, `terminal_tool.py:1875`, `process_registry.py:2706` | S |
| Tool/skill/plugin/MCP | Web search/extract multi-penyedia | 11 penyedia (tavily, exa, brave, searxng, ddgs, firecrawl, dst.) | `tools/web_tools.py:563-570`; `plugins/web/` | S |
| Tool/skill/plugin/MCP | `execute_code` | Kode Python memanggil tool lewat RPC | `tools/code_execution_tool.py:945` | S |
| Tool/skill/plugin/MCP | Browser | Otomasi browser lokal, CDP, cloud (browserbase), profil asli, brankas | `tools/browser_tool.py`, `browser_cdp_tool.py:503`, `browser_vault_tool.py:737`; `plugins/browser/` | S |
| Tool/skill/plugin/MCP | Computer use | Kendali desktop | `tools/computer_use_tool.py:11` | S |
| Tool/skill/plugin/MCP | Skill: daftar, lihat, kelola, bundel | `skills_list`, `skill_view`, `skill_manage`, `/bundles` | `tools/skills_tool.py:773`, `:805`, `skill_manager_tool.py:943`; `commands.py:269` | S |
| Tool/skill/plugin/MCP | Curator skill | Umur skill 14/30 hari, arsip, konsolidasi opt-in | `agent/curator.py:1-7`, `:30-34` | S (konsolidasi E) |
| Tool/skill/plugin/MCP | Klien MCP lengkap | OAuth (termasuk device flow), sampling, elicitation, cek kesehatan, cache skema | `tools/mcp_oauth_device.py`, `mcp_tool_sampling.py`, `mcp_elicitation_form.py`, `mcp_tool_health.py` | S |
| Tool/skill/plugin/MCP | Cek malware paket MCP (OSV) | Sebelum `npx`/`uvx`, tanya OSV untuk advisori MAL-* | `tools/osv_check.py:1-6` | S |
| Tool/skill/plugin/MCP | Katalog plugin | Indeks plugin yang bisa dipasang | `plugin-catalog/` (tidak dibaca isinya) | S |
| Tool/skill/plugin/MCP | Gambar, video, TTS, vision | `image_generate` (8 penyedia), `video_generate` (4), `text_to_speech`, `vision_analyze`, `video_analyze` | `tools/image_generation_tool.py:1054`, `video_generation_tool.py:367`, `tts_tool.py:687`, `vision_tools.py:1035`, `:1197` | S |
| Tool/skill/plugin/MCP | LSP | Diagnostik bahasa untuk agent | `agent/lsp/` | S |
| Orkestrasi & subagen | `delegate_task` | Subagen, asinkron, bisa dilanjutkan, log langsung | `tools/delegate_tool.py:980`; `tools/async_delegation.py` | S |
| Orkestrasi & subagen | Kanban multi-agent | Papan tugas dengan dispatcher | `tools/kanban_tools.py`; `plugins/kanban/`; `commands.py:292` | S |
| Orkestrasi & subagen | `/goal`, `/subgoal`, `/plan` | Tujuan persisten dengan kriteria tambahan; mode rencana | `commands.py:151`, `:166`, `:170` | S |
| Orkestrasi & subagen | `/steer`, `/queue`, `/busy` | Sisipkan pesan setelah tool call berikut; antre prompt; perilaku saat sibuk | `commands.py:145`, `:149`, `:241` | S |
| Orkestrasi & subagen | `/bg`, `/btw` | Sesi latar; pertanyaan sampingan tanpa mengganggu | `commands.py:136`, `:138` | S |
| Orkestrasi & subagen | `/review` | Subagen independen meninjau pekerjaan | `commands.py:160` | S |
| Orkestrasi & subagen | `/worktree` | Buat, daftar, pangkas git worktree | `commands.py:112` | S |
| Orkestrasi & subagen | Backend eksekusi | local, docker (dengan proxy egress), ssh, modal, daytona, vercel sandbox | `tools/environments/*.py`; `commands.py:174` | S |
| Orkestrasi & subagen | Adapter ACP | Hermes sebagai agent di editor | `acp_adapter/` | S |
| Kanal & akses jarak jauh | 26 platform pesan | telegram, whatsapp, discord, slack, signal, matrix, email, sms, teams, line, ntfy, a2a, dst. | `plugins/platforms/` (26 subfolder) | S |
| Kanal & akses jarak jauh | Server API kompatibel OpenAI | Gateway membuka rute gaya OpenAI, run, cron | `gateway/platforms/api_server_openai_routes.py`, `api_server_runs.py` | S |
| Kanal & akses jarak jauh | Webhook masuk | Ingress, filter, penggabungan, pengiriman | `gateway/platforms/webhook*.py` | S |
| Kanal & akses jarak jauh | `/handoff` | Pindahkan sesi ke platform pesan | `commands.py:108` | S |
| Kanal & akses jarak jauh | Suara: `/voice`, `/wake`, TTS streaming | Mode suara, kata bangun, TTS otomatis di kanal | `commands.py:236`, `:239`; `gateway/platforms/base_streaming_tts.py` | S |
| Keamanan & izin | Persetujuan perintah berlapis | Deteksi pola berbahaya, smart approval, lantai keras, `/yolo` | `tools/approval*.py` (±30 modul); `commands.py:219`, `:221` | S |
| Keamanan & izin | Gerbang persetujuan tulis memori/skill | Mati bawaan | `tools/write_approval.py:4-12` | S |
| Keamanan & izin | Pola ancaman dan pemindai skill | 24 pola; pindai statis skill | `tools/threat_patterns.py`; `tools/skills_guard.py:1-8` | S |
| Keamanan & izin | Penyamaran rahasia | Banyak penyamar (kredensial, telepon, DB, brankas) | `agent/redact*.py` | S |
| Keamanan & izin | Henti darurat global (ESTOP) | `hermes pause`: cron, kanban, dan giliran baru berhenti; yang berjalan tidak dibunuh | `agent/estop.py:1-5` | S |
| Keamanan & izin | Checkpoint dan `/rollback`, `/snapshot` | Pulihkan berkas; snapshot konfigurasi/keadaan | `agent/checkpoints*.py`; `commands.py:117`, `:119` | S |
| Penjadwalan & otomasi | Cron | Job, run terlewat, antrean pengiriman, pin model, pindai prompt | `cron/scheduler.py`, `missed_runs.py`, `prompt_scan.py`; `tools/cronjob_tools.py:1281` | S |
| Penjadwalan & otomasi | Blueprint dan saran otomasi | Templat job; saran otomasi yang bisa diterima/ditolak | `cron/blueprint_catalog.py`; `commands.py:283`, `:286` | S |
| Penjadwalan & otomasi | `/loop`, `/heartbeat` | Ulang prompt berkala di sesi; prompt berulang saat idle | `commands.py:154`, `:162` | S |
| Penjadwalan & otomasi | Hook | Hook verifikasi dan hook masukan manusia | `agent/verify_hooks.py`; `tools/human_input_hooks.py` | S |
| UI/UX & onboarding | Aplikasi desktop, TUI, dasbor web | Electron, TUI, web | `apps/desktop/`, `ui-tui/`, `web/` | S |
| UI/UX & onboarding | Onboarding | Alur pertama kali | `agent/onboarding*.py` | S |
| UI/UX & onboarding | Palet perintah, tema, kepribadian | `/palette`, `/skin`, `set_theme`, `/personality` | `commands.py:197`, `:231`, `:320`; `tools/set_theme_tool.py:90` | S |
| UI/UX & onboarding | Tool GUI desktop | preview, anotasi, tur, tip, fokus panel, baca terminal | `tools/preview_tool.py:72`, `annotate_preview_tool.py:86`, `tour_tool.py:153`, `tip_tool.py:76` | S |
| UI/UX & onboarding | Profil terpisah | Beberapa profil Hermes | `commands.py:180` | S |
| UI/UX & onboarding | Maskot (`/pet`, `/hatch`), pencapaian | Hiasan | `commands.py:271`, `:273`; `plugins/hermes-achievements` | S |
| Hemat token & gaya keluaran | Cache prompt | Prefiks beku dan cakupan cache | `agent/prompt_cache*.py` | S |
| Hemat token & gaya keluaran | Pengusiran gambar lama, penumpahan keluaran hook | Buang gambar lama dari konteks; keluaran panjang ke berkas | `agent/image_eviction.py`; `tools/hook_output_spill.py` | S |
| Observabilitas & biaya | `/usage`, `/insights`, `/status`, `/context` | Pemakaian, analitik, status, isi konteks | `commands.py:172`, `:177`, `:324`, `:331` | S |
| Observabilitas & biaya | Trajektori dan evaluasi | Rekam jejak untuk pelatihan; harness evaluasi | `agent/trajectory*.py`; `evals/` | S |
| Lainnya | Impor/ekspor sesi | `/export`, `/import`, `/save` | `commands.py:98`, `:122`, `:124` | S |
| Lainnya | Integrasi khusus | Home Assistant, Feishu, Discord tool, Microsoft Graph, Google Meet | `tools/feishu_doc_tool.py:67`, `tools/microsoft_graph_client.py`, `plugins/google_meet` | S |

## L.2 OpenClaw (`53278c30303f`)

| Kategori | Fitur | Deskripsi singkat | Bukti | Status |
|---|---|---|---|---|
| Provider & model | ±90 ekstensi provider | anthropic, openai, google, groq, openrouter, ollama, lmstudio, litellm, bedrock, dst. | `openclaw/extensions/<nama>/` | S |
| Provider & model | Katalog model | Daftar model dan kapabilitas | `src/model-catalog/` | S |
| Provider & model | Login langganan | `codex`, `github-copilot`, `copilot-proxy`, `opencode` | `extensions/codex`, `github-copilot`, `copilot-proxy` | S |
| Provider & model | Penyedia rahasia eksternal | 1Password, HashiCorp Vault sebagai SecretRef | `extensions/onepassword`; `extensions/vault/openclaw.plugin.json:5` | S |
| Memori & konteks | Memori inti berbasis berkas | Cari, periksa, indeks ulang berkas memori | `extensions/memory-core/openclaw.plugin.json:24` | S |
| Memori & konteks | Active memory | Recall terbatas sebelum jawaban; "Remember" per agent, hanya percakapan privat | `extensions/active-memory/openclaw.plugin.json:11` | S |
| Memori & konteks | Memori vektor LanceDB | Auto-recall, auto-capture | `extensions/memory-lancedb/openclaw.plugin.json:11` | S |
| Memori & konteks | Memory wiki | Kompilator wiki, ramah Obsidian | `extensions/memory-wiki/openclaw.plugin.json:15` | S |
| Memori & konteks | Knowledge berbukti | Pengetahuan dengan bukti yang bisa diperiksa | `extensions/knowledge/openclaw.plugin.json:8` | S |
| Memori & konteks | Mesin konteks yang bisa diganti | Registri, pengawas kompaksi, batas byte transkrip | `src/context-engine/registry.ts`, `compaction-watchdog.ts` | S |
| Memori & konteks | Instruksi pribadi | Tool untuk instruksi pribadi | `src/agents/tools/personal-instructions-tool.ts` | S |
| Tool/skill/plugin/MCP | SDK plugin + ±200 ekstensi | Manifes `openclaw.plugin.json` | `src/plugin-sdk/`; `extensions/` | S |
| Tool/skill/plugin/MCP | Skill dan Skill Workshop | Pustaka skill; bengkel pembuatan skill | `src/skills/`; `extensions/skill-workshop/package.json:5` | S |
| Tool/skill/plugin/MCP | Code Mode (QuickJS WASM) | Eksekusi JavaScript terkunci | `extensions/code-mode-quickjs/openclaw.plugin.json:4` | S |
| Tool/skill/plugin/MCP | Deep research | Riset terbatas dengan temuan bersumber dan celah eksplisit | `extensions/deep-research/openclaw.plugin.json:4` | S |
| Tool/skill/plugin/MCP | Web fetch/search terjaga | Ambil web dengan atribut dan visibilitas | `src/agents/tools/web-fetch.ts`, `web-guarded-fetch.ts`, `web-search.ts` | S |
| Tool/skill/plugin/MCP | PDF, gambar, video, musik, TTS | Tool media generatif dan analisis | `src/agents/tools/pdf-tool.ts`, `image-generate-tool.ts`, `video-generate-tool.ts`, `music-generate-tool.ts`, `tts-tool.ts` | S |
| Tool/skill/plugin/MCP | Keluaran terstruktur dan tugas LLM JSON | Tool keluaran terstruktur; plugin tugas JSON-saja | `src/agents/tools/structured-output-tool.ts`; `extensions/llm-task/package.json:5` | S |
| Tool/skill/plugin/MCP | Peninjau diff | Penampil diff hanya-baca | `extensions/diffs/package.json:4` | S |
| Tool/skill/plugin/MCP | Transfer berkas antar-node | `file_fetch`, `dir_list`, `dir_fetch`, `file_write` | `extensions/file-transfer/package.json:4` | S |
| Tool/skill/plugin/MCP | Computer, screen, terminal | Kendali komputer, layar, terminal | `src/agents/tools/computer-tool.ts`, `screen-tool.ts`, `terminal-tool.ts` | S |
| Tool/skill/plugin/MCP | MCP + relay/event | Klien MCP; relay dan event | `src/mcp/`; `extensions/mcp-relay`, `mcp-events` | S |
| Tool/skill/plugin/MCP | Impor dari agent lain | Claude Code/Desktop, Hermes | `extensions/migrate-claude/openclaw.plugin.json:8`; `extensions/migrate-hermes` | S |
| Orkestrasi & subagen | Sesi antar-agent | spawn, send, list, history, yield, search | `src/agents/tools/sessions-spawn-tool.ts`, `sessions-send-tool.ts`, `sessions-list-tool.ts` | S |
| Orkestrasi & subagen | Subagen, delegasi, goal | `subagents-tool`, `openclaw-delegate-tool`, `goal-tools` | `src/agents/tools/subagents-tool.ts`, `goal-tools.ts` | S |
| Orkestrasi & subagen | Workboard dan Boards | Kartu kerja dengan dispatch pekerja; papan | `extensions/workboard/openclaw.plugin.json:22`; `src/boards/` | S |
| Orkestrasi & subagen | Lobster | Pipeline bertipe dengan persetujuan yang bisa dilanjutkan | `extensions/lobster/openclaw.plugin.json:8` | S |
| Orkestrasi & subagen | Auto Review | Tinjauan otomatis terikat sandbox | `extensions/autoreview/package.json:5` | S |
| Orkestrasi & subagen | ACP, A2A | Protokol agent-klien dan agent-ke-agent | `src/acp/`; `extensions/a2a`, `acpx` | S |
| Orkestrasi & subagen | Pekerja awan dan sandbox | Crabbox, OpenShell | `extensions/crabbox/package.json:5`; `extensions/openshell/package.json:4` | S |
| Kanal & akses jarak jauh | Gateway berautentikasi 4 mode | token, password, Tailscale, proxy tepercaya | `src/gateway/auth.ts:57-60` | S |
| Kanal & akses jarak jauh | Identitas perangkat Ed25519 + scope | 11 scope operator | `src/infra/device-identity.ts:1`; `src/gateway/operator-scopes.ts:1-11` | S |
| Kanal & akses jarak jauh | Web Push dan push iOS | Notifikasi persetujuan | `src/gateway/approval-web-push.ts:1-2`; `exec-approval-ios-push.ts` | S |
| Kanal & akses jarak jauh | ±25 kanal pesan | telegram, whatsapp, discord, slack, signal, imessage, matrix, msteams, line, sms, irc, nostr, twitch, zalo, dst. | `extensions/<kanal>/` | S |
| Kanal & akses jarak jauh | Aplikasi asli + node host | Android, iOS, macOS, Linux; node menjalankan perintah/kamera/layar | `apps/android`, `apps/ios`, `apps/macos`; `src/node-host/` | S |
| Kanal & akses jarak jauh | Talk, panggilan suara, bot rapat | Mode suara; telepon Twilio/Telnyx/Plivo; Meet/Zoom/Teams | `src/talk/`; `extensions/voice-call/openclaw.plugin.json:9`; `extensions/google-meet`, `zoom-meetings` | S |
| Kanal & akses jarak jauh | Berbagi sesi hanya-baca | Sesi terlihat di gateway berpasangan | `extensions/session-share/package.json:5` | S |
| Kanal & akses jarak jauh | Tool `message` dan polling | Kirim pesan lintas kanal dengan kebijakan sumber; jajak pendapat | `src/agents/tools/message-tool.ts`, `message-tool-source-policy.ts` | S |
| Keamanan & izin | Persetujuan eksekusi | allow-once/always/deny, batas waktu, pemulihan | `src/gateway/exec-approval-manager.ts:81-83`, `:707` | S |
| Keamanan & izin | Doctor | Pemeriksaan kesehatan: konfigurasi, autentikasi gateway, cron, model, kebijakan | `src/flows/doctor-*.ts`; `extensions/policy/package.json:5` | S |
| Keamanan & izin | Audit dan rahasia | Modul audit; pengelolaan rahasia dan tool `secrets` | `src/audit/`; `src/secrets/`; `src/agents/tools/secrets-tool.ts` | S |
| Keamanan & izin | Akses pengunjung | Hibah akses lewat Cloudflare Access | `extensions/visitor-access/package.json:5` | S (internal) |
| Penjadwalan & otomasi | Cron + tool cron | Job, batas pembuat, daftar-sendiri | `src/cron/`; `src/agents/tools/cron-tool.ts` | S |
| Penjadwalan & otomasi | Auto-reply | Balasan otomatis di kanal | `src/auto-reply/` | S |
| Penjadwalan & otomasi | Advisor berkala | Agent penasihat periodik | `extensions/advisor/package.json:5` | S |
| Penjadwalan & otomasi | Saran tugas | Tool saran tugas | `src/agents/tools/task-suggestion-tools.ts` | S |
| Penjadwalan & otomasi | Hook | Hook siklus hidup | `src/hooks/` | S |
| UI/UX & onboarding | Wizard onboarding dan setup kanal | Alur setup interaktif dan non-interaktif | `src/wizard/`; `src/commands/onboard-non-interactive`; `src/flows/channel-setup.ts` | S |
| UI/UX & onboarding | Control UI web, TUI, dasbor | Antarmuka web dan terminal | `ui/`; `src/tui/`; `src/agents/tools/dashboard-tool.ts` | S |
| UI/UX & onboarding | Canvas, kartu progres, kartu sesi, tema | Permukaan visual yang dikendalikan agent | `src/canvas/`; `src/agents/tools/progress-card-tool.ts`, `theme-tool.ts`; `src/session-cards/` | S |
| UI/UX & onboarding | Logbook | Jurnal kerja dari tangkapan layar node berkala | `extensions/logbook/openclaw.plugin.json:10` | S |
| Hemat token & gaya keluaran | tokenjuice | Pemadatan keluaran exec | `extensions/tokenjuice/package.json:4` | S |
| Observabilitas & biaya | OpenTelemetry dan Prometheus | Ekspor metrik, jejak, log | `extensions/diagnostics-otel/openclaw.plugin.json:5`; `extensions/diagnostics-prometheus` | S |
| Observabilitas & biaya | Trajektori, tangkap proxy, status | Rekam jejak; tangkap lalu lintas; status | `src/trajectory/`; `src/proxy-capture/`; `src/status/` | S |
| Observabilitas & biaya | Laporan tim | Laporan harian/mingguan dari GitHub dan Discord | `extensions/team-reports/openclaw.plugin.json:12` | S |
| Lainnya | Tool GitHub | Status identitas dan publikasi | `src/agents/tools/github-publish-tool.ts` | S |
| Lainnya | Geolokasi, FaceTime, Bonjour | Integrasi perangkat | `extensions/geolocation`, `facetime`, `bonjour` | S |

<!-- LAMPIRAN-LANJUT -->
