# Fase 31.1 — Rincian konteks (C5) backend

Branch `fase-31-1-konteks-rincian`. `GET /api/conversations/{id}/context` kini memberi `breakdown` (`messages`, `system_prompt`, `mcp_tools`, `skills`, `memory`, `system_tools`, `attachments`; masing-masing `{source, tokens, count}`), `breakdown_basis`, `autocompact_buffer_tokens`, `free_tokens`, `tokens_until_autocompact`.

## Keputusan pemilik (ask, 2026-12-10)
- 1A: `used_tokens` = jumlah semua sumber (makna lebih besar; sebelumnya hanya riwayat).
- 2A: sumber selain riwayat = baseline tanpa pesan baru (`capabilities.gather("")` + `build_prompt` kosong), diberi label di docs dan `breakdown_basis`.
- Pemakai `used_tokens`: hanya kartu Context dan rasio di `chat.tsx` (tampilan); pemicu ringkasan memakai `estimate_tokens` sendiri, tidak berubah.

- Selaras C5 (koordinator, 2026-12-10): kategori sesuai permintaan pemilik; buffer = 20% limit (`AUTOCOMPACT_BUFFER_RATIO`), angka tampilan karena auto-compact belum ada; `attachments` kategori ekstra.

## Selesai
- `context_usage.py`, 4 tes baru di `test_b3_data.py`, `api-endpoints.md`. Rute inventaris tidak berubah (respons dict, tanpa model). `/context` tidak ada di allowlist `remote_access.py` (tetap lokal; tidak dilebarkan).

## Sisa
- CI `ci-ok`, tinjauan keamanan di PR, 31.2 (ContextCard stacked bar) memakai `breakdown`.
