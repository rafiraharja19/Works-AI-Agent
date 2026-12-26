# Fase 31e.2: penjaga ketergantungan melingkar (T5)

Cabang `fase-31e-2-impor`. PR menunggu CI dan persetujuan pemilik.

## Angka

| | Sebelum | Sesudah |
|---|---|---|
| Lingkaran impor terbesar (modul) | 195 | 177 |
| Pasangan impor di dalam fungsi di dalam lingkaran | 347 | 327 |

Rencana menyebut 513 untuk impor di dalam fungsi; tes ini menghitung pasangan unik (modul, target), bukan pernyataan impor.

## Yang berubah

- `services/agent/test_import_cycles.py` + `import_cycle_baseline.json`: gagal bila salah satu angka naik, atau `providers/` mengimpor `main`, `routers`, atau `chat_pipeline`. Setelah angka turun: `python test_import_cycles.py --update`.
- `providers/errors.py` tidak lagi mengimpor `routers.inbox`; `routers/inbox.py` mengisi `provider_ready`.
- Aturan 17 di `docs/contracts/agent-context.md` aktif (`now`).

## Bukti

- Tes arah gagal sebelum perbaikan (`providers.errors -> routers.inbox`), lulus sesudahnya.
- Pohon sementara: satu `import main` di dalam fungsi `secret_redaction.py` membuat tes gagal (177 -> 292); setelah dikembalikan lulus.
- `test_import_cycles` 3 tes sekitar 2,5 detik; `test_import_cycles`, `test_repo_hygiene`, `test_docs_sync` lulus; `test_inbox`, `test_answer_error_code`, `test_error_codes_l1_4`, `test_route_inventory` lulus. Suite penuh diserahkan ke CI.

## Tidak diperbaiki (perlu rancang ulang)

Impor naik dari `store/*` yang masih ada di lingkaran:

- `store.jobs` -> `bot_policy`, `team_runtime`, `push_web`
- `store.chat_data` -> `permissions`, `explain_notes`
- `store.checkpoints` -> `chat_files`; `store.maintenance` -> `folder_gate`; `store.migrate` -> `job_envelope`
- `store.rpc` -> `side_chat`; `store.search` -> `bot_memory`; `store.catalog` -> `executor`

## Catatan untuk PR paralel

PR lain yang menambah impor di dalam lingkaran akan gagal di tes ini setelah digabung dengan main.
