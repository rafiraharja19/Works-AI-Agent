# Fase 31.9f (PR-B, backend 🔒): updater dan Aturan Prompt

Pasangan PR-A (UI, #933, [status](fase-31-9b-31-9f.md)). Temuan: S5 (backend), R1, R2, R3, R5 (backend), R8. Cabang `fase-31-9f-backend-updater`.

## Selesai
- S5: penolakan penjaga injeksi mengembalikan `detail: [{label, line}]` (label pola + nomor baris upstream, maks 20; tanpa teks upstream) pada `GET .../preview` dan `POST .../update`. Kontrak sama dipakai UI PR-A.
- R1: `SEMVER` dan `_read_version` hanya digit ASCII (`[0-9]`), bukan `\d` Unicode.
- R3: `_clean_output` membuang kategori Cc dan Cf (kecuali `\n`, `\t`).
- R2: `update` dan `update-all` ditolak 409 `busy` selama proses `kind="agent"` aktif (keputusan pemilik: tolak, bukan peringatan).
- R5: `?refresh=1` pada `versions`/`version` (agen dan aturan prompt) melewati cache, maks sekali per 60 dtk per sumber (monotonic); lebih cepat = cache dipakai.
- R8: `_line_diff` melewati dua baris header menurut posisi; baris isi berawalan `++`/`--` tidak lagi hilang (bidang `changes` dipertahankan).
- `services/agent/docs/api-endpoints.md` diperbarui (`refresh`, `detail`, `busy`).

## Verifikasi
- Test baru: `HardeningTests` di `test_external_agents_update.py` dan `test_prompt_rules.py`.
- `run_offline_tests.py` penuh dan `ci-ok`: lihat PR.

## Sisa
- Baris Fase 31 di `docs/PLAN.md`: diisi setelah PR-A (#933) merge, agar tak konflik.
