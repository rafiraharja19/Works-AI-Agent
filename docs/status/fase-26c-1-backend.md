# Fase 26c.1: backend `request_connection`
- Status: bagian 1 (26c.1a) selesai; bagian 2 (26c.1b: jeda/resume + PR) belum
- Diperbarui: 2026-12-04 WIB (sesi 26c.1a, Sonnet; berhenti setelah compact kedua)
- Branch / worktree: `claude/festive-lovelace-e1862f` di `D:\VSCode\Works-AI-Agent\.claude\worktrees\festive-lovelace-e1862f` (lanjutan `claude/fase-26c-1-backend-8ffc50`)
- Langkah terakhir selesai: sambungan `mcp_manager`/store/capabilities, plumbing payload, `tools_connect.py` dirapikan, `test_tools_connect.py`
- Langkah berikutnya: 26c.1b (butir 2 "Usul pemecahan"). Tool sudah ditawarkan ke model tetapi dispatch di `helpers.py` belum ada: jangan merge sebelum 26c.1b
- Menunggu: main chat membuka sesi baru untuk 26c.1b. Sesi 26c.1a diminta mengerjakannya, tetapi berhenti setelah compact kedua sebelum menulis kode. `origin/main` (8a7fd761, #867 / 26c.4) sudah di-fetch, belum di-merge (pakai merge, bukan rebase: cabang sudah di-push)
- Rencana disetujui: `docs/design/rencana-fase-26c.md`, `docs/ARCHITECTURE.md` §13
- Aturan khusus alur: jangan sentuh `requirements*`, `providers/`, `key_pool.py`, `provider_router.py` (26b.1) serta `skill_requirements.py`, `skills_store.py`, `store/subagents.py` (26c.4); `approve`/`install` = 26c.2; di `gemini_client.py` hanya cabang approval/resume; berhenti di PR

## Sisa sambungan (✅ = diterapkan di 26c.1a)
Semua jalur relatif `services/agent/`.

| Berkas | Perubahan |
|---|---|
| ✅ `mcp_manager.py` | fungsi modul `missing_env(server) -> list[str]` (hanya stdio; nama dari `_stdio_env(server)[1]`); `status()` (±490) memuat `missing_env` dari baris segar `mcp_store.get(sid)`, di luar lock; metode `tools_of(id)` (nama terdeklarasi dari `_registry`), `forget_attempt(id)` (kosongkan `flow` koneksi yang tidak tersambung), `failure(id, sign_in=)` (lihat "Kode gagal") |
| ✅ `store/mcp.py` | `valid_id(id)` memakai regex `_ID` |
| ✅ `tools_capabilities.py` `_mcp()` | tambah `missing_env` untuk semua server terpasang |
| `chat_pipeline/helpers.py` | impor `CONNECT_TOOL_NAMES, dispatch`; tambah `request_connection` di tuple `tool_has_own_approval` (±84); cabang di `_dispatch_any_tool_call` |
| `resume_guard.py:13` | kecualikan juga `request_connection` |
| `gemini_client.py` ±1199 | cabang `request_connection`: `tools_connect.resolve(approval)`, `action_done = bool(result.get("connected"))` |
| `chat_pipeline/resume_response.py` | impor; kecualikan di ±93; di cabang `waiting_item` (±198) `allow_once` bila `tools_connect.is_connected(approval)`, selain itu `deny` |
| ✅ `capabilities.py` | bendera seperti `secret_request` (±57, ±79, ±140) menambahkan `CONNECT_TOOL` |
| ✅ `plan_mode.py` | `request_connection` masuk `BLOCKED_NAMES` |
| ✅ `approval_card.py` | `KIND_CONNECT = "connect"` masuk `KINDS` |
| ✅ `schemas.py` | `"connect"` di `kind`; model `AskUserQuestionConnect` (server, name, host, state, missing_env) sebagai field `connect`; periksa apakah tipe UI atau uji kontrak digenerate dari skema |
| ✅ `ask_user_args.py:71` | `"connect"` masuk `_SYSTEM_ITEM_KEYS` agar model tidak bisa memalsukan |
| ✅ `pending_tool_calls.py` `_copy_card_metadata` | salin `connect` (hanya lima kunci) bila `kind == "connect"` |
| ✅ `tool_activity.py` `target_for` | `mcp:<id>` hanya bila id sah |
| (code-map ✅ 26c.1a) `docs/code-map.md`, `docs/tools-and-permissions.md`, `docs/api-endpoints.md` | satu baris seperti `request_secret` |

## Keputusan rancangan (sudah tercermin di draf)
- Urutan keadaan: `pending` → `approve`; status selain `approved` → galat `connector_disabled`; env kosong → `missing_env` (mendahului `connected`, karena proses stdio tetap jalan tanpa kunci); tersambung → `connected`; `command_changed`/`tools_changed` → `approve`; OAuth tanpa token atau `needs_sign_in` → `sign_in`; sisanya → galat `connect_failed`. Tidak terpasang: ada di katalog → `install`, selain itu `unknown_server`.
- `approve`/`install` → `not_supported_yet`. Kanal non-desktop → `connect_needs_desktop`.
- Nama kartu: id tanpa tanda hubung, huruf kapital awal. Host: hostname (http); pemilik repo bila perintah cocok katalog; selain itu paket atau nama perintah.
- Audit: hanya nama server dan keadaan/hasil.
- Kode gagal saat resume: tanpa percobaan gagal → `cancelled`; `flow.result` berisi exception → `failed:sign_in_denied`; future dibatalkan, flow kedaluwarsa, atau error `timeout` pada flow → `failed:sign_in_timeout`; lainnya → `failed:connect_failed`. Terverifikasi dengan uji: `asyncio.wait_for` di `mcp_oauth.callback_handler` membatalkan future. Diterapkan di `McpManager.failure`. `key_not_saved` tampaknya hanya terlihat di UI.

## Keputusan pemilik (2026-12-04)
Kartu Connect hanya untuk kanal `desktop`; `web-remote` dan kanal lain mendapat `connect_needs_desktop` (remote tidak bisa mengelola MCP, `services/agent/docs/remote.md:10`).

## Catatan untuk 26c.1b / 26c.3
- Tipe UI (`apps/ui/src/lib/chat-sse.ts`) ditulis tangan: `kind: "connect"` dan field `connect` ditambah di 26c.3.
- `run_status.pending_kind` masih memetakan `connect` ke `question`.

## Brief 26c.1b dari main chat (2026-12-04)
1. Sambungkan baris tabel yang belum ✅ (`helpers.py`, `resume_guard.py`, `gemini_client.py` hanya cabang approval/resume, `resume_response.py`; hasil dari status `mcp_manager`).
2. Kode gagal resume: `cancelled`, `failed:sign_in_denied`, `failed:sign_in_timeout`, `failed:connect_failed` (logika `McpManager.failure` dan pembatalan future sudah diuji).
3. Uji e2e pola `test_tools_secret.py`: jeda → resume sukses; cancel; hasil dari status, bukan teks jawaban.
4. Dokumen: `services/agent/docs/tools-and-permissions.md`, `services/agent/docs/api-endpoints.md` (status runtime memuat `missing_env`), bagian "Kontrak payload 26c.1" di `docs/design/rencana-fase-26c.md` untuk 26c.3.
5. Merge `origin/main`, dua shard `run_offline_tests.py` 0 gagal (±17 menit per shard; worktree tanpa `.venv`, pakai `D:/VSCode/Works-AI-Agent/services/agent/.venv`).
6. Perbarui status, PR ke `main`, tunggu ci-ok hijau, jangan merge.

Suite pada 26c.1a: shard 1 = 2918 uji OK, shard 2 = 2722 uji OK.

## Usul pemecahan sisa
1. `mcp_manager`, `store/mcp.py`, `tools_capabilities`, tinjau draf `tools_connect.py`, plumbing payload, `test_tools_connect.py` (keadaan, tidak dikenal, subagen, tanpa nilai env).
2. Jeda dan resume, kode gagal, uji e2e (pola `test_tools_secret.py`), dua shard `run_offline_tests.py`, bagian "Kontrak payload 26c.1" di rencana, dokumen, PR.
