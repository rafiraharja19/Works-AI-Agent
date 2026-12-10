# Fase 31.3d — Pratinjau Aturan Prompt mengembalikan diff penuh (backend)

Cabang `fase-31-3d-diff-penuh`. Status: kode + test selesai, PR terbuka. Disetujui pemilik 2026-12-10 agar UI 31.4 bisa menampilkan diff penuh yang bisa digulir sebelum Apply.

- `GET /api/prompt-rules/{rule}/preview`: field baru `diff` (daftar string; awalan `+`/`-`/spasi konteks 3 baris/`@` penanda blok) dan `truncated`. Field lama tetap (`changes` = 20 baris pertama, `lines_changed` = total baris +/-, `preview_hash`, `size_old`, `size_new`, `status`).
- Batas keras: 4000 baris, 128 KB UTF-8, 2000 karakter per baris (dipotong dengan penanda `[…dipotong]`). Melewati salah satunya = `truncated: true`.
- `POST .../update`: setelah cek `preview_hash` (409 `preview_changed` tak berubah), diff dihitung ulang; terpotong = 413 `diff_too_large` (tanpa tulis, tanpa audit). Apply tetap wajib `confirm:true` + `preview_hash`.
- `preview_hash` tetap hash isi kandidat; tidak bergantung bentuk diff.
- Teks diff = data tidak dipercaya: sudah lolos `_check_text` (tanpa karakter kontrol/Cf, tanpa URL/blok kode); UI wajib merender sebagai teks.
- Tanpa rute baru, tanpa migrasi DB, allowlist `remote_access` tak berubah, hash kontrak route inventory tak berubah (respons `dict`).
- Test: `FullDiffTests` di `test_prompt_rules.py` (tanpa jaringan).
