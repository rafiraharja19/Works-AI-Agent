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

## Kode dari proyek open source lain

Belum ada kode yang disalin dari Hermes Agent atau OpenClaw. Keduanya berlisensi MIT, sehingga salinan wajib mencantumkan
copyright dan teks lisensinya (letakkan teks MIT di `THIRD_PARTY_NOTICES.md` bila nanti ada salinan pertama). Tambahkan satu baris
per salinan memakai format berikut:

| Tujuan di Works | Sumber (repo dan path) | Commit | Lisensi dan copyright holder |
|---|---|---|---|
| _(belum ada)_ | `nousresearch/hermes-agent` atau `openclaw/openclaw` | _hash_ | MIT; Nous Research (2025) atau OpenClaw Foundation (2026) |
| Teks Coding rules (22.3-b): `services/agent/catalog/coding_rules.json`, level lite/full/ultra | `DietrichGebert/ponytail`, `skills/ponytail/SKILL.md` | `96608e078b2d` | MIT; Copyright (c) 2026 DietrichGebert (teks lengkap di `THIRD_PARTY_NOTICES.md`) |
| Teks gaya Terse (22.3-c): `services/agent/catalog/terse_style.json` | `JuliusBrussee/caveman`, `skills/caveman/SKILL.md` | `9b243662ff98` (identik dengan `2e068f735253`, diperiksa 2026-11-20) | Apache-2.0; Copyright 2026 Julius Brussee (`NOTICE`, `docs/licenses/Apache-2.0-caveman.txt`); perubahan dicatat di `NOTICE` |
| Snapshot katalog model (25.4): `services/agent/catalog/models_dev.json.gz` (dipangkas ke harga/kapabilitas dan dikompres gzip) | `sst/models.dev` (`https://models.dev/api.json`) | `c2b10ec21b6a` (`2026-11-25T18:44:52Z`; raw sha256 `0e9a324d88b3`) | MIT; Copyright (c) 2025 models.dev (teks lengkap di `THIRD_PARTY_NOTICES.md`) |
| Klasifikasi galat Claude Code (37.2): `classify_error` di `services/agent/cli_engine/claude.py`, diport ke Python | `stablyai/orca`, `src/main/claude/structured/journal/claude-auth-error-classification.ts` | `89eeb2ef8f54` | MIT; Copyright (c) 2026 Lovecast Inc. (teks lengkap di `THIRD_PARTY_NOTICES.md`) |

Nama dan merek proyek tersebut tidak ikut berlisensi. Lisensi dependensi pihak ketiga mereka diperiksa terpisah.

## Rebranding

Setelah disalin, semua nama TasKU / TasKU Buddy diganti menjadi Works (identifier, env var `TASKU_*` → `WORKS_*`,
teks UI, nama di prompt AI, kelas CSS, kunci penyimpanan, dokumen, dan test). Hash dan jumlah karakter prompt yang
dikunci di `services/agent/evaluation/prompt_target.json` ikut diperbarui karena teks prompt berubah.
Persona prompt (asisten produktivitas mahasiswa) belum diganti; itu dikerjakan di Fase 2.

Pengecualian yang sengaja masih menyebut TasKU: file ini, `docs/history`, dan `docs/reference/`.
Pemeriksaan:

```bash
git grep -n "tasku\|Tasku\|TASKU\|TasKU" -- . ':!docs/PROVENANCE.md' ':!docs/history' ':!docs/reference'
```

## neonize dan whatsmeow (19.9, komponen opsional, tidak dibundel)
* `neonize` 0.5.2 (krypton-byte/neonize): Apache-2.0. Dipasang pemilik ke folder data lewat Settings > Remote > WhatsApp; tidak ada kodenya di repo ini.
* `whatsmeow` (tulir/whatsmeow): MPL-2.0, terkandung sebagai pustaka bersama (DLL) di dalam wheel neonize; tidak dimodifikasi dan tidak didistribusikan oleh Works.

## Orca (pola tampilan, 2026-12-23)
* Sumber: [stablyai/orca](https://github.com/stablyai/orca), commit `08382c42`, lisensi MIT.
* Yang diambil: nilai warna dan urutan kontras (sidebar, kanvas, teks, garis) serta susunan halaman Settings (judul halaman, judul kelompok di luar kartu). Aturannya ditulis ulang di `docs/design/works-design.md` §2–§4; tidak ada berkas kode Orca yang disalin oleh keputusan ini.

## Geist (font antarmuka)
* `@fontsource-variable/geist` 5.3.1, lisensi OFL-1.1 (`node_modules/@fontsource-variable/geist/LICENSE`).
* "Copyright 2024 The Geist Project Authors (https://github.com/vercel/geist-font)".

## Logo di kartu Popular MCPs (38.3)

Kartu memakai `github.svg`, `google.svg`, dan `git.svg` yang sudah ada; sumber dan izinnya tercatat di
`apps/ui/src/assets/logos/PROVENANCE.md`. Context7 dan Fetch memakai monogram. Tidak ada aset baru.
