# Perbaikan `setup_status()` untuk pengguna hanya-provider lokal (`fix-setup-status-ollama`)
- Status: selesai (sebelumnya: berjalan; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-26 07:12 WIB (sesi Works Debugger, Gemini 4 Neon)
- Branch / worktree: fix-setup-status-ollama di D:\Works-AI-Agent\fix-setup-status-ollama
- Langkah terakhir selesai: keputusan pemilik diterima (A1 + B2 + C1); reproduksi gagal terkonfirmasi; tambalan backend (`routers/inbox.py`, `providers/errors.py`), UI (`inbox-api.ts`, `setup-banner.tsx`, `provider-quick-add.tsx`, `providers-section.tsx`), tes backend + UI, dan sinkronisasi dokumen selesai; semua uji terarah + UI lint/typecheck/375 Vitest + 5408/5409 `run_offline_tests.py` + `test_secret_store` ulang lulus.
- Langkah berikutnya: commit, push cabang `fix-setup-status-ollama`, buka PR, pantau `ci-ok`, lalu `worker_done` (jangan merge).
- Menunggu: tidak ada (segera buka PR dan pantau CI).

## Keputusan pemilik (2026-11-26, `msg_96cd449ae206`)
- **1 = A1:** provider lokal aktif (`enabled=1`), `base_url` loopback (`localhost` / `127.0.0.1` / `::1`, selain `gemini`), tanpa panggilan jaringan; provider cloud tetap wajib `has_key=True`.
- **2 = B2:** `providers_with_key` tetap hanya provider aktif berkunci; tambah field baru `ready_providers` (gabungan berkunci + lokal siap) pada respons `GET /api/setup/status` dan tipe `SetupStatus` di UI; `ready` dan `steps[id="provider"].done` bernilai `True` bila `ready_providers` tidak kosong.
- **3 = C1:** invalidasi query `["setup-status"]` di `provider-quick-add.tsx` dan `providers-section.tsx` (saat quick-add, simpan, dan hapus provider) beserta uji Vitest.

## Catatan investigasi & uji
- **Akar masalah:** `services/agent/routers/inbox.py:177-189` (`setup_status()`) hanya menghitung `item["enabled"] and item["has_key"]`. Provider lokal tanpa `api_key_ref` selalu memiliki `has_key=False`, sehingga `ready=False`, `steps[0].done=False`, dan `error_frame_code()` (`services/agent/providers/errors.py:77-85`) selalu mengembalikan `provider_unconfigured`.
- **Reproduksi sebelum tambalan:** `SetupStatusTests` gagal di `test_ready_with_local_providers_without_key_and_no_network` (`AssertionError: False is not true` pada `body["ready"]`) dan `test_error_frame_code_for_local_only_user_is_not_provider_unconfigured` (`AssertionError: 'provider_unconfigured' != 'network'`).
- **Uji sesudah tambalan:**
  - Backend terarah (`test_inbox`, `test_error_codes_l1_4`, `test_answer_error_code`, `test_docs_sync`, `test_route_inventory`): 40/40 OK.
  - Backend penuh (`run_offline_tests.py`): 5409 tes, 0 error, 8 skip, 1 gagal tabrakan lintas-worker di `test_secret_store.RealCredentialManagerTests.test_roundtrip_with_a_temporary_target` (`Works/test-unit-delete-me` tetap bersama di Credential Manager Windows); ulang terisolasi `run_offline_tests.py -k test_secret_store` lulus penuh.
  - UI: `typecheck` (0 galat), `lint` (0 galat), Vitest `src/components/pages.test.tsx` + `src/components/settings` (`--maxWorkers=2`): 40 berkas, 375/375 lulus.
- **Temuan lain (di luar lingkup, dicatat di PR):**
  - `apps/ui/src/components/settings/providers-section.tsx:150,161,169` masih menghitung jumlah "connected" dan dot hijau dari `provider.has_key`.
  - `apps/ui/src/components/settings/diagnostics-section.tsx:120` memakai `p.enabled && (p.has_key || p.base_url)` sehingga menghitung provider cloud `openai_compat` tanpa kunci sebagai siap.
  - `services/agent/test_secret_store.py:140` memakai nama target Credential Manager tetap `Works/test-unit-delete-me` yang bisa bertabrakan saat 2+ worker/runner Windows menjalankan suite secara paralel.
