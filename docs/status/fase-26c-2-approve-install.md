# Fase 26c.2: backend keadaan `approve` dan `install` kartu Connect 🔒
- Status: **PR terbuka, menunggu tinjauan keamanan pemilik sebelum merge**
- Diperbarui: 2026-12-08 WIB (Works Backend, Gemini 4 Neon)
- Branch / worktree: `fase-26c-2-approve-install` di `D:\Works-AI-Agent\fase-26c-2-approve-install`
- Item papan: 56
- Langkah terakhir selesai: implementasi `approve` dan `install` lewat kartu Connect dengan rute admin/katalog yang ada, cek OSV + `package_malware`, tolakan injeksi argumen & id katalog tak valid, kontrak final 26c.3 di `rencana-fase-26c.md`, suite offline penuh 0 gagal
- Langkah berikutnya: tinjauan keamanan pemilik 🔒 dan merge PR; 26c.3 (UI kartu Connect) sesudah Fase 29; 26c.5 (kanal)
- Menunggu: tinjauan keamanan pemilik & izin merge
- Rencana disetujui: `docs/design/rencana-fase-26c.md`, `docs/ARCHITECTURE.md` §13
- Aturan khusus alur: tidak menyentuh `requirements*`, `providers/`, `key_pool.py`, `provider_router.py`, `smart_approval.py`, gateway kanal (26b/26c.5), `apps/ui` (26c.3); tidak ada rute baru atau migrasi DB; berhenti di PR

## Ringkasan perubahan
Semua jalur relatif `services/agent/` kecuali disebut lain.

| Berkas | Perubahan |
|---|---|
| `tools_connect.py` | Tambah `approve` dan `install` ke `CARD_STATES` (hapus `LATER_STATES`/`not_supported_yet`); tolak argumen di luar `ALLOWED_ARGS = {"server", "reason"}` dengan `invalid_arguments` + audit `blocked`; hanya menerima id terpasang atau item katalog `kind == "mcp"` (`_catalog_mcp`, gagal tertutup pada `CuratedError`); deteksi `reapproval` dari DB maupun error runtime; perluas `connect` payload untuk `approve` (`transport`, `command`, `auth`, `env`, `source: "installed"`, `reapproval`) dan `install` (`transport`, `command`, `auth`, `env`, `api_hosts`, `source: "catalog"`) tanpa mengubah 5 field 26c.1 untuk `sign_in`/`missing_env`; `resolve()` melapor `failed:package_malware` bila cache OSV mencatat malware, dan tidak menyalahartikan batal pada kartu `approve` (`command_changed`) sebagai `connect_failed` |
| `schemas.py` | Tambah field opsional `transport`, `command`, `auth`, `env`, `api_hosts`, `source`, `reapproval` pada `AskUserQuestionConnect` |
| `pending_tool_calls.py` | Perluas daftar putih `_copy_card_metadata` untuk `connect` agar metadata `approve`/`install` selamat saat muat ulang sementara kunci asing tetap dibuang |
| `routers/admin.py` | `POST /api/mcp/servers/{server_id}/advisory` (`allow_queued=True`) juga menerima item katalog MCP berstatus `queued` setelah mencocokkan hash `mcp.json` dengan `tree_hash`, untuk pratinjau OSV di alur dua klik `install` → `approve`; `/approve` tetap hanya untuk server terdaftar |
| `curated_catalog.py` | `_install_mcp` mengantrekan ulang item berstatus `rejected` atau `approved` yang servernya sudah dihapus dari `mcp_servers` agar pemasangan ulang dari kartu Connect/Katalog berjalan mulus |
| `catalog_import.py`, `routers/catalog.py` | `CatalogError` mendukung `code` opsional; blokir OSV malware pada `_approve_mcp` mengembalikan 409 `package_malware` (seragam dengan `routers/admin.py`) tanpa meninggalkan baris di `mcp_servers` |
| `test_tools_connect.py` | 31 uji: kartu `approve` (pending + reapproval) & `install` (stdio + http OAuth) tanpa efek samping, id katalog tak valid/non-MCP ditolak, injeksi argumen ditolak & diaudit `blocked`, subagen & non-desktop ditolak, alur ujung-ke-ujung 2-klik & OSV (`clean`, `unchecked`/K-13, `malware` = 409 `package_malware` + kartu `failed:package_malware`), `mcp.json` diubah ditolak |
| `docs/design/rencana-fase-26c.md`, `docs/PLAN.md`, `services/agent/docs/api-endpoints.md`, `services/agent/docs/tools-and-permissions.md` | Kontrak payload final 26c.1–26c.2 untuk UI 26c.3 dan sinkronisasi dokumen |

## Verifikasi
- Uji terarah (`test_tools_connect` 31 uji, `test_curated_catalog` 52 uji, `test_osv_check_22_6a` 13 uji, `test_docs_sync` 4 uji, `test_route_inventory` 3 uji, `test_repo_hygiene` 9 uji): 0 gagal, 0 koneksi non-loopback diblokir.
- Suite penuh lokal `run_offline_tests.py`: 387 modul, 5675 uji — 0 gagal, 5668 lulus, 7 error pra-ada di `test_decide` (5) dan `test_key_pool` (2) karena `.venv` lokal masih `google-genai==2.28.0` sementara `requirements.lock` di `main` sudah `3.7.0` (PR #868). Verifikasi penuh dengan `google-genai==3.7.0` dijalankan oleh CI (`ci-ok`).
