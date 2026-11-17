# Status Fase 14c (1.11.0)

Sumber pelaksanaan: [rencana-fase-22.md](../design/rencana-fase-22.md) §5 "14c" dan §4 urutan.

| Irisan | Status | Cabang / PR |
|---|---|---|
| 14c-0 mockup steer | Selesai (PR 664) | — |
| 14c-1 AS-40 Stop membunuh proses | Selesai: PR 669 merge (izin pemilik). Test backend + vitest activity (62) + Electron terang/gelap 1280 lulus (ping mati 0,8 dtk) | claude/fase-14c-1-stop-proses-a5f0eb / PR 669 |
| 14c-9 baris aksi jawaban terakhir hanya saat hover | Selesai: PR 668 merge (izin pemilik). Prop `alwaysVisible` dihapus; vitest `chat-actions` hijau; Electron terang+gelap 720/1280/1920. Bukti: `docs/status/komparasi/bukti/14c-9/` | claude/fase-14c-9-hover-aksi-d18826 / PR 668 |
| 14c-2 AS-39 output tool mengalir | Selesai: PR 670 merge (izin pemilik). Thread pembaca per stream (`executor.py`), frame `tool_output` tiap 50 ms ≤ 8 KB (`tool_output.py`), `live_output` di kartu shell. Test: `test_tool_output` 13, vitest activity 94, Electron terang/gelap 1280 18/18 (keluaran tumbuh bertahap, Stop 0,8 dtk). Bukti: `docs/status/komparasi/bukti/14c-2/`. Catatan: run_shell dengan `secrets` tidak mengalir (disensor hanya pada hasil akhir) | claude/fase-14c-2-output-mengalir-77d7d0 / PR 670 |
| 14c-3 AS-43 biaya per tool call | Selesai: PR 671 merge (izin pemilik), CI main hijau. Skema disetujui; migrasi 0076 `usage_calls`, pencatatan per panggilan, API `/api/usage/tools` dan `/calls`, retensi min 31. UI: segmen By model/By tool di pane Usage + daftar panggilan di tooltip `.usage`. Test: `test_usage_calls` 9, vitest settings+chat-actions 276, Electron terang/gelap 720/1280/1920 48/48. Bukti: `docs/status/komparasi/bukti/14c-3/`. Catatan: `turn_no` dihitung dari jumlah pesan pengguna (cabang hasil edit bisa menggeser nomor) | claude/fase-14c-3-biaya-tool-e15fd3 / PR 671 |
| 14c-4 … 14c-8 | Belum (setelah aba-aba pemilik) | — |
