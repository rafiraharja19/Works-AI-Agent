# Fase 26b.2: smart approval memakai Gemini Decision `choice` 🔒
- Status: **berjalan (PR ke `main`, menunggu CI hijau dan izin merge)**
- Diperbarui: 2026-12-08 WIB (Works Backend, item papan 57)
- Branch / worktree: `fase-26b-2-smart-approval` di `D:\Works-AI-Agent\fase-26b-2-smart-approval`
- Langkah terakhir selesai: implementasi penilaian risiko `choice` `low`/`medium`/`high` lewat peran `decide`, preset ambang Strict/Normal/Relaxed, pemilihan Judge (`fast`/`decision`), redaksi rahasia, perlindungan injeksi, uji offline, dan pembaruan dokumen
- Langkah berikutnya: pantau `ci-ok` hijau, lalu menunggu merge (izin pemilik) dan uji live pemilik; paralel dengan 26b.3, lanjut 26b.9
- Menunggu: `ci-ok` hijau dan izin merge pemilik
- Rencana disetujui: `docs/design/rencana-fase-26b.md` (§3, §4 irisan 26b.2, §5), `docs/ARCHITECTURE.md` ADR §14
- Aturan khusus alur: berhenti di PR. Jangan sentuh gateway kanal, `untrusted.py`, `tools_connect.py`, `routers/admin.py`, `apps/ui`. Urutan `approval_policy` tidak berubah.

## Perubahan

| Berkas | Ringkasan |
|---|---|
| `services/agent/smart_approval.py` | Tambah jalur Gemini Decision `choice` (`low`/`medium`/`high`) lewat peran `decide` (`provider_router.decide_models` + `adapter_for_model`). `low` diterima hanya bila `confidence >= ambang` preset (`strict` 0,95 / `normal` 0,85 / `relaxed` 0,75); selain itu atau galat apa pun (`DecisionBlocked`, kuota 429, jaringan, jawaban tak sah) = `high` tanpa fallback ke `light`. Teks untrusted hanya masuk `input` (tidak pernah `instructions`/`criteria`), diredaksi lewat `secret_redaction.redact_secrets` sebelum dikirim (berlaku untuk jalur `decision` dan `light`), dan pola `injection_scan.injection_lines` ditolak fail-closed. Bila Judge = `decision` tetapi peran `decide` kosong, jatuh ke jalur `light` lama. |
| `services/agent/approval_policy.py` | Tambah pengaturan `smart_approval_judge` (`fast` bawaan / `decision`) dan `smart_approval_strictness` (`strict` / `normal` bawaan / `relaxed`) di `app_settings` (`get_settings`/`update_settings`, tanpa migrasi DB); menolak angka bebas. Urutan `restrictions()`/`evaluate()` tidak diubah. |
| `services/agent/routers/approvals.py` | Ekspos `smart_approval_judge` dan `smart_approval_strictness` (validasi `Literal`, tolak angka bebas 422) pada `PUT /api/approval-policy/settings` dan `GET /api/approval-policy`. |
| `services/agent/test_smart_approval.py`, `services/agent/test_approval_policy.py` | Tambah uji offline dengan SDK asli + `httpx2.MockTransport` dan SQLite `:memory:`: default Judge `fast`, `choice` `low` dengan `confidence >= ambang` + pencatatan `usage_calls` (`output_tokens=0`), batas preset 0,95/0,85/0,75 dan penolakan angka bebas, galat/400 safety/429/malformed jadi `high` tanpa fallback ke `light`, peran `decide` kosong memakai jalur `light`, injeksi di argumen tidak menurunkan risiko dan untrusted hanya di `input`, redaksi rahasia, serta urutan `approval_policy` tak berubah. |
| `services/agent/docs/code-map.md`, `api-endpoints.md`, `tools-and-permissions.md`, `docs/PLAN.md` | Sinkronisasi kontrak modul, endpoint pengaturan persetujuan, dan baris Fase 26b. |

## Catatan keputusan
- Pengaturan Judge (`smart_approval_judge`: `fast` | `decision`, bawaan `fast`) dan Strictness (`smart_approval_strictness`: `strict` | `normal` | `relaxed`, bawaan `normal`) disimpan di tabel `app_settings` tanpa migrasi DB.
- UI Settings (`apps/ui`) tidak disentuh pada irisan ini (di luar target 26b.2 backend).
- Uji live pemilik terhadap API Gemini nyata tidak dijalankan di irisan ini.

## Hasil verifikasi offline
- Suite penuh `run_offline_tests.py`: shard 1/2 (`modul=194, test=2749, skip=9`) + shard 2/2 (`modul=193, test=2924, skip=3`) = **5.673 uji, 0 gagal, 0 galat, 0 koneksi non-loopback**.
- Terarah: `test_smart_approval` (20 uji), `test_approval_policy` (26 uji), `test_decide` (6 uji), `test_auto_mode` (18 uji), `test_docs_sync` (4 uji), `test_route_inventory` (3 uji), `test_repo_hygiene` (9 uji), `test_work_folder_permissions_3_2` (26 uji) — semua 0 gagal.
