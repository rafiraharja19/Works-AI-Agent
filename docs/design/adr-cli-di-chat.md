# ADR: Claude Code, Codex, dan Antigravity sebagai mesin chat Works

Status: **disetujui pemilik 2026-12-22** (arah: 2026-11-17 K-20..K-30 dan 2026-12-09 KM-7). Spike Fase 37.0 dan [studi Orca](#studi-perilaku-orca) 2026-12-22. Isinya: [Keputusan pemilik](#keputusan-pemilik-2026-12-22). Pelaksanaan: Fase 37 di [rencana-fase-25-34.md](rencana-fase-25-34.md). Kode aplikasi: kerangka 37.1, adapter Claude Code 37.2, serta izin dan percaya per folder 37.3 (`services/agent/cli_engine/`, belum didaftarkan di registry). Perilaku yang berlaku: [security-model.md bagian 21](../security-model.md#21-mesin-cli-di-chat-fase-372-dan-373-adapter-claude-code-belum-didaftarkan).

Tanda bukti di dokumen ini: **[UJI]** dijalankan di laptop pemilik 2026-12-22 · **[KUTIP]** dari dokumen resmi, diakses 2026-12-22 · **[DUGA]** kesimpulan yang belum diuji.

## Konteks
Pemilik ingin memilih "Claude Code", "Codex", atau "Antigravity" di composer, memilih model yang ditawarkan CLI itu, lalu mengobrol lewat CLI tersebut di jendela chat Works, dengan kapabilitas Works bisa dipakai CLI. Works menjadi GUI ketiga CLI.

Yang ada sekarang: `coding_agent` menjalankan `claude -p --output-format json --restricted` satu-tembak di worktree, MCP dan web dimatikan, token langganan disimpan Works (`services/agent/external_agents.py`). Works punya server MCP hanya-baca (`services/agent/mcp_serve.py`).

## Rekomendasi singkat
1. Tiga CLI bisa dipakai lewat antarmuka terprogram resmi, dengan server MCP luar dan jalur izin ke Works **[UJI]**. Syarat BERHENTI untuk `agy` tidak terpenuhi: `agy acp` ada dan memakai MCP luar.
2. Jalur izin tiap CLI **tidak cukup sendirian**. Tiap CLI punya celah berbeda (tabel Risiko). Works harus menutupnya, bukan mengandalkan setelan bawaan.
3. Keputusan 1 sampai 11 sudah dijawab. Chat CLI di desktop bawaannya tanpa kartu izin; Manual bisa dipilih per chat ([Mode izin](#mode-izin-chat-cli)).

## Keputusan yang sudah ada

| ID | Keputusan pemilik |
|---|---|
| K-20 | Semua tool Works tersedia untuk CLI lewat MCP sejak awal; tool tulis lewat kartu izin Works |
| K-21 | Folder kerja dipilih per percakapan dari folder yang diizinkan di Access. Tanpa folder, CLI tetap bisa mengobrol dan memakai tool Works. Folder bisa dipilih atau diganti di tengah sesi |
| K-22 | Fase "Mesin CLI di chat" menggantikan 22.5. `coding_agent` lama tetap sampai mesin baru stabil, lalu memakai mesin yang sama |
| K-23 | Jadwal, webhook, dan kanal (Telegram, WhatsApp, email) juga boleh memakai CLI |
| K-24 | `cli_engine/` netral vendor (kontrak `AgentEngine`, skema event bersama, test kontrak). Rincian: [arsitektur-mesin-agent.md](arsitektur-mesin-agent.md) |
| K-25 | Integrasi penuh: CLI sebagai otak, Works sebagai penunjang. Skill, server MCP pihak ketiga, plugin, subagen, dan memori Works dipakai lewat Works MCP sesi agar gerbang Works tetap berlaku. Fitur di dalam loop CLI tidak digantikan |
| K-26 | *(direvisi 2026-12-25, RA-7: pilihan per agen Works, bawaan, atau Off; bawaannya Works)* CLI boleh memakai subagen bawaannya. Tool yang dipanggil subagen tetap lewat kartu izin Works; bila tidak tercakup, subagen bawaan dimatikan untuk mesin itu |
| K-27 | CLI boleh membuat git worktree sendiri di dalam folder yang diizinkan. Works mendeteksi, mencatat, dan tidak menghapusnya otomatis |
| K-28 | *(direvisi 2026-12-25, RA-7: pilihan per agen Works, bawaan, atau Off; bawaannya Works)* Subagen dan worktree milik CLI dipantau dan dibatasi, tidak dimatikan |
| K-29, K-30 | Subagen CLI tampil di kartu Subagents; sesi worktree tampil di sidebar di bawah sesi induk |
| K-4, K-5 | Works tidak menyimpan token; CLI memakai login-nya sendiri |
| KM-1..KM-8 | Mode mesin dan serah-terima (bagian [Mode mesin dan serah-terima](#mode-mesin-dan-serah-terima)) |
| KO-3, KO-13, KO-14 | Claude memakai `claude-agent-sdk`, Codex memakai `openai-codex`, ACP memakai `agent-client-protocol` |

**Bentuk:** CLI adalah mesin agent untuk percakapan yang memilihnya; Works adalah GUI dan penyedia tool. CLI tidak dipakai sebagai model mentah di bawah loop agent Works.

## Spike

Dikerjakan di folder sementara di luar repo dengan venv sendiri (Python 3.14.6, `claude-agent-sdk==0.2.202`, `openai-codex==0.179.0`, `agent-client-protocol==1.1.0`, `mcp` 2.x). Server MCP palsu `works_spike` dengan satu tool `works_marker` di `http://127.0.0.1:8765/mcp` (streamable HTTP). Login CLI yang sudah ada dipakai; token tidak dibaca, disalin, atau dicatat. Tidak ada mode lewati izin. Skrip dan rekaman event tidak dikirim ke repo; fixture test kontrak direkam ulang di 37.2 dan 37.6.

Panggilan yang terpakai: Claude sekitar 19 (**melewati batas 10 yang diminta**), Codex 10, `agy` sekitar 7 lalu kuota habis.

Terpasang **[UJI]**: Claude Code 2.1.355 (masuk claude.ai, paket Pro), Codex 0.179.0 (`Logged in using ChatGPT`), `agy` 1.6.2.

### Cara menjalankan dari Works

| | Claude Code | Codex | Antigravity |
|---|---|---|---|
| Cara jalan | `ClaudeSDKClient` dengan `cli_path` = `claude.exe` pemilik | `CodexClient(CodexConfig(codex_bin=<codex.exe asli>, cwd), approval_handler=...)` | `agy acp`, klien ACP: `initialize` → `session/new` → `session/prompt` |
| Aliran jawaban | `SystemMessage(init)`, `StreamEvent` (dengan `include_partial_messages`), `AssistantMessage`, `UserMessage(ToolResultBlock)`, `RateLimitEvent`, `ResultMessage` | `turn/started`, `item/started`, `item/agentMessage/delta`, `item/commandExecution/outputDelta`, `item/completed`, `thread/tokenUsage/updated`, `turn/completed`, `hook/*` | `session/update` (`agent_message_chunk`, `tool_call`) lalu `stopReason` |
| Kartu izin | callback `can_use_tool` | `item/commandExecution/requestApproval`, `item/fileChange/requestApproval`, `mcpServer/elicitation/request` | `session/request_permission`, pilihan hanya `allow` (sekali) dan `deny` |
| Ditolak | tool tidak jalan | tool tidak jalan | tool gagal; giliran berakhir dengan teks kosong |
| Penangan error | `Tool permission request failed`, berkas tidak dibuat | SDK melempar `RuntimeError`, tidak ada balasan, berkas tidak dibuat, **proses app-server tetap hidup menunggu** | belum diuji (kuota) |
| Tanpa penangan | — | **semua diterima**: berkas dibuat walau sandbox `read-only` | — |
| Lanjut sesi | `resume=<session_id>`, lintas folder berhasil | `thread_resume` dengan `cwd` lain di proses baru berhasil | `session/load` lintas folder kembali sukses; isinya belum diuji |
| Berhenti | `interrupt()`: `error_during_execution`; seluruh pohon proses mati dalam 3 detik | `turn_interrupt`: status `interrupted`, **perintah anak tetap hidup**; mati setelah `close()` | cancel belum diuji; sesudah koneksi ditutup, anak `node.exe` milik MCP pemilik sempat tertinggal |
| MCP luar | HTTP, tersambung; nama `mcp__works_spike__works_marker`; lewat `can_use_tool`; tolak dan izinkan keduanya benar. Server mati = status `failed`, giliran tetap lanjut tanpa error | `-c mcp_servers.works_spike.url=...`; izin datang sebagai elicitation; tolak dan izinkan keduanya benar | HTTP (SSE tidak); meminta izin; skema tool ditulis ke `~/.gemini/antigravity-cli/mcp/` |
| Instruksi tambahan | `system_prompt` preset `claude_code` + `append` berhasil | `developerInstructions` di `thread/start` berhasil | tidak ada di ACP; taruh di prompt pertama **[DUGA]** |
| Daftar model | `get_server_info()["models"]`: `default`, `opus`, `fable`, `sonnet`, `haiku` | `model/list` (saat itu `gpt-6-luna`, `gpt-5.6-luna`) | konfigurasi sesi `model` (bawaan `gemini-4-neon`) dan `thought_level` |
| Mode | `permission_mode` | `approvalPolicy` + `sandbox` | `default`, `accept-edits`, `auto`, `plan` |

Semua baris **[UJI]** kecuali yang ditandai.

### Temuan yang mengubah rancangan **[UJI]**
- **Claude:** `echo hi` lewat tool `PowerShell` jalan **tanpa kartu** (perintah baca diizinkan otomatis); `New-Item` mendapat kartu. Di Windows tool shell bernama `PowerShell`, bukan hanya `Bash`.
- **Claude:** dengan `setting_sources=[]` pun `init` masih memuat 16 skill dan 6 plugin milik pemilik. Apakah hook pemilik ikut jalan belum dipastikan.
- **Claude:** izin subagen lewat `can_use_tool` dengan `agent_id`; penulisan yang ditolak tidak terjadi.
- **Codex:** API publik `Codex`/`AsyncCodex` tidak punya `approval_handler`; hanya `CodexClient` sinkron. Penangan bawaannya menerima semuanya (KO-13 terbukti).
- **Codex:** hook dan profil PowerShell pemilik ikut jalan di dalam app-server (6 sampai 15 `hook/started` per giliran).
- **Codex:** subagen muncul sebagai item `collabAgentToolCall`; perubahan berkasnya meminta izin dengan `threadId` subagen.
- **Antigravity:** di folder yang berada di bawah `trustedWorkspaces` pemilik (termasuk `C:\Users\user`), dua berkas **ditulis tanpa permintaan izin**; shell dan MCP tetap meminta. Di folder tidak tepercaya, penulisan meminta izin. Penulisan di luar workspace gagal tanpa kartu.
- **Antigravity:** kuota habis datang sebagai teks jawaban biasa (`⚠ Individual quota reached ... Resets in 104h9m`) dengan `stopReason: end_turn`, **bukan error**.
- **Antigravity:** aturan global pemilik ikut dimuat ke sesi.

## Akun dan kebijakan **[KUTIP]**

| Penyedia | Kesimpulan | Kutipan |
|---|---|---|
| Anthropic | **Tidak jelas** untuk Agent SDK dengan langganan | Lihat di bawah |
| OpenAI | **Diizinkan** untuk aplikasi lokal pribadi; dilarang komersial atau dihost; otomasi disarankan kunci API | Lihat di bawah |
| Google | **Diizinkan** membungkus harness asli lewat ACP; otomasi terjadwal **tidak jelas** | Lihat di bawah |

**Anthropic**
- [legal-and-compliance](https://code.claude.com/docs/en/legal-and-compliance): "Developers building products or services that interact with Claude's capabilities, including those using the Agent SDK, should use API key authentication"; "developers may not collect, store, or intermediate Claude.ai credentials or session tokens"; "Nor does it prevent an end user from signing in to the unmodified Claude Code binary with their own Claude subscription"; batas paket "assume ordinary, individual usage of Claude Code and the Agent SDK".
- [Agent SDK overview](https://code.claude.com/docs/en/agent-sdk/overview): "Unless previously approved, Anthropic does not allow third party developers to offer claude.ai login or rate limits for their products, including agents built on the Claude Agent SDK."
- [Support 15036540](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan) (halaman bertanggal 2026-10-30): "when you're signed in with your Claude plan, the Claude Agent SDK and claude -p still draw from your subscription limits."
- Bacaan: pemakaian pribadi satu orang dengan biner asli tampaknya ditoleransi, tetapi dokumen pengembang meminta kunci API untuk produk berbasis Agent SDK **[DUGA]**. Bila Works kelak dibagikan ke orang lain, jalur langganan tidak boleh dipakai.
- [authentication](https://code.claude.com/docs/en/authentication): token `claude setup-token` "authenticates with your Claude subscription".

**OpenAI**
- [app-server](https://learn.chatgpt.com/docs/app-server): "If you've built a local or open-source application using Codex app-server authentication, you can continue using it, though we recommend migrating to Sign in with ChatGPT"; "App-server authentication has never been permitted for commercial or hosted services."
- [auth](https://learn.chatgpt.com/docs/auth): "API keys are still the recommended default for automation."
- [Sign in with ChatGPT untuk open source](https://developers.openai.com/siwc/token-sharing-open-source): aplikasi menyimpan berkas tokennya sendiri (bertentangan dengan K-4).

**Google Antigravity**
- [FAQ](https://antigravity.google/docs/faq): "Running the unmodified Antigravity harness through its supported interfaces is permitted", contoh "wrapping it with a third-party UI (for example, via Agent Client Protocol)"; "you may not use Antigravity entitlements or credentials (such as OAuth tokens) directly inside third-party software"; "Violations may result in suspension of your Antigravity access".
- [Terms](https://antigravity.google/terms): butir 6 melarang memakai kredensial Antigravity di perangkat lunak pihak ketiga. Halaman yang terambil tidak memuat tanggal berlaku.

## Pilihan arsitektur

Kerangka netral vendor: [arsitektur-mesin-agent.md](arsitektur-mesin-agent.md).

1. **Adapter sesi** (`cli_engine/` *baru*). Tiga transport: Agent SDK, `CodexClient`, ACP. Satu proses per percakapan aktif, berhenti setelah diam, dilanjutkan dengan resume. Lingkungan anak = `executor.minimal_env` tanpa kunci Works, tanpa `ANTHROPIC_API_KEY`, tanpa token tersimpan.
2. **Biner milik pemilik.** `cli_path` / `codex_bin` / `agy.exe` dari deteksi 31.3. Untuk Codex, path harus `codex.exe` asli, bukan shim npm **[UJI]**. Wheel SDK membawa biner sendiri (`claude_agent_sdk/_bundled` 314 MB, `codex_cli_bin` 549 MB di venv Windows) **[UJI]**; installer harus membuangnya.
3. **Penghentian keras.** Setiap proses CLI masuk Job Object (`process_manager`). Stop = `interrupt`, lalu tutup klien dan matikan job bila anak masih hidup. Wajib karena temuan Codex.
4. **Works MCP sesi.** Perluasan `mcp_serve.py`: HTTP di 127.0.0.1, token acak per proses, semua tool Works lewat jalur eksekusi yang sama dengan chat (`approval_policy`, mode kerja, `audit_log`, penyamaran, `untrusted`). Works memeriksa status server setelah start karena Claude tidak melempar error bila gagal **[UJI]**.
5. **Izin satu pintu.** Tiga callback di atas menuju satu kartu Works. Galat, waktu habis, metode tak dikenal = tolak, lalu hentikan proses. `acceptForSession` tidak dipakai. Manual → Claude `default`, Codex `untrusted` + `read-only`, ACP `default`; Plan → mode plan; Auto → `acceptEdits` / `accept-edits` / Codex `workspace-write`, tanpa bypass. Bawaan chat desktop adalah tanpa kartu ([Mode izin](#mode-izin-chat-cli)).
6. **Folder kerja (K-21).** Tanpa folder, CLI berjalan di folder kosong milik Works. Ganti folder = proses baru dengan resume.
7. **Mesin tidak boleh mengaku sukses.** Kuota habis `agy` dikenali dari teksnya dan diubah menjadi galat K9; `RateLimitEvent` Claude juga dipetakan.
8. **Pemilih model** dari daftar yang dilaporkan CLI, tidak di-hardcode.
9. **Otomasi dan kanal (K-23)** mati bawaan per jadwal dan per kanal, batas run harian, ikut henti darurat.

### Versi yang dipin

| Paket | Versi | Rilis | Lisensi |
|---|---|---|---|
| `claude-agent-sdk` | 0.2.190 | dipasang di 37.2 (pilihan pemilik 2026-12-23, menggantikan 0.2.202) | MIT (biner `_bundled` di wheel bukan bagian lisensi ini) |
| `openai-codex` | 0.179.0 (menarik `openai-codex-cli-bin==0.179.0`) | 2026-12-17 | Apache-2.0 |
| `agent-client-protocol` | 1.1.0 | 2026-11-26 | Apache-2.0 (berkas `LICENSE` di paket; metadata PyPI kosong) |

Spike di atas memakai 0.2.202; bagian yang relevan diulang pada 0.2.190 di 37.2 ([hasil](#uji-372-pada-02190)). 0.2.190 membawa `_bundled/claude.exe` 2.1.337 (363 MB); `apps/desktop/scripts/bundle-python.mjs` membuangnya, dan Works selalu memberi `cli_path` milik pemilik. Dependensinya (`anyio`, `jsonschema`, `mcp`, `sniffio`) sudah terkunci.

Cocok dengan `requirements.lock` sekarang: `mcp==2.3.0` (SDK meminta `<3,>=1.23`), `pydantic==2.13.5` (meminta `>=2.12`); `packaging>=26.2` baru **[UJI baca berkas]**, resolusi lock penuh belum dicoba. Rencana lama menyebut `openai-codex` 0.175.0; ganti ke 0.179.0.

**Versi minimum CLI** = versi yang diuji: Claude Code 2.1.355, Codex 0.179.0, `agy` 1.6.2. Versi lebih lama ditampilkan "Update required". Lisensi CLI: ketentuan penyedia masing-masing; Works tidak mendistribusikannya.

## Uji 37.2 pada 0.2.190

Dijalankan 2026-12-23 di laptop pemilik lewat `cli_engine/claude.py` dengan Claude Code 2.1.357. Semua **[UJI]** kecuali yang ditandai. Mesin belum didaftarkan di registry.

| Pokok | Hasil |
|---|---|
| Tool dan MCP | `init` nyata melaporkan `tools: []` dan `mcp_servers: []`; server dari `.mcp.json` proyek tidak ikut jalan (`strict_mcp_config`) |
| Login dan lingkungan | SDK menggabungkan `env` di atas `os.environ`. Nilai kosong untuk `ANTHROPIC_API_KEY` dianggap tidak diset (`apiKeySource: none`) dan login claude.ai tetap jalan. Rahasia palsu (`ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `WORKS_API_TOKEN`) tidak terlihat di env hook |
| Resume | `session_id` sama dan cache terbaca. Id palsu gagal di `connect` menjadi `session_not_found`, id tersimpan dibuang, tanpa panggilan model |
| Stop | Giliran berakhir `interrupted`; CLI dan proses anak dari hook mati (1,04 detik) sesudah perbaikan di bawah. `usage` giliran yang dihentikan dilaporkan CLI sebagai 0 |
| Pengaturan pemilik | `init` melaporkan 9 plugin, 73 skill, 25 agen. Hook SessionStart, UserPromptSubmit, Stop, dan SessionEnd jalan, termasuk hook folder proyek |
| `connect` | Baru selesai sesudah hook SessionStart selesai |

**Stop dan `pwsh` Microsoft Store.** Bila Git Bash tidak ketemu, CLI menjalankan hook lewat PowerShell. `pwsh` dari Microsoft Store tidak masuk Job Object, sehingga Stop menyisakan pohon hook. `SdkClient.disconnect` karena itu juga mematikan pohon proses (`taskkill /T`) bila giliran dihentikan atau belum selesai. `shortcut:` anak yang induk hook-nya sudah keluar tetap hidup di jalur itu.

**Hook yang gagal (`error 1`) bukan karena env Works.** Dibandingkan sekali, tanpa panggilan model, hanya hook SessionStart: dengan PATH sesi terminal 2 sukses dan 2 gagal, baik dengan maupun tanpa `env_overrides`; dengan PATH dari registry (tiruan backend desktop) 4 sukses di kedua varian. Penyebabnya urutan PATH: CLI tidak menemukan Git Bash lalu menjalankan hook bersintaks bash lewat PowerShell. Tidak ada perubahan kode.

**Belum ditangani:** PATH registry mesin ini tidak memuat `%USERPROFILE%\.local\bin`, tempat `claude.exe` pemilik. `_find_cli` hanya mencari di PATH (`shortcut:`), jadi backend desktop dengan PATH itu akan melaporkan `not_installed` **[DUGA]**. Selesaikan sebelum mesin didaftarkan.

## Butir 6 sampai 9: integrasi penuh (K-25)

Bagian ini **rancangan**, belum diuji kecuali disebut.

- **Skill:** tool `find_skill` / `use_skill` di Works MCP sesi (37.4b; nama rancangan awal `list_skills` / `load_skill`); blok aturan 37.4b memberi tahu CLI bahwa skill Works diambil lewat tool itu. Blok dikirim setiap sesi dimulai; Claude Code merekamnya pada permintaan pertama dan memakainya lagi saat resume, jadi Works tidak menyimpan catatan penerimaan per sesi (belum dibuktikan dengan CLI sungguhan). Nama tool Works diberi awalan server sehingga tidak bentrok. **Keadaan 37.3:** skill dan slash command CLI dimatikan (lihat "Cara menegakkan di 37.3").
- **MCP pihak ketiga dan plugin:** diproksi Works lewat `mcp_call` (KX-5), tidak pernah diteruskan langsung ke CLI, sehingga kredensial tidak sampai ke CLI. Server MCP milik CLI sendiri dimatikan bila bisa (`strict_mcp_config` di Claude **[UJI]**; `agy` memuat server miliknya sendiri, hindari nama yang sama).
- **Subagen:** delegasi ke profil Works lewat tool `delegate`. Subagen bawaan: Claude memberi `TaskStarted`/`TaskProgress`/`TaskNotification` dan izin per `agent_id`; Codex memberi `collabAgentToolCall` dan izin per `threadId`, keduanya **[UJI]**, jadi K-26 terpenuhi untuk keduanya. `agy` belum diuji: subagennya dianggap tidak tercakup sampai terbukti. Batas: `max_turns` (Claude); jumlah subagen dihitung Works dan giliran dihentikan bila lewat.
- **Worktree (K-27):** bandingkan `git worktree list` sebelum dan sesudah giliran; path di luar folder Access ditandai dan dilaporkan, tidak dihapus.
- **Memori:** ringkasan memori relevan di blok instruksi saat sesi dibuat (batas 8 KB), sisanya lewat tool `memory_search`. Tidak disuntik tiap giliran agar cache prompt tidak rusak.
- **Pemadatan:** dipegang CLI. Claude punya hook `PreCompact`; Works cukup menampilkan penanda. Codex dan `agy` belum diperiksa.
- **Lokasi transkrip:** di folder data masing-masing CLI (`~/.claude`, `~/.codex`, `~/.gemini/antigravity-cli`); Works menyimpan id sesi saja, transkrip Works sendiri di `works.db`.
- **Windows:** ketiganya diuji di Windows 11.

## Mode mesin dan serah-terima

Rancangan 23M-0. Mockup: tab **Engine modes** di [mockup-fase-22.html](mockup-fase-22.html).

**Peta mesin → id sesi.** Usulan tabel baru `conversation_engine_sessions`: `conversation_id`, `engine`, `session_id`, `work_folder`, `engine_version`, `last_message_id` (pesan terakhir yang sudah dilihat mesin), `created_at`, `last_used_at`; kunci `(conversation_id, engine)`; ikut terhapus bersama percakapan. Migrasi = keputusan 7.

**Pilihan mesin per percakapan (37.2, keputusan koordinator 2A, 2026-12-23).** Kolom `conversations.engine_id` dan `engine_model` (migrasi 0090). NULL berarti loop Works.

**Ukuran paket serah-terima (KM-3).** Maksimal 12.000 karakter: `running_summary` ≤ 3.000, 10 pesan terakhir ≤ 6.000, aktivitas (berkas diubah, perintah, galat terakhir) ≤ 1.500, folder, todo, goal, memori ≤ 1.500. Bagian yang berasal dari web, berkas luar, atau keluaran tool tetap ditandai `untrusted`. Paket bisa dibuka dari pembatas "Switched to … · context passed".

**Sesi kedaluwarsa** bila: resume gagal; CLI tidak lagi menemukan sesi; atau diam lebih dari 30 hari. Lalu sesi baru + paket penuh. Kembali ke sesi yang masih hidup: kirim hanya selisih sejak `last_message_id` dengan batas yang sama.

**Pembuat ringkasan:** model peran `light`. Bila gagal atau tidak ada, pakai N pesan terakhir saja dan tampilkan bahwa ringkasan tidak dibuat. Mode Ollama (Local): ringkasan hanya dibuat model lokal.

**Ganti mesin saat giliran berjalan:** ditolak. Pemilih nonaktif dengan keterangan "Wait for the reply to finish or stop it".

## Fitur Works yang tidak berlaku saat percakapan memakai CLI
Ditampilkan sekali di UI saat mesin CLI dipilih ("Some Works features are not used with Claude Code").

| Fitur | Perlakuan |
|---|---|
| Rute peran dan Auto | Tidak dipakai; model dipilih di pemilih |
| Penilai supervisor, quality gate | Tidak dipakai untuk jawaban CLI |
| Kompaksi Works | CLI memakai kompaksinya sendiri |
| Pergantian mesin | Boleh kapan saja di antara giliran (KM-2) |
| Answer length, Terse, Coding rules | Diteruskan lewat instruksi tambahan |
| Biaya USD, batas belanja | Ditagih ke paket langganan; Usage menampilkan jumlah giliran |
| Edit dan regenerate bercabang | `fork_session` / `thread/fork` / ACP `session/fork` |
| Incognito | Tidak tersedia: CLI selalu menulis transkripnya sendiri |
| Belajar memori latar | Tetap jalan dari transkrip Works, dengan gerbang asal 22.1-a |

## Risiko keamanan

| Risiko | Bukti | Penanganan |
|---|---|---|
| Penangan izin bawaan Codex menerima semuanya | UJI | Handler wajib; test negatif; dilarang memakai `Codex`/`AsyncCodex` publik |
| Claude menjalankan perintah baca tanpa kartu, termasuk membaca berkas rahasia | UJI (echo); baca berkas DUGA | Keputusan 2 |
| `agy` menulis tanpa izin di folder tepercaya pemilik | UJI | Keputusan 3 |
| Hook, plugin, skill, dan aturan global pemilik ikut masuk sesi CLI | UJI | Keputusan 4. Sejak 37.3 skill dan slash command dimatikan; hook pengguna tetap ikut |
| Hook folder proyek menjalankan perintah tanpa kartu saat sesi dimulai, juga di proyek dari orang lain | UJI (hook jalan) | Percaya per folder (keputusan 16): tidak dimuat sampai dipercaya; di folder terpercaya tetap jalan tanpa kartu. Giliran dari orang lain tidak memulai CLI |
| Perintah anak hidup terus setelah Stop (Codex) | UJI | Job Object + tutup klien |
| Handler error meninggalkan app-server menggantung | UJI | Waktu habis lalu matikan proses |
| Kuota habis tampak seperti jawaban sukses (`agy`) | UJI | Deteksi teks, galat K9; rapuh bila teks berubah |
| Tool tulis Works dipicu CLI dari isi web (K-20) | DUGA | Kartu izin dan `untrusted` |
| CLI menjalankan shell tanpa sandbox di folder kerja | UJI (Claude, Codex `workspace-write`) | Kartu izin; sama dengan `coding_agent` |
| Mode tanpa kartu: CLI menulis dan menjalankan perintah tanpa persetujuan, termasuk karena instruksi dari isi web | DIPILIH pemilik (keputusan 11) | Batas non-kartu sejauh bisa ([Mode izin](#mode-izin-chat-cli)); Manual per chat |
| K-23 jauh dari pemakaian individual biasa; akun bisa dibatasi | KUTIP | Mati bawaan, batas harian |
| Format protokol berubah antar versi | DUGA | Versi minimum + test kontrak |

Efek samping spike di mesin pemilik: transkrip sesi uji di folder data ketiga CLI. Sisa `~/.gemini/antigravity-cli/mcp/works_spike/` sudah dihapus atas izin pemilik; folder kerja sementara `D:\works-spike-tmp` juga sudah dihapus.

## Studi perilaku Orca

Diminta pemilik ("Tiru perilaku Orca"; "pelajari perilaku dan kode Orca"). Sumber: `stablyai/orca` commit `89eeb2ef8f542d3bdc1219fc737ceb898e4d9c7a` (2026-12-22, versi 1.4.214), MIT "Copyright (c) 2026 Lovecast Inc.", clone dangkal di luar repo. Path relatif `src/`. **[KODE]** dibaca di kode Orca, **tidak dijalankan**; **[UJI]** dan **[DUGA]** seperti di atas. Tidak ada butir Orca yang diuji. Perilaku Orca **bukan** bukti bahwa penyedia mengizinkannya.

### 1. Masuk akun **[KODE]**

| | Claude Code | Codex | Antigravity |
|---|---|---|---|
| Yang dijalankan | Biner `claude` pengguna lewat Agent SDK (`main/claude/claude-stream-json-connection.ts:39,123`) | `codex app-server` milik pengguna (`main/codex/structured/launch/codex-structured-launch-resolution.ts:292`) | `agy` / `agy acp` milik pengguna |
| Login bawaan | "System default" = login CLI yang ada | `CODEX_HOME` sistem (`~/.codex`), baris 194 | Login Google milik `agy` |
| Cara masuk | `claude auth login --claudeai` | RPC `account/login/start` `type: chatgpt` (`main/codex-accounts/login/codex-copy-login.ts:56`) | `agy login --no-browser` atau `agy acp --login`; Orca menampilkan tautan dan menerima kode (`main/antigravity/antigravity-chat-sign-in.ts:1-4`) |
| Metode lain | Kunci API / gateway dari lingkungan pengguna | Kunci API dari lingkungan (`codex-account-identity.ts`, komentar `ENOENT`) | Kunci API Gemini yang ditempel, **disimpan Orca** tersegel keyring OS (`antigravity-chat-api-key-store.ts:1`); Vertex/ADC |
| Deteksi status | **Membaca berkas kredensial** (`main/claude-accounts/selection/claude-system-default-sign-in.ts` ~100–215) | **Membaca `auth.json`** (`codex-account-identity.ts:67,112`); juga RPC `account/read` | Memeriksa keberadaan login di keyring/berkas tanpa membuka kunci (`agy-credential-presence.ts`) |
| Belum masuk | Giliran gagal; hanya 401 penyedia resmi atau "not logged in" lokal yang menjadi ajakan masuk (`claude/structured/journal/claude-auth-error-classification.ts:123-160`) | Tidak ada `auth.json` dianggap bisa jadi kunci API, bukan "belum masuk" | Metode masuk dipilih di UI (`detectAntigravityChatAuth`) |
| Banyak akun | Akun kelola = `CLAUDE_CONFIG_DIR` per akun; ganti otomatis saat kuota (`main/providers/accounts/automatic-account-switch.ts`) | Akun kelola = `CODEX_HOME` per akun | Akun tersimpan Orca, hanya untuk login Google |

- Lingkungan anak Claude: hanya `CLAUDE_CODE_OAUTH_TOKEN` warisan yang dibuang (`main/claude-accounts/runtime-auth/environment.ts:92-105`).
- Orca memakai token OAuth pengguna untuk menanyakan kuota ke `api.anthropic.com/api/oauth/usage` (`main/rate-limits/providers/claude/claude-oauth-usage-request.ts:25,92`). Baca kredensial, endpoint kuota, dan multi-akun **tidak ditiru**: bentrok dengan K-4 dan larangan "collect, store, or intermediate".

### 2. Cara menjalankan **[KODE]**

Orca punya dua permukaan terpisah:
- **Terminal:** CLI dijalankan sebagai TUI di PTY. Izin, hook, dan folder tepercaya milik CLI sendiri yang berlaku; argumen izin ditambahkan ke perintah (`shared/agent-launch/permissions/tui-agent-permissions.ts`).
- **Chat terstruktur:** Claude lewat Agent SDK (stream-json), Codex lewat `app-server` (JSON-RPC), Antigravity lewat `agy acp` (`main/antigravity/antigravity-acp-launch-spec.ts:115-119`). Kartu izin, aliran event, dan jurnal dipegang Orca.

Rancangan Works sama dengan permukaan chat terstruktur. Permukaan terminal tidak diusulkan.

### 3. Izin **[KODE]**

**Bawaan Orca adalah lewati izin**, di terminal (`agentPermissionDefault: 'full-access'`, `shared/settings/default-global-settings.ts:261`) dan di chat (`shared/settings/default-native-chat-settings.ts:23`). Argumen izin yang diketik pengguna menang atas pengaturan; tanpa keduanya cadangannya `ask` (`shared/agent-launch/permissions/agent-chat-permission-mode.ts` ~60–83).

| | Claude Code | Codex | Antigravity |
|---|---|---|---|
| Lewati izin | `--dangerously-skip-permissions` (`claude-structured-permission-options.ts:24-34`) | `approvalPolicy never` + `danger-full-access` | `agy acp --dangerously-skip-permissions`; sisa permintaan dijawab `allow_once` oleh Orca (`acp-structured-permission-handler.ts` ~44) |
| Mode lain | `ask`=`default`, `accept-edits`=`acceptEdits`, `auto`=`auto` (baris 12–21) | ask `on-request`/`read-only`; auto `on-request`/`workspace-write` (`codex-permission-policy.ts`) | `--mode auto` atau mode sesi ACP |
| Penangan | `canUseTool` selalu dipasang (`claude-structured-inbound-control.ts`) | `onServerRequest` selalu dipasang | `session/request_permission` |
| Penangan full access | Langsung `allow`, kecuali `AskUserQuestion` dan `ExitPlanMode` | Tidak diminta | `allow_once` otomatis |
| Hanya-baca (worker latar) | Menolak | `decline` untuk perintah, berkas, elicitation (`codex-structured-read-only.ts:117-140`) | Belum dibaca rinci |
| Galat / bentuk tak dikenal | Permintaan cacat ditolak; pembatalan dari penyedia tidak dibalas | Metode tak dikenal dibalas galat; `item/permissions/requestApproval` memberi izin kosong; approval lama dijawab `abort` (`codex-server-request-disposition.ts`) | Sesi belum siap = `cancelled` |

- **Perintah baca Claude:** tidak ditemukan hook `PreToolUse` di jalur terstruktur, jadi perintah baca yang diizinkan otomatis oleh CLI tetap tanpa kartu **[DUGA]**.
- **Penangan hilang:** tidak relevan di Orca karena selalu dipasang; kegagalan SDK Codex yang menerima semuanya tidak berlaku karena Orca menulis klien JSON-RPC sendiri, bukan memakai `openai-codex`.
- **Folder tepercaya:** bawaan `agentWorkspaceTrustEnabled: true` (`default-global-settings.ts:265`). Orca **menambahkan folder kerja** ke daftar tepercaya CLI sebelum menjalankannya: `trustedWorkspaces` di `~/.gemini/antigravity-cli/settings.json` (`main/agent-launch/trust/agent-trust-presets.ts:107-137`), `hasTrustDialogAccepted` untuk Claude, `trust_level` untuk Codex. Untuk `agy`, Orca memilih kebalikan dari rekomendasi lama Works (keputusan 3). Ini **lebih longgar** dan menulis konfigurasi global.

### 4. Hook, plugin, dan aturan global pengguna **[KODE]**

Orca **tidak mengisolasi**; konfigurasi pengguna ikut berlaku.

| | Claude Code | Codex | Antigravity |
|---|---|---|---|
| Konfigurasi pengguna | `settingSources` `user`, `project`, `local` (`claude/structured/launch/claude-discovery-options.ts:6`): hook, plugin, skill, `CLAUDE.md` ikut; Orca menambah plugin "visuals" miliknya | `CODEX_HOME` pengguna | Home `agy` pengguna; akun kunci API memakai home milik Orca (`antigravity-agy-orca-home.ts`, isinya belum dibaca) |
| Hook milik Orca | Ditulis ke `settings.json` (`main/claude/hooks/hook-settings.ts`) | Ditulis ke `hooks.json`; sesi terstruktur mematikan hook Orca saja (`codex-structured-orca-hooks-off.ts:17`) | Ditulis ke `~/.gemini/config/hooks.json` (`main/antigravity/hook-command.ts:11`) |

Hook status aktif bawaan (`agentStatusHooksEnabled: true`, `default-global-settings.ts:263`). Kapan persisnya tiap berkas ditulis belum dibaca. Works **tidak** menulis hook atau daftar tepercaya ke konfigurasi global CLI (aturan Works).

### 5. Lanjut, batal, ganti mesin, kuota, pembersihan **[KODE]**

| | Claude Code | Codex | Antigravity |
|---|---|---|---|
| Lanjut | `resume`; cabang `forkSession` + `resumeSessionAt` (`claude-structured-launch-resolution.ts:290,324`) | `thread/resume` (`codex-structured-thread-open.ts:149`) | Sesi ACP dibuka ulang (`acp/session/start/acp-session-reopen-failure.ts`); rinci belum dibaca |
| Batal | `interrupt()` SDK, proses tetap hidup (`claude-structured-control-actions.ts:34-43`) | `turn/interrupt`, termasuk giliran anak (`codex-child-work-evidence.ts:296`) | Belum dibaca |
| Pembersihan | `taskkill /T /F` dengan bukti keluar bertingkat (`claude-agent-sdk-exit-proof.ts:53-74`) | `taskkill` pohon proses (`codex-app-server-process-tree-kill.ts:30-62`) | Belum dibaca |

- **Ganti mesin di tengah chat:** diizinkan (`agent-session-provider-switch-release.ts`, `PROVIDER_SWITCH_RELEASED = true`). Giliran pertama mesin baru diberi kutipan percakapan sebelumnya (`structured-agent-session-provider-handoff.ts:255`), anggaran `MAX_CONTEXT_CHARS = 36_000` karakter, pesan dan tool dipotong per 8.000 (`agent-session-handoff-context.ts:17-21`). Mode izin dibawa bila didukung mesin tujuan (`resolveCompatiblePermissionMode`).
- **Kuota `agy`:** dikenali dari teks: potongan ≤ 2.048 karakter yang diawali `⚠` dan kalimat kuota milik `agy` menjadi batas pemakaian dengan waktu reset, bukan jawaban (`main/acp/acp-dialects/antigravity-quota-notice.ts`, `antigravity-quota-words.ts`). Sama dengan rancangan butir 7 Works, dan lebih ketat daripada sekadar mencari kata "quota".
- **Kuota dengan banyak akun:** Orca bisa ganti akun otomatis. Tidak ditiru.
- Pembersihan saat aplikasi ditutup dan penghentian sesi diam belum dibaca.

### 6. Jadwal, kanal, dan worker latar **[KODE]**

- **Automations** (jadwal dan webhook) menjalankan CLI sebagai sesi chat terstruktur atau sebagai terminal (`automations/launch/automation-agent-run-result.ts:31`), dengan login pengguna yang sama. Tidak ada jalur kunci API khusus otomasi yang terlihat. Tidak ditemukan penurunan izin khusus otomasi, jadi tampaknya ikut bawaan chat (lewati izin) **[DUGA]**.
- **Bot** (termasuk pemicu dari orang lain): run "look-around" hanya boleh membaca lewat daftar izin, run "reply-only" tanpa tool sama sekali; ditegakkan Orca di tempat tool dipanggil (`bots/bot-look-around-policy.ts:1-40`).
- **Worker orkestrasi:** mewarisi izin chat koordinator bila mesinnya berbeda dan pengguna tidak mengetik izin sendiri; selain itu seperti chat baru (`orchestration/worker/start/worker-chat-permission.ts`).
- Batas run harian dan henti darurat: belum dibaca. Rancangan Works (keputusan 6) tidak berubah.

### 7. Pemilih mesin dan model **[KODE]**

- Satu popup berpencarian: daftar agent, lalu per agent daftar model, kolom effort, pilihan izin, dan "Open in" Chat atau Terminal; model lama terlipat ("Legacy"); agent yang belum terpasang mendapat tawaran "Install" (`renderer/src/components/agent/AgentLaunchPicker*.tsx`, `AgentLaunchSetupPanel.tsx`, `AgentLaunchOpenIn.tsx`; data `shared/agent-launch/picker/`).
- Pola ini tidak mengubah mockup Engine modes: Works sudah punya status per baris dan pemilih model, tanpa permukaan Terminal. Mockup tidak diubah.

### Beda terhadap audit 2026-12-09

Audit membaca Orca `d2a80c2`. Masih sama: dua permukaan terpisah, Agent SDK / app-server / ACP, `--dangerously-skip-permissions` pada full access `agy`, versi minimum `agy` 1.5.5. **Tidak dicatat audit** (belum tentu baru): bawaan lewati izin, pra-tandai folder tepercaya, ganti mesin di tengah chat, mode `accept-edits`/`auto`.

## Perbandingan per keputusan

| # | Perilaku Orca **[KODE]** | Rekomendasi lama | Rekomendasi baru | Alasan |
|---|---|---|---|---|
| 1 | Agent SDK + `claude` pengguna + login yang ada; tombol masuk; membaca kredensial; multi-akun | Agent SDK, login sendiri, pribadi | **Seperti Orca** tanpa baca kredensial, kuota, multi-akun (rancangan di bawah) | Permintaan pemilik; bagian yang dibuang melanggar K-4 |
| 2 | Bawaan lewati izin; mode `ask` mengikuti bawaan CLI | `PreToolUse` | **Tetap**; "seperti Orca" jadi pilihan pemilik | Orca lebih longgar |
| 3 | Menambahkan folder kerja ke daftar tepercaya CLI | Tolak sesi di folder tepercaya | **Tetap**; pilihan pemilik | Orca lebih longgar dan menulis konfigurasi global |
| 4 | Konfigurasi pengguna ikut; Orca juga menulis hook sendiri | Terima dan tampilkan | **Tetap**; Works tidak menulis hook | Sama untuk konfigurasi pengguna |
| 5 | Login `~/.codex` yang ada; `account/login/start` bila perlu | Login ChatGPT yang ada | **Tetap**; metode tak dikenal dibalas galat | Sama |
| 6 | Otomasi memakai login langganan; run bot hanya-baca atau tanpa tool | Mati bawaan | **Tetap**; tambah: run yang dipicu orang lain hanya-baca | Pola hanya-baca Orca lebih ketat |
| 7 | Sesi dan jurnal di SQLite sendiri (skema tidak dipelajari) | Tabel `conversation_engine_sessions` | **Tetap** | Tidak ada alasan berubah |
| 8 | Tidak ditemukan padanannya | Kunci API untuk penilai | **Tetap** | — |
| 9 | SDK TypeScript sendiri; `agy` minimum 1.5.5 | Versi yang diuji | **Tetap** | Works tidak menguji 1.5.5 |
| 10 | Popup berpencarian, effort, izin, Chat/Terminal | Satu kolom | **Tetap** | Terminal tidak diusulkan |

Serah-terima: Orca memberi 36.000 karakter; Works tetap 12.000 (KM-3, sudah diputuskan).

## Rancangan keputusan 1: masuk Claude seperti Orca

1. `claude-agent-sdk` dengan `cli_path` = `claude.exe` milik pemilik; `canUseTool` selalu dipasang.
2. Login = login CLI yang ada ("System default"). Works tidak mengatur `CLAUDE_CONFIG_DIR`, tidak membaca berkas kredensial, tidak menyimpan token. `CLAUDE_CODE_OAUTH_TOKEN` dan `ANTHROPIC_API_KEY` warisan dibuang (Orca hanya membuang yang pertama).
3. `setting_sources` = `user`, `project`, `local`.
4. Belum masuk: hanya teks "Run `claude auth login` in a terminal". **Tanpa tombol Sign in**; Works tidak menjalankan perintah masuk.
5. Status masuk: perintah `claude auth status`, bukan berkas kredensial **[DUGA, uji di 37.2]**. Ajakan masuk hanya untuk galat autentikasi pihak pertama.
6. Tanpa endpoint kuota dan tanpa multi-akun.

**Diganti 2026-12-24 (MA-1 sampai MA-3, [rencana-multi-akun-kuota.md](rencana-multi-akun-kuota.md)):** butir 2, 4, dan 6 untuk akun tambahan. Tiap akun Claude Code dan Codex memakai folder konfigurasi sendiri, masuk akun dijalankan CLI resmi di tab terminal Works, dan kuota dibaca dari laporan CLI. Yang tetap untuk Claude Code dan Codex: Works tidak membaca atau menyimpan token, dan tidak memanggil endpoint kuota dengan token. Rincian teknis menunggu spike 37.9b. **Antigravity (MA-4):** pemilik menyetujui banyak akun dengan salinan login terenkripsi, pengecualian K-4 khusus `agy`.

**Risiko terhadap aturan Anthropic:** pemakaian Agent SDK dengan langganan tetap "tidak jelas"; hanya untuk pemakaian pribadi. Tanpa tombol, Works tidak menawarkan login claude.ai. Perilaku Orca bukan bukti izin Anthropic.

## Kode Orca yang layak disalin

Lisensi MIT, "Copyright (c) 2026 Lovecast Inc."; bila disalin, sertakan pemberitahuan itu. Sudah diport: klasifikasi galat autentikasi (37.2, `cli_engine/claude.py`, lihat [PROVENANCE](../PROVENANCE.md)); sisanya belum.

| Berkas (`src/`) | Guna | Fase |
|---|---|---|
| `shared/agent-accounts/antigravity/antigravity-quota-words.ts`, `main/acp/acp-dialects/antigravity-quota-notice.ts` | Pola teks kuota `agy` (port ke Python) | Adapter ACP |
| `main/codex/structured/prompts/codex-server-request-disposition.ts` | Balasan aman tiap permintaan app-server | 37.6 |
| `main/claude/structured/journal/claude-auth-error-classification.ts` | Membedakan "belum masuk" dari galat penyedia | 37.2 |
| `shared/native-chat/transcript/agent-session-handoff-context.ts` | Anggaran dan pemotongan paket serah-terima | 37 serah-terima |

## Keputusan pemilik (2026-12-22)

| # | Pokok | Diputuskan |
|---|---|---|
| 1 | Masuk Claude | [Seperti Orca](#rancangan-keputusan-1-masuk-claude-seperti-orca), hanya petunjuk teks, tanpa tombol Sign in; pemakaian pribadi |
| 2 | Perintah baca Claude | `PreToolUse`: semua perintah shell dan baca berkas di luar folder kerja lewat aturan Works. Hook belum diuji; bila tidak bisa, kembali bertanya. Berlaku di Manual, Plan, dan Auto |
| 3 | Folder tepercaya `agy` | Sesi ditolak bila folder kerja di bawah folder tepercaya, dengan cara mencabutnya; Works tidak mengubah setelan. Berlaku di Manual, Plan, dan Auto |
| 4 | Konfigurasi global pemilik | Diterima; UI menampilkan "Your CLI settings also apply" |
| 5 | Login Codex | Login ChatGPT yang sudah ada |
| 6 | Jadwal dan kanal (K-23) | Mati bawaan; yang dipicu orang lain hanya bisa membaca |
| 7 | Tabel sesi mesin | Migrasi `conversation_engine_sessions` disetujui |
| 8 | Penilai supervisor | Kunci API; token langganan dihapus dari Works di 37.9 |
| 9 | Versi | Dipin sesuai [tabel versi](#versi-yang-dipin); `claude-agent-sdk` dipasang di 37.2 setelah berumur beberapa hari |
| 10 | Tampilan mockup | Pemilih satu kolom, status per baris, "More agents" terlipat, pembatas satu baris |
| 11 | Mode izin bawaan chat CLI | **Seperti Orca: tanpa kartu izin.** Dipilih setelah risikonya dijelaskan |
| 12 | Full access di chat CLI | Larangan di baris 37.11c dicabut; pilihannya ditampilkan di Settings > Agents |
| 13 | Tool Works dan subagen saat chat CLI tanpa kartu | **Tetap memakai kartu izin** sampai Fase 31d selesai. **Keadaan 37.3:** 31d sudah merge, tetapi kartu dipertahankan. Di Full access, tool Works, MCP lain, subagen, dan alat tak dikenal (`tool_gate`) tetap berkartu. Melepasnya perlu keputusan baru |
| 14 | Pekerjaan CLI yang dipicu orang lain lewat kanal | Selalu hanya bisa membaca, juga bila Full access dinyalakan |
| 15 | Cakupan keputusan 2 dan 3 | Berlaku di Manual, Plan, dan Auto, bukan hanya Manual |
| 16 | Pengaturan dan hook folder proyek (diputuskan 2026-12-23, diganti 2026-12-24) | Keputusan awal: ikut jalan tanpa bertanya, seperti Claude Code dan Orca. **Yang berlaku sekarang (keputusan pemilik dan koordinator 2026-12-24, sudah jadi kode):** ditanya sekali per folder. Temuan = settings proyek yang bisa menjalankan sesuatu, **atau keberadaan berkas petunjuk** (`CLAUDE.md`, `AGENTS.md`, rules) di folder kerja atau induknya; yang tepat di folder profil pengguna atau di atasnya milik pemilik dan tidak dihitung. Folder bertemuan yang belum dipercaya: tool bawaan mati, `setting_sources` hanya `user`, dan `CLAUDE_CODE_DISABLE_CLAUDE_MDS=1`, jadi hook, petunjuk, skill, dan permissions proyek tidak dimuat. Works menampilkan daftar hook, daftar berkas petunjuk, dan isi settings; pemilik memilih percaya, dan bertanya lagi hanya bila isi settings berubah. Folder tanpa temuan, atau dipercaya dengan sidik yang sama, memuat `user`, `project`, `local` **tanpa pemeriksaan isi**. Risiko yang diterima pemilik: petunjuk di folder tepercaya bisa memuat `.env` tanpa kartu, dan isi petunjuk yang berubah tidak ditanya lagi. Temuan yang muncul di tengah sesi menghentikan giliran. Giliran yang dipicu orang lain tetap ditolak sebelum proses CLI dimulai |
| 17 | Dialog "Trust this folder?" (diputuskan 2026-12-24) | Disetujui seperti mockup; sudah dibuat di aplikasi desktop. Hanya pemilik di aplikasi desktop yang menjawab |
| 18 | `PowerShell` pada mesin CLI (diputuskan 2026-12-24) | Sama dengan `Bash`: alat lokal (`permissions.LOCAL_TOOLS`), bukan isi luar. Blocklist, aturan tolak, folder kerja, dan aturan berkas rahasia berlaku sama. Sintaks yang tidak dipahami pengurai perintah (variabel, blok skrip, subekspresi, array, shell lain, dan sejenisnya) = kartu di Manual dan Auto, ditolak di Full access |
| 19 | Perintah shell yang menyebut berkas rahasia (diputuskan 2026-12-24) | Sama dengan tool berkas: selalu kartu sekali jalan, ditolak di Full access. Pencocokan teks, jadi variabel, wildcard, dan skrip bisa melewatinya |

## Mode izin chat CLI

Tafsir keputusan 11 bersama keputusan 2, 3, 6, dan 12–15.

**Keadaan 37.3:** bawaan tanpa kartu **belum dibangun**. Chat CLI memakai mode kerja percakapan yang sama dengan loop Works (`chat_pipeline/engine_turn.py`); tanpa kartu hanya bila pemilik memilih Full access.

- **Tanpa kartu adalah nilai bawaan, bukan satu-satunya mode.** Pemilik bisa memilih Manual per chat. Di Manual, Plan, dan Auto, keputusan 2 (`PreToolUse`) dan 3 (tolak folder tepercaya `agy`) berlaku penuh.
- **Tool Works dan subagen tetap memakai kartu** di mode tanpa kartu sampai Fase 31d selesai (keputusan 13).
- **Di mode tanpa kartu**, batas Works yang bukan kartu tetap berlaku sejauh CLI memungkinkan, sama dengan rancangan 31d: folder kerja, berkas terproteksi, rahasia tidak dikirim ke model, `audit_log`, Hard Stop. Keputusan 2 dan 3 tidak memunculkan kartu atau menolak sesi di mode ini.
- **Mode aktif selalu terlihat** di UI chat (chip mode di composer).
- **Works tidak menulis konfigurasi global CLI**, termasuk daftar folder tepercaya. Di sini Works berbeda dari Orca.
- **Bawaan tanpa kartu hanya untuk chat yang dimulai pemilik di desktop.** Jadwal dan kanal tetap mati bawaan; pekerjaan yang dipicu orang lain hanya bisa membaca (keputusan 6), juga bila Full access dinyalakan (keputusan 14). Di kerangka ini `SessionSpec.read_only`. `coding_agent` tidak ikut.
- **Bot tunduk pada `bot_policy`.** Bot atau Team dengan mode Manual, Plan, atau Auto tidak naik menjadi tanpa kartu karena memakai mesin CLI.

### Cara menegakkan di 37.3

Tanpa kartu tidak berarti flag lewati izin. **Yang dibangun untuk Claude:** hook `PreToolUse` menilai setiap panggilan alat dengan gate yang sama dengan tool Works dan menunggu kartu di sana; `can_use_tool` hanya mengulang vonisnya (`cli_engine/claude.py`, `cli_engine/permissions.py`). Di Full access Works menjawab izinkan sendiri sesudah larangan diperiksa. Flag lewati izin tidak dipakai, karena dengan flag itu Works tidak bisa memeriksa apa pun sebelum tool jalan. Codex (`*/requestApproval`) dan ACP (`session/request_permission`) belum punya adapter.

Hal yang jalan tanpa lewat `PreToolUse` dimatikan, termasuk milik pemilik: command dan skill (`disable-slash-commands`), lampiran `@berkas`, dan tugas latar. Berkas petunjuk di folder kerja atau induknya memicu pertanyaan percaya (keputusan 16). Rincian: security-model.md bagian 21.

Tabel di bawah adalah perkiraan dari spike 2026-12-22, sebelum ada kode; untuk Claude yang berlaku adalah paragraf di atas dan security-model.md bagian 21. Penanda: **diuji** = dijalankan di spike · **dibaca** = dari kode Orca, tidak dijalankan · **diduga** = belum diuji. Yang diuji adalah perilaku CLI, bukan penegakan Works.

| Batas | Claude Code | Codex | Antigravity |
|---|---|---|---|
| Folder kerja | Jalur tool berkas bisa diperiksa di penangan (diduga). Shell **tidak bisa** dikurung (diduga) | Sandbox `workspace-write` + tolak eskalasi ke luar folder (diduga, sandbox Windows belum diuji) | Tulis di luar workspace gagal (diuji, di mode dengan kartu; tanpa kartu diduga). Shell tidak bisa dikurung (diduga) |
| Berkas terproteksi | Tool berkas bisa ditolak (diduga). Perintah baca yang diizinkan otomatis tidak sampai ke penangan (diuji: `echo`); butuh `PreToolUse` (diduga). Lewat shell tidak andal (diduga) | Perubahan berkas bisa ditolak (diduga). Perintah hanya bisa dicocokkan dari teksnya, tidak andal (diduga) | Yang meminta izin bisa ditolak (diduga). Tulis di folder tepercaya **tidak meminta izin, jadi tidak bisa ditegakkan** (diuji) |
| Rahasia tidak dikirim ke model | Kunci Works tidak masuk lingkungan anak, keluaran tool Works disamarkan (diduga). Berkas yang dibaca CLI sendiri **tidak bisa** disamarkan (diduga) | Sama | Sama |
| `audit_log` | Tool Works: tercatat di jalur eksekusi Works (diduga). Tool bawaan: dicatat dari aliran event (event diuji, pencatatan diduga) | Sama; dari `item/started` dan `item/completed` (event diuji) | Sama; dari `tool_call` (diuji). Apakah semua tulis tanpa izin muncul sebagai event: diduga |
| Hard Stop | `interrupt()` mematikan pohon proses (diuji) | `turn_interrupt` menyisakan anak hidup; `close()` mematikan (diuji); Job Object (diduga) | `cancel` belum diuji; anak MCP sempat tertinggal (diuji); Job Object (diduga) |

Flag lewati izin di Orca (dibaca): `--dangerously-skip-permissions`, `approvalPolicy never` + `danger-full-access`, dan `agy acp --dangerously-skip-permissions`.

### Hubungan dengan Fase 31d

"Tanpa kartu" di sini sama dengan mode **Full access** 31d (disetujui 2026-12-15, sudah merge). Di 31d pemilik menyalakannya sendiri. Rancangan menjadikannya bawaan di chat CLI desktop; bagian bawaan itu belum dibangun (lihat di atas). 37.3 dibangun di atas `full_access` di `work_mode` dan batas non-kartu `approval_policy` dari 31d.1.

## Status butir baris 37.0

| Butir | Status | Bukti |
|---|---|---|
| Spike `claude-agent-sdk` (`can_use_tool`, MCP, resume) | Terjawab | Tabel spike |
| Spike Codex, `approval_handler` gagal-tertutup, `codex_bin` pemilik | Terjawab | Tabel spike |
| Spike `agy acp` | Sebagian | Penangan error, cancel, isi resume belum (kuota) |
| Versi `openai-codex`, `agent-client-protocol`, SDK, lisensi | Terjawab | Tabel versi |
| Versi minimum ketiga CLI | Terjawab (= versi diuji) | Tabel versi |
| Kebijakan Anthropic, OpenAI, Google | Dikutip; Anthropic tidak jelas | Akun dan kebijakan |
| `agy`: mode terprogram, MCP luar, izin, resume | Terjawab kecuali isi resume | Tabel spike |
| `agy`: pemadatan konteks | **Belum** | Tidak diperiksa |
| `agy`: daftar model dan effort | Terjawab | `model` + `thought_level` |
| `agy`: Windows, lokasi data | Terjawab | Diuji di Windows |
| `agy`: lisensi | Terjawab sebatas Terms | Akun dan kebijakan |
| Belum terverifikasi 1: resume lintas folder | Terjawab (Claude, Codex); `agy` sebagian | UJI |
| 2: nama approval Codex | Terjawab | UJI |
| 3: izin mencakup semua tool Claude | Terjawab: **tidak** (perintah baca) | UJI |
| 4: masuk penilai tanpa token tersimpan | Belum ada cara; keputusan 8 | Baca `supervisor/judge_runner.py` |
| 5: instruksi tambahan Codex | Terjawab | `developerInstructions`, UJI |
| 6 sampai 9: skill, MCP pihak ketiga, subagen, memori | Rancangan; subagen diuji (Claude, Codex) | Butir 6 sampai 9 |
| 10: kontrak `AgentEngine` cukup untuk ACP | Terjawab untuk giliran, aliran, izin, resume | UJI `agy`; DUGA untuk agent lain |
| 11: resume setelah ganti mesin | **Belum** diuji ujung ke ujung | Uji di 40.5 |
| Mockup dan rancangan 23M-0 | Disetujui 2026-12-22 | Mockup dan bagian serah-terima |
