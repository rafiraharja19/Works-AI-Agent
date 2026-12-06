# CI keamanan (gitleaks + audit dependency)
- Status: selesai (sebelumnya: menunggu pemilik (merge); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-30 (sesi worktree fix-ci-keamanan, Sonnet 5.5)
- Branch / worktree: fix-ci-keamanan di D:\VSCode\Works-AI-Agent\.claude\worktrees\fix-ci-keamanan-269e02
- Langkah terakhir selesai: allowlist dipasang; run pull_request 46376517135 HIJAU (gitleaks: no leaks found, 1886 commit; audit selesai)
- Langkah berikutnya: pemilik merge PR #806 (CI hijau); setelah itu workflow_dispatch bisa dipicu
- Menunggu: izin merge pemilik
- Rencana disetujui: docs/design/rencana-ci-keamanan.md
- Aturan khusus alur: temuan gitleaks jangan masuk .gitleaksignore / tulis ulang riwayat tanpa persetujuan pemilik; temuan audit hanya dilaporkan

## Catatan
- gitleaks v8.30.1, zip windows_x64, SHA-256 dipin di workflow (diambil dari gitleaks_8.30.1_checksums.txt rilis resmi).
- pip-audit 2.10.1 dipin; dijalankan `--no-deps --disable-pip` (lock sudah ber-hash).
- Belum diuji lokal: gitleaks, actionlint, pip-audit tidak terpasang. Hanya parse YAML.

## Hasil run (pull_request, 2026-11-30, runner lokal)
workflow_dispatch tidak dipicu: workflow belum ada di `main`, GitHub hanya mengizinkannya setelah merge. Run 46374412540 dibatalkan oleh concurrency (push berikutnya).

### gitleaks: GAGAL (exit 1)
1884 commit dipindai, 61 temuan (36 detik). Nilai secret tidak dicetak (`--redact`). Tabel di bawah = aturan, berkas, baris, commit (8 hex) dari log run 46374704368. Tidak ada `.gitleaksignore`, riwayat tidak diubah.

Dugaan: hampir semua adalah fixture tes pengujian redaksi/penyamaran secret (nama berkas `test_*`), kemungkinan besar false positive. Belum diverifikasi nilainya, sebab itu bukan wewenang sesi ini. Tiga lokasi BUKAN berkas tes dan perlu dilihat pemilik lebih dulu:
- `docs/status/komparasi/bukti/22-2r/hasil.json` (generic-api-key, commit 982bf798)
- `docs/design/audit-backend-data.md` (generic-api-key, commit e20ffd7a)
- `services/agent/scripts/manual/audit_backend_verify_secrets_extraction.py` (generic-api-key, commit e20ffd7a)

Keputusan yang diminta dari pemilik: (a) konfirmasi tiga lokasi di atas bukan kunci asli (bila asli: rotasi dulu), (b) cara menyaring false positive tes, mis. `.gitleaks.toml` dengan allowlist path `test_*`/`*.test.tsx` (aturan tetap aktif di luar tes) atau `.gitleaksignore` per fingerprint. Tanpa itu gitleaks tetap merah di `main`.

| Aturan | Berkas | Baris | Commit |
|---|---|---|---|
| gcp-api-key | `apps/desktop/test/25d-5a-google-settings-interaksi.mjs` | 44 | 2150d234 |
| gcp-api-key | `apps/ui/src/components/settings/google-section.test.tsx` | 59 | 2150d234 |
| gcp-api-key | `services/agent/test_catalog_import.py` | 94 | 323bc041 |
| gcp-api-key | `services/agent/test_google_drive_25d5.py` | 34 | 89a451d6 |
| gcp-api-key | `services/agent/test_google_settings.py` | 32 | 2150d234 |
| gcp-api-key | `services/agent/test_google_settings.py` | 33 | 2150d234 |
| gcp-api-key | `services/agent/test_search_memory.py` | 204 | 96f19bef |
| gcp-api-key | `services/agent/test_search_memory.py` | 249 | 96f19bef |
| gcp-api-key | `services/agent/test_skill_authoring.py` | 130 | e7c46dd4 |
| gcp-api-key | `services/agent/test_skill_secrets.py` | 95 | 223a1b6a |
| gcp-api-key | `services/agent/test_skill_tools.py` | 174 | b91af948 |
| gcp-api-key | `services/agent/test_skill_tools.py` | 97 | b91af948 |
| gcp-api-key | `services/agent/test_skills.py` | 113 | b91af948 |
| gcp-api-key | `services/agent/test_skills.py` | 118 | 85d64081 |
| gcp-api-key | `services/agent/test_skills.py` | 166 | b91af948 |
| generic-api-key | `apps/ui/src/components/settings/keys-section.test.tsx` | 284 | 4dad7b47 |
| generic-api-key | `apps/ui/src/components/settings/webhooks-card.test.tsx` | 25 | 1da1fb01 |
| generic-api-key | `docs/design/audit-backend-data.md` | 1225 | e20ffd7a |
| generic-api-key | `docs/status/komparasi/bukti/22-2r/hasil.json` | 214 | 982bf798 |
| generic-api-key | `docs/status/komparasi/bukti/22-2r/hasil.json` | 522 | 982bf798 |
| generic-api-key | `services/agent/scripts/manual/audit_backend_verify_secrets_extraction.py` | 26 | e20ffd7a |
| generic-api-key | `services/agent/test_activity_api.py` | 54 | c54e7ede |
| generic-api-key | `services/agent/test_agent_runs.py` | 18 | b40fdce3 |
| generic-api-key | `services/agent/test_auto_approve.py` | 164 | 35899e17 |
| generic-api-key | `services/agent/test_background.py` | 332 | db702464 |
| generic-api-key | `services/agent/test_browser_personal.py` | 24 | cc141481 |
| generic-api-key | `services/agent/test_coding_agent.py` | 140 | 539264d3 |
| generic-api-key | `services/agent/test_db_recovery.py` | 46 | 46f87bc6 |
| generic-api-key | `services/agent/test_execute_code.py` | 20 | 459bbb6f |
| generic-api-key | `services/agent/test_external_agents.py` | 184 | fb541a04 |
| generic-api-key | `services/agent/test_external_agents.py` | 90 | fb541a04 |
| generic-api-key | `services/agent/test_google_settings.py` | 234 | 2150d234 |
| generic-api-key | `services/agent/test_key_pool.py` | 383 | 4dad7b47 |
| generic-api-key | `services/agent/test_learn.py` | 71 | 3dfa5595 |
| generic-api-key | `services/agent/test_learning.py` | 98 | cf8fad0c |
| generic-api-key | `services/agent/test_logging_privacy.py` | 38 | 18e18995 |
| generic-api-key | `services/agent/test_mcp_import.py` | 48 | 7ed49d03 |
| generic-api-key | `services/agent/test_mcp_secrets.py` | 165 | c1f69330 |
| generic-api-key | `services/agent/test_mcp_serve.py` | 16 | 0b42e635 |
| generic-api-key | `services/agent/test_pdf_isolation.py` | 34 | 18e18995 |
| generic-api-key | `services/agent/test_process_manager.py` | 179 | 539264d3 |
| generic-api-key | `services/agent/test_process_manager.py` | 179 | d3426206 |
| generic-api-key | `services/agent/test_redaction_gaps.py` | 12 | 5ac57b07 |
| generic-api-key | `services/agent/test_run_status.py` | 100 | 8569f295 |
| generic-api-key | `services/agent/test_run_status.py` | 73 | 8569f295 |
| generic-api-key | `services/agent/test_search_memory.py` | 121 | 5770f9d5 |
| generic-api-key | `services/agent/test_secret_patterns.py` | 113 | b1dc4682 |
| generic-api-key | `services/agent/test_secret_patterns.py` | 24 | b1dc4682 |
| generic-api-key | `services/agent/test_secret_patterns.py` | 39 | 52b43e8c |
| generic-api-key | `services/agent/test_secret_redaction.py` | 146 | 0264409c |
| generic-api-key | `services/agent/test_secret_redaction.py` | 147 | 0264409c |
| generic-api-key | `services/agent/test_secret_redaction.py` | 40 | 18e18995 |
| generic-api-key | `services/agent/test_secret_store.py` | 22 | 4f41f5ec |
| generic-api-key | `services/agent/test_session_search.py` | 80 | 679c9d9f |
| generic-api-key | `services/agent/test_shell_output.py` | 110 | 2db0330b |
| generic-api-key | `services/agent/test_skill_secrets.py` | 24 | 223a1b6a |
| generic-api-key | `services/agent/test_static_scan.py` | 142 | 061b22ae |
| generic-api-key | `services/agent/test_supervisor_recover_21_6_4.py` | 71 | 5b8626d9 |
| jwt | `services/agent/test_secret_redaction.py` | 24 | 18e18995 |
| private-key | `services/agent/test_redaction_gaps.py` | 30 | 5ac57b07 |
| stripe-access-token | `services/agent/test_secret_patterns.py` | 39 | b1dc4682 |

### audit (non-blocking, run tetap hijau)
Langkah `pip-audit` berakhir exit 1 dan `npm audit` exit 0 tetapi tercatat "success" karena `continue-on-error`; ringkasan lengkap ada di step summary run.
- npm audit (`--audit-level=high`): 18 kerentanan (4 low, 14 moderate), tidak ada high/critical. Paket: katex (via rehype-katex, remark-math), minimatch (via electron-builder, typescript-eslint), postcss-selector-parser (via @tailwindcss/typography). Perbaikan otomatis = perubahan breaking, tidak dikerjakan.
- pip-audit (`requirements.lock`): 71 kerentanan di 7 paket: pillow 12.3.0 (42), pypdf 6.19.0 (18), pyasn1 0.6.4 (4), soupsieve 2.10 (3), certifi 2026.7.22 (2), svglib 2.3.0 (1), opentelemetry-api 1.45.1 (1). Versi tidak dinaikkan di PR ini.

### Catatan teknis
- Profil PowerShell runner lokal mencetak galat PSReadLine (`The handle is invalid`) di tiap langkah; tidak memengaruhi hasil.

## Keputusan pemilik (2026-11-30, via sesi pengecekan CI/CD)
- `.gitleaks.toml`: `useDefault = true` + allowlist path hanya untuk berkas tes (`services/agent/test_[^/]*\.py`, `.*\.test\.tsx`, `apps/desktop/test/.*`), alasan: fixture pengujian redaksi secret. Aturan tetap aktif di luar path itu.
- `.gitleaksignore`: 4 fingerprint (hasil.json baris 214 dan 522, audit-backend-data.md:1225, audit_backend_verify_secrets_extraction.py:26). Pemilik memeriksa: sampel palsu / teks "API keys".

## Hasil run setelah allowlist (46376517135)
gitleaks: sukses, 1886 commit dipindai, no leaks found. audit: sukses (non-blocking), temuan audit tidak berubah dari bagian di atas. Tidak ada temuan di luar path tes, jadi tidak ada allowlist tambahan.
