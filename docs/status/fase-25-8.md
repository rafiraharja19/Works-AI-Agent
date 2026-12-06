# 25.8 UI katalog accordion dan progress bar (asal 22.2-g)
- Status: selesai (sebelumnya: implementasi, tes lokal, dan uji Electron nyata selesai; siap commit, push, dan buka PR; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-26 (worker Antigravity, Gemini 4 Neon Medium)
- Branch / worktree: fase-25-8-ui-katalog-ollama di D:\Works-AI-Agent\fase-25-8-ui-katalog-ollama
- Langkah terakhir selesai: implementasi `local-model-catalog.tsx`, integrasi di `provider-quick-add.tsx` dan `providers-section.tsx`, klien SSE `settings-api.ts` + `describe-error.ts`, varian `info` di `Badge` (`kit.tsx`) & slot detail di `ConfirmDialog`, IPC desktop `local-app:open-lm-studio` (`path-ipc.mjs`, `main.mjs`, `preload.cjs`, `api.ts`, `open-path.test.mjs`), pembaruan `works-design.md` Lampiran A §11, Vitest (`local-model-catalog.test.tsx`, `provider-quick-add.test.tsx`, `models-keys-pane.test.tsx`, `primary-buttons.test.ts`, `design-tokens.test.ts`, seluruh folder `settings`), `test_docs_sync` (4/4), unit test desktop (84/84), serta uji interaksi Electron nyata dengan Ollama nyata (20/20 lulus, light & dark, 720/1280/1920, unduh `nomic-embed-text:v1.5` sampai terpasang & terdaftar; bukti di `docs/status/komparasi/bukti/fase-25-8/`).
- Langkah berikutnya: merge `origin/main` bila ada pembaruan, commit (`RAFI RAHARJA`), cek `gh run list --status in_progress`, push cabang, buka PR, pantau `ci-ok`, lalu `worker_done` (tanpa merge).
- Menunggu: CI `ci-ok` dan izin merge pemilik setelah PR dibuka.

## Catatan & Audit
- **Security review IPC `local-app:open-lm-studio` (KL-4):**
  - `apps/desktop/src/main.mjs`: dilindungi `assertTrusted(event)`; handler menerima `(event)` saja sehingga argumen apa pun dari renderer diabaikan.
  - `apps/desktop/src/preload.cjs`: `openLmStudio: () => ipcRenderer.invoke("local-app:open-lm-studio")` tidak meneruskan argumen.
  - `apps/desktop/src/path-ipc.mjs`: `findLmStudioExe` memvalidasi `LOCALAPPDATA` (absolut, bukan UNC, tanpa NUL) dan hanya mengecek jalur tetap `%LOCALAPPDATA%\Programs\LM Studio\LM Studio.exe` dan `%LOCALAPPDATA%\LM-Studio\LM Studio.exe` via `statSync().isFile()`, lalu memanggil `shell.openPath(exe)`. Tidak ada tool agent dan tombol disembunyikan di halaman remote atau bila LM Studio tidak terpasang.
  - Tautan langsung ke halaman model LM Studio tidak ditambahkan karena skema URI resminya tidak terverifikasi.
- **Pertanyaan terbuka:** tidak ada. Semua keadaan mengikuti mockup 22.2-f0 yang disetujui pemilik 2026-11-24; huruf drive tidak ditampilkan di footer/dialog karena backend 25.5 sengaja tidak mengirim path lokal.
- **Bukti Electron:** `docs/status/komparasi/bukti/fase-25-8/` (`hasil.json` + 12 tangkapan layar light & dark, 720/1280/1920).
