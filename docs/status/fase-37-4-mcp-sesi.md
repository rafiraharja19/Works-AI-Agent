# 37.4: tool Works untuk mesin CLI lewat MCP sesi 🔒

Branch `fase-37-4-mcp-sesi` (dari `origin/main`, sesudah #1153). Mesin CLI tetap mati dan tidak didaftarkan.

## Status (serah terima sesi 1c, 2026-12-25)

**Tahap 3 selesai. Tahap 5 baru sebagian (tinjauan sebelum merge). Tahap 4, merge `origin/main`, PR, dan CI belum.** Worker 1c berhenti sesudah 2 kali compact.

### Sudah (tahap 3)

- `cli_engine/permissions.py`: `WORKS_TOOLS` = persis `mcp__works__<SELECTABLE>`. Diizinkan tanpa kartu kedua dan tanpa taint `cli_tool:` hanya bila `handler.grant` ada dan punya `dispatch`; selain itu ditolak. Pemeriksaan proyek tetap jalan.
- `cli_engine/session_manager.py`: `handler.grant` diisi dari grant sesi.
- `test_cli_works_mcp.py`: tes izin, kartu tepat satu kali, `strict_mcp_config` dengan satu server `works`; penjaga tambahan: kebijakan Bot membatasi daftar dan panggilan, Plan dinyalakan saat kartu terbuka tetap memblokir, Stop mematikan perintah yang sedang jalan.

Tes lokal (mesin tiruan, tanpa panggilan model):

- Merah dulu (sebelum implementasi): `PermissionTests`, `test_one_call_shows_exactly_one_card`, `ClaudeOptionsTests`: 7 tes, 2 gagal, 1 galat.
- `test_cli_works_mcp test_cli_permissions test_cli_cards test_cli_channel_cards test_cli_engine test_claude_engine`: 232 tes OK (dimulai sebelum penjaga tambahan ditulis).
- Sesudah penjaga tambahan: `test_cli_works_mcp test_repo_hygiene`: 51 tes OK.
- Suite penuh, `test_docs_sync`, `test_route_inventory`, dan `claude` nyata tidak dijalankan di 1c.

### Temuan tinjauan (atas kode branch, SEBELUM merge `origin/main`)

- **Token di Bash:** Bash di dalam CLI mewarisi `WORKS_MCP_TOKEN`, jadi bisa memanggil listener tanpa lewat `PreToolUse`; kartu wajib di sisi server yang menutupnya. Semua tool `SELECTABLE` di luar daftar baca lewat `requiring_card`; listener menolak di luar giliran; token hanya untuk percakapannya. Tidak ditemukan celah.
- **Batal saat tool jalan:** `to_thread` tidak bisa dibatalkan dan hasilnya dibuang, tetapi perintah shell dimatikan karena eksekutor memantau `run.cancel_event` (juga saat giliran selesai atau habis waktu). Tool cepat lain (tulis, memori) tetap selesai. `run_shell` latar memang hidup melewati giliran (berkartu).
- **Dua panggilan bersamaan:** kartu terpisah, diantre `Run.card_lock`, jawaban kedua untuk kartu yang sama 409.
- **Kebijakan berubah di tengah giliran:** kebijakan Bot/Team adalah salinan per giliran (sama dengan chat), jadi pengetatan berlaku di giliran berikutnya. Plan, aturan tolak, dan folder dibaca saat itu juga.
- **Mode Plan:** `session_manager._permission` menolak semua `mcp__works__*` (kind `mcp`), termasuk tool baca, sebelum penangan. Gagal tertutup, dibiarkan.

### Sisa

1. Merge `origin/main`: `cddf19c81` (#1159), `05ffd8f31` (#1157), `c31b27701` (#1151, Bot mengusulkan Bot baru: periksa tool atau entri `tool_registry` baru yang menulis), `2808f3292` (#1158), `28811bdc4` (#1154), `d841682a6` (#1155), `96ea09069` (#1152), dan yang lebih baru. Lalu ulangi tinjauan atas diff sesudah merge.
2. Tahap 4: `docs/security-model.md` §21 (baris "Alat bawaan yang ditawarkan", `strict_mcp_config`, dan "Urutan vonis" kini perlu menyebut server `works`, kartu wajib, izin `mcp__works__*`, temuan di atas) dan §25 (tool Works lewat CLI ikut aturan §25); `docs/design/rencana-works-mcp-agen-eksternal.md` (baris 37.4, §6, §7); status ini.
3. Tes: `test_cli_works_mcp test_cli_cards test_cli_channel_cards test_cli_permissions test_cli_engine test_claude_engine test_full_access test_docs_sync test_route_inventory test_repo_hygiene test_secret_file_card test_approval_policy test_auto_mode test_permissions` (periksa memori bebas >= 900 MB).
4. PR 🔒 ke `main`, kawal `ci-ok`. **Jangan merge.**

### Sesi sebelumnya

- 1b: `f0405a7a8` (kartu wajib), `f311336a4` (kartu MCP). 1a: `42cd6a897`, `95a9d6fc9`, `fac914f9f`.
- `memory_save` berkartu lewat tingkat `tool_gate`: dari Telegram ditolak tanpa `WORKS_TELEGRAM_EXEC`. Batas waktu kartu ikut menghitung antre. Opsi "session" disembunyikan, kecuali kartu `outside_access`.

### Batas yang diketahui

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
