# Arsitektur dasar mesin agent (netral vendor)

Status: **usulan 2026-11-17, menunggu persetujuan pemilik (K-24).** Melengkapi [adr-cli-di-chat.md](adr-cli-di-chat.md) §Arsitektur. Pelaksanaan: irisan 23-a0 di [rencana-fase-22.md](rencana-fase-22.md). Belum ada implementasi.

## Tujuan
Fase 23 hanya membangun dua mesin: Claude Code dan Codex. Dokumen ini menetapkan bentuk `cli_engine/` agar mesin ketiga dan seterusnya (termasuk agent yang berbicara ACP, Agent Client Protocol) cukup ditambah sebagai **satu adapter**, tanpa mengubah chat, izin, Works MCP, activity stream, pemilih model, skema DB, atau otomasi.

Yang **tidak** dibangun sekarang: adapter ACP, pemuat manifest agent, dan agent vendor lain. Kerangkanya dibuktikan terbuka dengan mesin palsu di test, bukan dengan vendor ketiga sungguhan.

## Lapisan

```
UI (pemilih model, composer, kartu izin, activity stream)
        │  GET /api/engines, WS chat yang sudah ada
chat_pipeline / scheduler / gateway kanal        ← hanya mengenal EngineSession
        │
cli_engine/session_manager.py   satu sesi per percakapan, diam → berhenti, resume, batas konkurensi
        │
cli_engine/base.py              AgentEngine, EngineSession, EngineEvent, EngineCapabilities
        │
adapter per mesin               claude.py (stream-json) · codex.py (app-server) · [nanti: acp.py + manifest]
        │
cli_engine/transport/           stream_json.py · jsonrpc_stdio.py (dipakai Codex dan kelak ACP)
        │
process_manager.py              Job Object Windows, pemanen pohon proses (14c-1)

Layanan bersama, tidak bergantung mesin:
  permissions.py   permintaan izin mesin → approval_policy → kartu Works → balasan ke mesin
  works_mcp.py     Works MCP per sesi (127.0.0.1, token acak per proses)
  auth_env.py      lingkungan anak = executor.minimal_env + buang variabel autentikasi per mesin
  events.py        EngineEvent → kind K12 dan frame teks mengalir
  usage.py         satu baris per giliran ke tabel 14c-3 (biaya kosong bila mesin tidak melapor)
```

## Kontrak `AgentEngine` (`cli_engine/base.py`)

Nama di bawah adalah usulan; dipastikan di 23-a0.

| Bagian | Isi |
|---|---|
| `EngineInfo` | `id` (string stabil, mis. `claude-code`, `codex`), `label` teks biasa tanpa logo, `protocol` (`stream-json`, `app-server`, `acp`), `min_version`, `policy_checked_on` (tanggal baca syarat layanan), `automation_allowed_default=False` |
| `detect()` | `Availability`: terpasang, versi, sudah masuk, `reason` (`not_installed`, `not_signed_in`, `version_too_old`, `quota_exhausted`). Tidak pernah membaca atau menyalin berkas kredensial CLI |
| `list_models()` | `ModelInfo[]`: `id`, `label`, tingkat penalaran bila ada. Boleh statis (Claude: alias resmi) atau dari mesin (Codex: `model/list`) |
| `start(spec)` | `SessionSpec`: `cwd` atau `None`, `model`, `mode` Works (Manual/Plan/Auto), `resume_id`, `mcp_endpoint`, `append_instructions`. Mengembalikan `EngineSession` |
| `EngineSession` | `send(turn)`, `steer(text)`, `interrupt()`, `events()` (async iterator `EngineEvent`), `answer_permission(request_id, decision)`, `close()`, `session_id` |
| `EngineCapabilities` | `permission_callback`, `resume`, `fork`, `steer_native`, `interrupt`, `list_models`, `append_instructions`, `usage_report`, `mcp_tools` |

Kemampuan yang tidak dimiliki mesin ditangani di lapisan bersama, bukan di adapter: `steer_native=False` → steer diantre ke giliran berikut (14c-6); `usage_report=False` → biaya kosong; `fork=False` → edit/regenerate bercabang dimatikan untuk percakapan itu.

## Skema event bersama (`cli_engine/events.py`)

