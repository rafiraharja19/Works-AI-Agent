# Status: Perbaikan Rekomendasi Audit Pasca-25d (`fix-25d-rec`, REC-1 sampai REC-4)

- Status: selesai (sebelumnya: **siap PR (menunggu CI `ci-ok` dan merge pemilik)**; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-12-01 (worker Orca Works Backend, Antigravity)
- Branch / worktree: `fix-25d-rec` di `D:\Works-AI-Agent\fix-25d-rec`
- Rujukan: `docs/status/audit-fase-25d-pasca.md` (REC-1 sampai REC-4), persetujuan pemilik 2026-12-01 (item 48).

## Perubahan
1. **REC-1 (`docs/releases/1.12.3.md`):** diselaraskan dengan keadaan `main` tanpa mengubah nomor versi — Google Picker kembali ke browser sistem lewat halaman loopback sekali pakai (ADR §10 D-1 b1; modal 25d.5b dilepas), CSP Picker dipersempit tanpa wildcard `*.google.com` (R-1), perbaikan pengiriman berkas Picker ke composer, pemetaan galat Gemini & Finish Setup `Add models` (#814), serta konfirmasi uji live pemilik 2026-12-01.
2. **REC-2 (`docs/PLAN.md`):** dua baris duplikat Fase `25d` digabung menjadi satu baris utuh dengan mempertahankan seluruh tautan status; nomor rilis Fase `25b` tetap `1.12.4`.
3. **REC-3 (`services/agent/provider_admin.py`, `services/agent/test_provider_key_errors.py`):** saat `quick_add` preset bawaan `gemini` menerima `api_key` dan baris `gemini` sudah memiliki `api_key_ref` non-default (mis. `secret:gemini_k_custom`), `api_key_ref` disetel ke ref bawaan (`env:GEMINI_API_KEY`) agar cocok dengan rahasia `gemini_api_key` yang baru ditulis (bila `api_key is None`, ref lama tetap dipertahankan). Ditambahkan tes regresi `test_quick_add_builtin_gemini_overrides_custom_secret_ref_when_api_key_given` terhadap server palsu `127.0.0.1` tanpa panggilan keluar.
4. **REC-4 (`docs/status/fix-picker-drive-modal.md`, `docs/status/fix-provider-key-ditolak.md`, `docs/design/works-design.md`):** status kedua berkas diubah ke `selesai (merge ke main)`, angka uji baris `fix-picker-drive-modal` di Lampiran A §11 diselaraskan (`91/91 desktop`, skrip `25d-5b-picker-modal.mjs` dihapus), dan baris ringkasan `fix-25d-rec` ditambahkan.

## Hasil tes
- Backend (`run_offline_tests.py -k`, `NO_PROXY=127.0.0.1,localhost`): **46/46 lulus, 0 gagal, 0 koneksi non-loopback diblokir** (`test_provider_key_errors` 7/7 termasuk regresi REC-3, `test_settings_api` 28/28, `test_docs_sync` 4/4, `test_logging_privacy` 7/7).
- UI: `npm run typecheck -w @works/ui` lulus (0 galat); `npm run lint -w @works/ui` lulus (0 galat, 57 peringatan lama `react-refresh`).
