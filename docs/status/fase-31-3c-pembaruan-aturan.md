# Fase 31.3c — Pembaruan aman Katalog Aturan Prompt (C4) backend

Cabang `fase-31-3c-pembaruan-aturan`. Status: kode + test selesai, PR terbuka. UI menyusul di 31.4.

Keputusan pemilik (2026-12-10): A1 (unduh `SKILL.md` pada commit pinned lalu transform deterministik), B1 (override di `<WORKS_DATA_DIR>/prompt-rules/<rule>.json`), C1 (commit terakhir yang mengubah berkas, via `api.github.com`), plus `preview_hash` wajib saat apply.

- `prompt_rules.py`: sumber hardcode (`DietrichGebert/ponytail`, `JuliusBrussee/caveman`, `skills/<nama>/SKILL.md`), hanya `api.github.com` dan `raw.githubusercontent.com`, https + TLS, tanpa redirect, 64 KB, sha 40-hex; cache 1 jam / galat 5 mnt.
- `transform`: hanya struktur yang dikenal (heading, bagian khusus host dibuang persis seperti catatan `changes` katalog); selain itu `format_berubah`. Tes membuktikan fixture commit terpasang menghasilkan katalog bawaan persis.
- `validate_catalog`: skema yang sama untuk bawaan dan override; lisensi + hak cipta harus identik dengan bawaan; tanpa karakter kontrol/Cf; penjaga: URL, blok kode, markup peran, instruksi "abaikan aturan sistem", blob panjang; maks 16.000 karakter per field.
- Loader (`coding_rules`, `terse_style`): override hanya bila lolos validasi ulang (termasuk `content_hash`), jatuh ke bawaan bila rusak.
- Rute: `GET /api/prompt-rules/versions`, `GET /api/prompt-rules/{rule}/preview`, `POST .../update` (`confirm:true` + `preview_hash`), `POST .../reset` (`confirm:true`); satu-sekaligus (409 `busy`), `audit_log` (`prompt_rules:update|reset`); tidak ada di daftar putih `remote_access`.
- Batas diterima: lisensi Caveman tak ada di frontmatter upstream, jadi relisensi upstream tidak terdeteksi (lisensi disalin dari bawaan); `needs_update` bisa benar walau teks identik (commit lain mengubah berkas dengan isi sama; pratinjau menunjukkan 0 baris berubah).
- Test: `test_prompt_rules.py` (tanpa jaringan). Hash route inventory + `docs/api-endpoints.md` diperbarui. Skema DB tidak berubah.
