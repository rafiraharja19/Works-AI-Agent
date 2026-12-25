# 37.4: tool Works untuk mesin CLI lewat MCP sesi 🔒

Branch `fase-37-4-mcp-sesi` (dari `origin/main`, sesudah #1153). Mesin CLI tetap mati dan tidak didaftarkan.

## Status (serah terima sesi 1b, 2026-12-25)

**Kartu wajib dan langkah 5 selesai dan di-push. Belum ada PR atau CI.** Worker 1b berhenti sesudah 2 kali compact; sisanya (tahap 3 sampai 5) untuk sesi baru.

| Tahap 1b | Commit |
|---|---|
| 1. "Kartu wajib (pilihan A)": `tools_local.requiring_card`, `test_full_access.MandatoryCardTests` | `f0405a7a8` |
| 2. Langkah 5: kartu MCP, `test_cli_works_mcp.CardTests` dan `ChannelCardTests` | `f311336a4` |

Tes lokal (mesin tiruan, tanpa panggilan model):

- Tahap 1: `test_full_access test_approval_policy test_auto_mode test_secret_file_card` OK (1 dilewati); `test_cli_permissions test_cli_cards` 86 OK; `test_permissions_21_6_1 test_permissions_executor test_work_folder_permissions_3_2 test_tool_hooks test_drawing_diagram_hook test_webhooks` 150 tes, hanya `test_stop_kills_ping_t` gagal di batch dan lolos saat diulang sendiri.
- Tahap 2: `test_cli_works_mcp test_cli_cards test_cli_channel_cards test_cli_permissions test_cli_engine test_full_access test_docs_sync test_route_inventory test_repo_hygiene`: 265 tes, 1 gagal (premis tes salah: isi pendek `write_file` tampil utuh di kartu, juga saat menimpa). Sesudah tes diperbaiki, hanya `test_cli_works_mcp` yang diulang: 33 OK.
- Suite penuh dan `claude` nyata tidak dijalankan.

### Sisa (tahap 3 sampai 5)

3. `cli_engine/permissions.py`: izinkan `mcp__works__*` tanpa kartu kedua. Saat ini CLI masih menampilkan kartu `tool_gate` miliknya, jadi tool tulis berkartu dua kali. `note()` menandai taint `cli_tool:{name}` untuk nama di luar `LOCAL_TOOLS`; kecualikan tool Works. **Buktikan dengan tes** nama itu tidak bisa dipalsukan server MCP lain (`claude.build_options`: `strict_mcp_config` True dan satu-satunya server `works`); pertimbangkan cocok persis `mcp__works__<SELECTABLE>` dan hanya bila server MCP terpasang.
4. `docs/security-model.md` (§21, §25), `rencana-works-mcp-agen-eksternal.md`, status ini. Wajib dicatat: Bash di dalam CLI mewarisi `WORKS_MCP_TOKEN`, jadi bisa memanggil listener tanpa lewat `PreToolUse`; kartu wajib di sisi server yang menutupnya.
5. Baca seluruh `git diff origin/main...HEAD` sebagai peninjau keamanan, tutup celah dengan tes, merge `origin/main`, buka PR 🔒, kawal `ci-ok`. **Jangan merge.**

### Catatan perilaku tahap 2

- `memory_save` berkartu lewat tingkat `tool_gate`: dari Telegram ditolak tanpa `WORKS_TELEGRAM_EXEC`.
- Batas waktu kartu ikut menghitung waktu antre di belakang kartu lain (`Run.card_lock`).
- Opsi "session" disembunyikan, kecuali kartu `outside_access`.

Sesi 1a: `42cd6a897` (bug 37.3 `live_cards.ask`), `95a9d6fc9` (listener dan token), `fac914f9f` (langkah 1 sampai 4 dan 6, tool baca).

### Batas yang diketahui

- Dispatch tool berjalan lewat `to_thread`, jadi tidak bisa dihentikan saat dibatalkan; hasilnya dibuang. Tool tulis sekarang terbuka lewat kartu: nilai ini saat meninjau keamanan (tahap 5).
- `MCP_TOOL_TIMEOUT` dan SSE belum diuji dengan CLI nyata (37.7).

Keputusan koordinator (final, jangan ditanyakan ulang):

1. **Izin: pilihan A.** Tool tulis, jalankan, dan kirim dari CLI selalu berkartu, juga di Full access, dengan aturan izinkan, dan dengan izin sesi (ADR `adr-cli-di-chat.md` keputusan 13). Tool baca di folder izin mengikuti chat biasa. Berkas rahasia tetap berkartu atau ditolak sesuai aturan yang ada. Larangan (tolak, Plan, kebijakan Bot, Hard Stop) selalu menang.
2. **Sesi 1 hanya `SELECTABLE`.** `LOCKED` tetap terkunci, `UNLISTED` ditunda ke sesi 2 (usul status di bawah).

## Cakupan

- Sesi 1: server, token, tool bawaan, kartu, tes.
- Sesi 2: relay MCP pihak ketiga lewat `mcp_call`, aturan nama kembar, keputusan `UNLISTED`.
- Tidak dibuka di sesi 1: `LOCKED`, `UNLISTED`, `mcp`/`mcp_call`, `request_secret`, `request_connection`, `propose_plan`.

## Sudah dibuktikan

`${VAR}` di header `--mcp-config` mengembang di `claude` 2.1.358. Diuji dengan server palsu loopback, `CLAUDE_CONFIG_DIR` sementara, dan endpoint model di port mati (tanpa panggilan model). Server menerima nilai env-nya.

## Rancangan implementasi

### Listener dan token

- `cli_engine/works_mcp.py` (baru). Satu listener, hidup saat pertama dibutuhkan, port acak: bind `127.0.0.1:0` dulu, lalu `server.serve(sockets=[sock])`.
- Jalur per sesi `/mcp/<grant_id>`. `Gate` mencocokkan token dengan sesi di jalur, lalu menulis ulang path ke `/mcp`. Jadi token sesi lain ditolak.
- `mcp_serve.py`: pakai ulang `Gate` dan `_QuietServer`; `Gate` menerima pemeriksa token sebagai argumen dan menolak peer non-loopback (`scope["client"]`). Server read-only 15.8-a tidak dipakai sebagai listener (mati bawaan, port tetap, token persisten).
- Server MCP: `mcp.server.lowlevel.Server(on_list_tools=, on_call_tool=)`; `ctx.request` memberi HTTP request untuk menemukan grant. `mcp` 2.3.0 ada di venv worktree.
- `Grant(conversation_id, token, context, message, calls)`. Terbit di `session_manager._start` bila `engine.capabilities.mcp_tools` dan ada handler; disimpan di `_Entry`; dicabut di `_close_session` (mencakup Stop, galat, diam, penggantian, `stop_all`). `stop_full_access` harus juga mencabut semua sesi bertoken, mode apa pun (Hard Stop). `main.py`: listener berhenti saat keluar.
- Argv hanya memuat `${WORKS_MCP_TOKEN}`; nilainya di env anak. `SessionSpec` mendapat `mcp_token` dengan `repr=False`, tidak masuk kunci sesi (`folder_state` tetap elemen terakhir kunci). `claude.py` `build_options`: `mcp_servers={"works": {"type": "http", "url": ..., "headers": {"Authorization": "Bearer ${WORKS_MCP_TOKEN}"}}}`.
- Usul, **belum diuji dengan CLI nyata**: set env `MCP_TOOL_TIMEOUT` di atas batas waktu kartu, dan `json_response=False` (SSE) supaya header langsung terkirim saat kartu menunggu. Masuk uji hidup 37.7.

### Satu panggilan tool

1. `Gate`: peer, `Host`, `Origin`, token. Token menentukan percakapan; argumen tool tidak pernah menentukan konteks.
2. `run_turn` menyalin konteks (`contextvars.copy_context()`) ke grant dan melepasnya di `finally`; panggilan jalan sebagai `loop.create_task(..., context=grant.context.copy())`. Tanpa giliran berjalan: ditolak. Lepas ikatan membatalkan panggilan yang masih jalan (kartunya ikut tertutup).
3. Daftar tool dihitung di dalam konteks itu: `capabilities.gather("", True, bot_policy=...)` + `WEB_SEARCH_TOOL` + `CALCULATOR_TOOL`, disaring `tool_registry.names(SELECTABLE)`, `plan_mode.filter_tools`, `bot_policy.filter_tool_objects`. Panggilan di luar daftar ditolak.
4. Eksekusi lewat `chat_pipeline/helpers.py` `_make_agentic_dispatcher` (sama dengan chat).
5. `__approval__`: isi `approval["pending_id"]` dengan id kartu, `live_cards.ask`, `approval_choice`, lalu `tools_local.run_approval` di thread. Waktu habis atau kartu gagal = tolak. Opsi "session" sebaiknya disembunyikan karena tidak berlaku bagi CLI. Waktu menunggu kartu tidak memakan `turn_seconds`.
6. Hasil disamarkan (`secret_redaction.redact_values`/`redact_secrets`), `__images__` dan `__artifact__` dibuang, dikirim sebagai teks. Sudah diperiksa di 1a: chat **tidak** menyamarkan hasil tool secara umum, hanya per tool (`tools_local.py` run_shell, `mcp_manager.py`, `process_manager.py`, `tools_execute_code.py`, `skill_sandbox.py`); hasil `read_file` dan `search_files` sampai ke model chat apa adanya. Jalur MCP menjalankan `redact_secrets` pada semua string, jadi lebih ketat daripada chat.

### Kartu wajib (pilihan A)

- `tools_local`: ContextVar `requiring_card()`/`card_required()`. Di `gate_request`, saat wajib kartu: cabang Full access tetap menjalankan `_full_access_refusal` (penolakan taint/luar folder tetap berlaku) tetapi hasilnya `ask`, bukan lolos; verdict `allow`/`session` diturunkan ke `ask`; smart, auto, dan envelope dilewati.
- `_full_access_refusal`: `tool == "tool_gate"` hanya menolak bila tidak wajib kartu; `tool_hooks.forced()` tetap menolak.
- `dispatch_with_hooks`: tool di luar daftar baca yang tidak punya kartu sendiri (mis. `memory_save`) diberi `request_gate`. Hook "ask" saat wajib kartu dibungkus `tool_hooks.forcing_approval()` supaya tetap menolak di Full access. `request_gate` perlu argumen ringkasan opsional (teks sekarang menyebut "requested by your hook").
- Daftar baca di `tool_registry.py`: `web_search`, `calculate`, `read_file`, `list_dir`, `search_files`, `memory_search`, `session_search`, `use_skill`. Selain itu berkartu (gagal tertutup).
- Perilaku chat biasa tidak boleh berubah.

### Izin mesin dan temuan 37.3

- `cli_engine/permissions.py`: `mcp__works__*` diizinkan tanpa kartu kedua dan tanpa taint `cli_tool:` (aman karena `strict_mcp_config`, hanya server kita yang ada).
- **Bug 37.3:** di `live_cards.ask`, percakapan Bot gagal tertutup karena `run.context is context` salah sesudah `stream_response.py` (~455-477) mengganti konteks dengan kebijakan Bot. Perbaikan: `run.context is not None and run.context.outcome is context.outcome`, dengan tes.

## Urutan kerja

1. Tes yang gagal dulu: token salah, token sesi lain, token dicabut; peer non-loopback dan `Origin`/`Host` asing; env, argv, config anak tanpa rahasia (pindai string); panggilan berkartu tidak jalan sebelum dijawab dan tolak menghentikan; konteks dari token, bukan argumen; dua sesi tidak saling melihat; Full access, aturan izinkan, dan izin sesi tetap berkartu untuk tool tulis; kartu di percakapan Bot jalan.
2. Implementasi, lalu `docs/security-model.md` (§21, §25) dan `rencana-works-mcp-agen-eksternal.md`.
3. PR 🔒 ke `main`, kawal `ci-ok`. Jangan merge.

Catatan tes: mesin tiruan `cli_engine/testing/fake_engine.py` tidak punya `mcp_tools`; pakai `McpEngine` dan `Case` di `test_cli_works_mcp.py`; folder sementara butuh `isolate_instructions`. Env: `WORKS_DATA_DIR=<worktree>/.tmp-works-data WORKS_DISABLE_LOCAL_ACCESS=1 WORKS_DB_PATH=:memory: NO_PROXY=127.0.0.1,localhost`. `claude_agent_sdk` tidak ada di venv worktree (jangan install).

## Usul status `UNLISTED` (diputuskan di sesi 2)

Usul dari nama dan fungsi umum tool; implementasi tiap tool belum diperiksa.

| Tool | Usul | Alasan |
|---|---|---|
| `web_extract` | buka, baca | Setara `web_search`; hasil tetap `untrusted`. |
| `find_skill` | buka, baca | Pasangan `use_skill`. |
| `list_personal_reminders`, `get_personal_reminder` | buka, baca | Hanya membaca. |
| `create_personal_reminder`, `update_personal_reminder`, `complete_personal_reminder`, `delete_personal_reminder` | buka, selalu berkartu | Mengubah data pengguna. |
| `read_shell_output`, `process_manage` | tutup | Mesin CLI punya pengelolaan proses sendiri. |
| `view_image` | tutup dulu | Gambar dibuang di jalur MCP sesi 1. |
| `text_to_speech` | tutup dulu | Artifact dibuang di jalur MCP sesi 1. |
| `create_skill`, `update_skill`, `delete_skill`, `skill_requests` | tutup | Skill masuk instruksi giliran berikutnya; injeksi bisa menetap. |
| `run_skill_script` | tutup | Menjalankan kode. |
| `create_tool`, `update_tool`, `delete_tool`, `list_tools`, `run_tool` | tutup | Membuat dan menjalankan tool buatan. |
