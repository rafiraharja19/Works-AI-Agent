# Fase 31.10a: tutup temuan rendah Fase 31 yang terbuka

Sumber: [audit-fase-31.md](../design/audit-fase-31.md). Dua PR: backend/infra (`fase-31-10a-backend`) lalu UI/desktop (`fase-31-10a-ui`).

## Verifikasi di main (tidak dikerjakan ulang)
R1, R2, R3, R5, R6, R8, R10, R11, R12, R15, R16 selesai lewat #933/#934/#935/#936.

## PR-1 backend/infra
- **R7**: `preview_hash` = SHA-256 dari `content_hash` kandidat + hash isi versi efektif (basis) saat pratinjau (`prompt_rules._preview_hash`). Kontrak `confirm:true` + `preview_hash` tetap; bentuk respons tidak berubah (hash tetap 64 hex). Apply/reset di antara pratinjau dan apply: `409 preview_changed`. Tes: `test_preview_hash_binds_base_so_apply_or_reset_in_between_is_409`.
- **Jaringan tes**: `offline_stubs.block(case, "osv" | "embed" | "revoke")` dipasang di `setUp` basis kelas tes (osv: 9 upaya, embed: 4, revoke Google: 6). Tidak ada pemanggil yang memang butuh jaringan nyata. `run_offline_tests.py` kini `--strict-network` BAWAAN (`--no-strict-network` hanya melaporkan); laporan upaya menyebut id tes aktif.
- **R9, R4**: dicatat di `security-model.md` §9.1 (tanpa perubahan kode).

## Verifikasi
- `run_offline_tests.py` penuh (strict): lihat PR.
