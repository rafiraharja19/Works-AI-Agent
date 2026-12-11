# 25c.6 Background tasks (UI + rute backend kecil)

- Status: selesai (sebelumnya: implementasi, tes lokal, dan uji Electron nyata selesai (18/18 lulus); siap commit, push, dan buka PR; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-27 (worker Antigravity, Gemini 4 Neon Medium — Works UI + rute backend kecil)
- Branch / worktree: `fase-25c-6-background-tasks` di `D:\Works-AI-Agent\fase-25c-6-background-tasks`
- Langkah terakhir selesai:
  - **Audit mini**: memastikan proses `run_shell background=true` (`kind="shell"`) hidup di memori `services/agent/process_manager.py` dengan `ProcInfo.conversation_id` dari `run_context.current().conversation_id`; memilih menambah dua rute kecil di `services/agent/routers/background.py` (membiarkan `GET /api/background` dan `routers/activity.py` tetap kompatibel penuh).
  - **Backend (`services/agent/routers/background.py`, `docs/api-endpoints.md`, `test_route_inventory.py`, `test_background_processes_api.py`)**:
    - `GET /api/background/processes?conversation_id=<id>`: hanya mengembalikan proses `kind == "shell"` milik `conversation_id` tersebut; `command` disensor rahasia lewat `secret_redaction`.
    - `POST /api/background/processes/{process_id}/stop` (body `{conversation_id}`, `extra="forbid"`): menolak `404 not_found` bila id tidak ada, bukan `kind == "shell"`, atau bukan milik `conversation_id`; bila sah, memanggil `process_manager.stop(info)`.
    - Pembaruan `services/agent/docs/api-endpoints.md` dan `services/agent/test_route_inventory.py` (`EXPECTED_OPERATIONS` + `EXPECTED_CONTRACT_SHA256`), lolos `test_docs_sync` dan `test_route_inventory` serta 3 tes baru di `test_background_processes_api.py` (10/10 OK).
  - **UI (`files-card.tsx`, `background-tasks-card.tsx`, `lib/bg-command.ts`, `routes/chat.tsx`, `session-cards-5e.test.tsx`, `works-design.md`)**:
    - Menghapus bagian `"Processing"` (`inProgress`) dari `FilesCard` sehingga pesan bot yang sedang streaming tidak lagi tampil di `Files`.
    - Memperbarui `BackgroundTasksCard` untuk menampilkan proses `process_manager` yang berjalan milik `conversation_id` aktif (spinner `Loader2`, perintah monospace, waktu jalan `tabular-nums`, tombol `Button` `secondary`/`sm` `"Stop"`), menyegarkan saat `pending` berubah, dan menghilangkan proses saat selesai; tanpa perubahan skema DB.
    - Menambah Vitest `formatProcessDuration`, `BackgroundTasksCard` (tampil saat berjalan, klik `Stop` mengirim `conversation_id`, hilang saat selesai), dan `FilesCard` (bebas `"Processing"` saat streaming); mencatat keputusan di `docs/design/works-design.md` Lampiran A §11.
  - **Uji Electron nyata (`apps/desktop/test/25c-6-background-tasks-interaksi.mjs`)**: 18/18 cek lulus di `light`, `dark`, `tasku-light`, ukuran `1280x800`, `720x800`, `720x600`, `0` horizontal scroll, `0` console error, endpoint backend nyata 200/404, dan interaksi klik `Stop` menghilangkan kartu `Background tasks`; bukti di `docs/status/komparasi/bukti/fase-25c-6/`.
- Langkah berikutnya: `git diff main...HEAD --stat`, commit (`RAFI RAHARJA`), push cabang, buka PR, pantau `ci-ok`, lalu `worker_done` (tanpa merge).
- Menunggu: izin merge pemilik setelah PR terbuka dan `ci-ok` hijau.
