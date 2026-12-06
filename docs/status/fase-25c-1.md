# 25c.1 Accordion terlipat, Edit provider, kunci Gemini AQ.

- Status: selesai (sebelumnya: implementasi, tes lokal, dan uji Electron nyata selesai; siap commit, push, dan buka PR; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-27 (worker Antigravity, Gemini 4 Neon Medium — Works UI)
- Branch / worktree: `fase-25c-1-accordion-provider-kunci` di `D:\Works-AI-Agent\fase-25c-1-accordion-provider-kunci`
- Langkah terakhir selesai:
  - No. 1 / KC-5 (accordion terlipat): menghapus pembukaan paksa (`index === 0`, `all.length <= GROUP_LIMIT`, `name === firstGroup`, buka-otomatis saat mengunduh, `i === 0`, buka-otomatis grup nonaktif) di `providers-section.tsx`, `local-model-catalog.tsx`, dan `tool-list.tsx` (mencakup Settings > Models, Get Ollama models, Subagents > New profile > Tools, dan Knowledge > Tools); menambahkan indikator progres unduhan (spinner, nama model + persen, progress bar token) di judul grup Ollama saat grup terlipat; sapuan grep `useState(true)`/`defaultOpen` di `components/settings/` bersih (0 sisa).
  - No. 11 (Edit provider): memindahkan sakelar `Enabled` ke baris paling atas `ProviderForm` di `providers-section.tsx` dan mengganti teks batas kunci tambahan dari `up to 7` menjadi `up to 49`.
  - No. 16 (kunci Gemini `AQ.`): memperbarui pola validasi Gemini di `key-import-dialog.tsx` dan `provider_admin.py` (LF) agar menerima `AIza[0-9A-Za-z_-]{35}` dan `AQ\.[A-Za-z0-9_-]{20,}` (fullmatch), serta menyelaraskan `services/agent/docs/providers.md` dan `docs/design/works-design.md` Lampiran A §11.
  - Verifikasi: `npm run typecheck -w @works/ui` (0 error), `npm run lint -w @works/ui` (0 error), Vitest target + seluruh folder `settings` & `knowledge` + `tool-list` + `design-tokens` + `primary-buttons` (semua hijau), backend `test_key_pool` (34/34 OK) & `test_docs_sync` (4/4 OK), serta uji interaksi Electron nyata `25c-1-accordion-provider-kunci-interaksi.mjs` (19/19 lulus pada terang, gelap, `tasku-light`, lebar `1280` dan `720`; bukti di `docs/status/komparasi/bukti/fase-25c-1/`).
- Langkah berikutnya: `git fetch origin && git merge origin/main`, commit (`RAFI RAHARJA`), cek `gh run list --status in_progress`, push cabang, buka PR, pantau `ci-ok`, lalu `worker_done` (tanpa merge).
- Menunggu: tidak ada (menunggu CI hijau setelah PR dibuka).
