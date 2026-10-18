# Asal-usul salinan

Works dimulai sebagai salinan sebagian dari TasKU Buddy. File ini mencatat sumber setiap salinan agar perbaikan bug
bisa dipindahkan antar-repo. Nama `tasku-*` di file ini memang dibiarkan karena menunjuk repo sumber.

Disalin pada 2026-10-18 dengan `git archive` (isi commit, bukan working tree; perubahan yang belum di-commit tidak ikut).

| Tujuan di Works | Sumber | Branch | Commit |
|---|---|---|---|
| `services/agent/` | `tasku-buddy-backend/Backend/ai` (tanpa `evaluation/results/`) | `ai-context-refactor` | `74f998b5d7ca9866e9fadf8d76c1278a5189a59d` |
| `services/agent/docs/` | `tasku-buddy-backend/Docs` | `ai-context-refactor` | `74f998b5d7ca9866e9fadf8d76c1278a5189a59d` |
| `apps/ui/` | `tasku-buddy-frontend`: closure impor dari `src/routes/_authenticated/taskubuddy.tsx` (210 file), `src/styles.css`, `public/fonts`, `components.json`, `tsconfig.json`, `eslint.config.js`, test chat di `scripts/` | `redesign-tasku-buddy` | `d6a552a53d6191079493258046e1336b949b57f8` |
| `docs/reference/supabase-migrations/` | `tasku-buddy-database/supabase/migrations` (hanya migrasi chat, mulai 2026-09-10, plus `ai_response_feedback`) | `main` | `bbcbacc8eab6227afc473dad25962d32d0ef48b1` |

Migrasi di `docs/reference/` hanya referensi untuk menulis skema SQLite (Fase 1a); tidak diterapkan ke database mana pun.