| `EngineEvent.type` | Data | Tujuan di Works |
|---|---|---|
| `text_delta` | potongan teks | teks jawaban mengalir |
| `message_done` | teks utuh | pesan tersimpan |
| `tool_started` / `tool_output` / `tool_finished` | `call_id`, `kind` (shell, read, edit, search, mcp, other), nama, ringkasan masukan, keluaran | baris activity stream K12; frame 14c-2 |
| `permission_request` | `request_id`, jenis, perintah/path, alasan | kartu izin Works lewat `permissions.py` |
| `usage` | token masuk/keluar bila ada | tabel 14c-3 |
| `turn_done` | `reason` (`completed`, `interrupted`, `max_turns`, `error`) | status giliran |
| `error` | `code` stabil, detail mentah hanya di log | pesan galat dibuat klien (K6) |

Adapter hanya menerjemahkan protokolnya ke tabel ini. Semua yang sesudahnya sama untuk tiap mesin.

## Data
Kolom percakapan (migrasi 23-a): `engine_id TEXT NULL` (NULL = loop agent Works), `engine_model TEXT`, `engine_session_id TEXT`, `engine_cwd TEXT`. `engine_id` sengaja string bebas, bukan enum atau CHECK, supaya mesin baru tidak butuh migrasi. Pengaturan per mesin di `app_settings` dengan kunci `engine.<id>.enabled` dan `engine.<id>.automation_allowed`.

## Pendaftaran
`cli_engine/registry.py` berisi daftar adapter yang dikirim bersama Works. `GET /api/engines` mengembalikan `EngineInfo`, `Availability`, dan model untuk tiap mesin yang dinyalakan; pemilih model menyusun grupnya dari respons itu, tidak dari daftar tetap di UI.

Untuk ACP nanti: satu adapter `acp.py` ditambah **manifest per agent** dalam kode (perintah, argumen, `min_version`, variabel lingkungan yang dibuang, pemetaan mode, tanggal baca syarat layanan). Manifest tidak dimuat dari berkas pengguna atau unduhan; menambah agent tetap lewat PR.

## Invarian (dicek oleh test kontrak)
1. Mesin tanpa `permission_callback` tidak boleh dinyalakan. Tidak ada mode yang memetakan ke `bypassPermissions` atau padanannya.
2. Semua tool Works lewat `works_mcp.py` masuk `approval_policy`; tidak ada jalur tool Works langsung dari adapter.
3. Works tidak menyimpan, membaca, atau meneruskan token CLI (K-4). `auth_env.py` membuang variabel autentikasi yang tidak dibutuhkan mesin itu.
4. Mesin baru mati bawaan, dan `automation_allowed` mati bawaan (K-23).
5. Keluaran mesin ditandai `untrusted` sama seperti keluaran tool.
6. Teks yang tampil dibuat klien dari `code`; adapter tidak mengirim kalimat UI.

## Test kontrak
`cli_engine/testing/contract.py` berisi satu himpunan test yang dijalankan untuk **setiap** adapter dengan biner palsu yang memutar rekaman event: mulai, dua giliran, satu izin (allow, deny, kedaluwarsa), interrupt, resume, keluar galat, biner hilang, versi terlalu lama. `FakeEngine` di test lulus himpunan yang sama tanpa menyentuh chat, izin, atau UI; itulah bukti bahwa mesin ketiga cukup satu adapter.

## Syarat sebelum menambah mesin (daftar periksa PR)
1. Syarat layanan vendor dibaca pada hari itu dan dikutip dengan tanggal; login memakai alur CLI resmi.
2. Izin bawaan agent bisa dibelokkan ke `permission_request`; bila tidak, mesin ditolak.
3. Rekaman event nyata untuk test kontrak; `min_version` ditetapkan.
4. Tinjauan keamanan pemilik (`securitymaxxing:diff` + `llm`).
5. Mockup diperbarui bila ada keadaan UI baru; label vendor sebagai teks biasa.

## Belum terverifikasi
- Spesifikasi ACP (metode sesi, izin, event) belum dibaca. Skema event di atas diturunkan dari Claude Code dan Codex; bila ACP butuh jenis event lain, skema ditambah, tidak diubah.
- Daftar agent yang mendukung ACP dan syarat layanannya belum diperiksa.
