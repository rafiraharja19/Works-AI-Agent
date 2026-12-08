# Fase 26c.1: backend `request_connection`
- Status: **selesai, merge ke `main` (PR #869)**
- Diperbarui: 2026-12-08 (Works Planner, penutupan status); sebelumnya 2026-12-04 WIB (sesi 26c.1b, Sonnet)
- Branch / worktree: `claude/heuristic-kare-86909d` di `D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-26-6-audit-lanjut-abe0cb` (lanjutan `claude/festive-lovelace-e1862f`, `origin/main` 8a7fd761 sudah di-merge)
- Langkah terakhir selesai: jeda/resume disambungkan, `ResumeTests` (`-k test_tools_connect` 20 uji, 0 gagal), dokumen, bagian "Kontrak payload 26c.1" di rencana
- Langkah berikutnya: 26c.2 (approve/install); 26c.3 sesudah Fase 29 (renumber 2026-12-08)
- Menunggu: -
- Rencana disetujui: `docs/design/rencana-fase-26c.md`, `docs/ARCHITECTURE.md` §13
- Aturan khusus alur: jangan sentuh `requirements*`, `providers/`, `key_pool.py`, `provider_router.py` (26b.1) serta `skill_requirements.py`, `skills_store.py`, `store/subagents.py` (26c.4); `approve`/`install` = 26c.2; di `gemini_client.py` hanya cabang approval/resume; berhenti di PR

## Sisa sambungan (semua ✅: 26c.1a dan 26c.1b)
Semua jalur relatif `services/agent/`.

| Berkas | Perubahan |
|---|---|
| ✅ `mcp_manager.py` | fungsi modul `missing_env(server) -> list[str]` (hanya stdio; nama dari `_stdio_env(server)[1]`); `status()` (±490) memuat `missing_env` dari baris segar `mcp_store.get(sid)`, di luar lock; metode `tools_of(id)` (nama terdeklarasi dari `_registry`), `forget_attempt(id)` (kosongkan `flow` koneksi yang tidak tersambung), `failure(id, sign_in=)` (lihat "Kode gagal") |
| ✅ `store/mcp.py` | `valid_id(id)` memakai regex `_ID` |
| ✅ `tools_capabilities.py` `_mcp()` | tambah `missing_env` untuk semua server terpasang |
| ✅ `chat_pipeline/helpers.py` | impor `CONNECT_TOOL_NAMES, dispatch`; tambah `request_connection` di tuple `tool_has_own_approval` (±84); cabang di `_dispatch_any_tool_call` |
| ✅ `resume_guard.py:13` | kecualikan juga `request_connection` |
| ✅ `gemini_client.py` ±1199 | cabang `request_connection`: `tools_connect.resolve(approval)`, `action_done = bool(result.get("connected"))` |
| ✅ `chat_pipeline/resume_response.py` | impor; kecualikan di ±93; di cabang `waiting_item` (±198) `allow_once` bila `tools_connect.is_connected(approval)`, selain itu `deny` |
| ✅ `capabilities.py` | bendera seperti `secret_request` (±57, ±79, ±140) menambahkan `CONNECT_TOOL` |
| ✅ `plan_mode.py` | `request_connection` masuk `BLOCKED_NAMES` |
| ✅ `approval_card.py` | `KIND_CONNECT = "connect"` masuk `KINDS` |
| ✅ `schemas.py` | `"connect"` di `kind`; model `AskUserQuestionConnect` (server, name, host, state, missing_env) sebagai field `connect`; periksa apakah tipe UI atau uji kontrak digenerate dari skema |
| ✅ `ask_user_args.py:71` | `"connect"` masuk `_SYSTEM_ITEM_KEYS` agar model tidak bisa memalsukan |
| ✅ `pending_tool_calls.py` `_copy_card_metadata` | salin `connect` (hanya lima kunci) bila `kind == "connect"` |
| ✅ `tool_activity.py` `target_for` | `mcp:<id>` hanya bila id sah |
| ✅ `docs/code-map.md`, `docs/tools-and-permissions.md`, `docs/api-endpoints.md` | satu baris seperti `request_secret` |

## Keputusan rancangan (sudah tercermin di draf)
- Urutan keadaan: `pending` → `approve`; status selain `approved` → galat `connector_disabled`; env kosong → `missing_env` (mendahului `connected`, karena proses stdio tetap jalan tanpa kunci); tersambung → `connected`; `command_changed`/`tools_changed` → `approve`; OAuth tanpa token atau `needs_sign_in` → `sign_in`; sisanya → galat `connect_failed`. Tidak terpasang: ada di katalog → `install`, selain itu `unknown_server`.
- `approve`/`install` → `not_supported_yet`. Kanal non-desktop → `connect_needs_desktop`.
- Nama kartu: id tanpa tanda hubung, huruf kapital awal. Host: hostname (http); pemilik repo bila perintah cocok katalog; selain itu paket atau nama perintah.
- Audit: hanya nama server dan keadaan/hasil.
- Kode gagal saat resume: tanpa percobaan gagal → `cancelled`; `flow.result` berisi exception → `failed:sign_in_denied`; future dibatalkan, flow kedaluwarsa, atau error `timeout` pada flow → `failed:sign_in_timeout`; lainnya → `failed:connect_failed`. Terverifikasi dengan uji: `asyncio.wait_for` di `mcp_oauth.callback_handler` membatalkan future. Diterapkan di `McpManager.failure`. `key_not_saved` tampaknya hanya terlihat di UI.

## Keputusan pemilik (2026-12-04)
Kartu Connect hanya untuk kanal `desktop`; `web-remote` dan kanal lain mendapat `connect_needs_desktop` (remote tidak bisa mengelola MCP, `services/agent/docs/remote.md:10`).

## Catatan untuk 26c.3
- Tipe UI (`apps/ui/src/lib/chat-sse.ts`) ditulis tangan: `kind: "connect"` dan field `connect` ditambah di 26c.3.
- `run_status.pending_kind` masih memetakan `connect` ke `question`.

Suite pada 26c.1b: shard 1 = 2922 uji, shard 2 = 2727 uji, 0 gagal.
