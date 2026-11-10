# 14b 7.6b Bilah goal (5A)

- Nama sesi: `p7-6b-goal-bar`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p7-6b-goal-bar`
- Batch: 5A (lajur E2)
- PR: [#379](https://github.com/rafiraharja19/Works-AI-Agent/pull/379)

## Brief

Kerjakan sub-phase **7.6b Bilah goal di atas composer** di `apps/ui`.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §7.6b dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-gelombang-5-pasca-audit.md` dan "Aturan brief UI" di `docs/design/rencana-gelombang-4-pasca-audit.md`;
- `docs/design/apple-design.md`;
- lembar spesifikasi `docs/design/mockup-14b-spec/chat-changes.md` (`.goal`, `.prog`). Salin CSS dan markup kunci ke Status PR. Render acuan: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section <seksi> --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`.

**Berkas:** `apps/ui/src/components/chat-goal-bar.tsx` (sudah ada), pemanggilnya, `i18n.tsx`, tes unit, dan langkah tambahan di `apps/desktop/test/composer-interaksi.mjs`.
- 7.6 Composer sudah merge (PR 374); lebar bilah sama dengan composer baru.
- Jangan menyentuh `question-card/` (lajur C).

**Logika (acuan §7.6b):**
- satu baris di atas composer, `margin: 0 auto 6px`, `padding: 0 10px`, flex gap 8, 12px `--text-secondary`;
- ikon `ti-target-arrow` 14px (padanan lucide yang dipakai Works), lalu "Goal: <judul goal>";
- progress `.prog` 60×3px radius 2, latar `--surface-1`, isi `--fill-success` selebar persentase langkah; teks "3 of 5 steps";
- chevron-up 13px di kanan (`margin-left: auto`) membuka detail goal yang sudah ada;
- tidak ada data baru; tampil hanya bila percakapan punya goal aktif.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka; tes unit tampil/tersembunyi.
- Electron (`composer-interaksi`): bilah tampil dengan goal aktif, tersembunyi tanpa goal, chevron membuka detail; terang + gelap, 1280 dan 1712. Screenshot di `docs/status/uji-14b/p7-6b/`, berdampingan dengan mockup `chat-changes`.

**Selesai bila:** tes hijau dan screenshot gerbang lengkap.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keadaan atau nilai visual yang tidak diatur mockup;
- butuh migrasi;
- data goal aktif (judul, langkah) tidak tersedia di UI;
- lebih dari 5 berkas.

**Aturan:**
- DB nyata tidak disentuh. `WORKS_DATA_DIR` sementara + `seed_ui_audit.py` (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`).
- Maksimal 1 Electron dari sesi ini (beberapa sesi berjalan paralel; batas total 3).
- Jangan melonggarkan tes. Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, path screenshot gerbang bila UI, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Mockup menang bila berbeda dengan `apple-design.md`; catat bedanya di Status PR. Nilai tanpa token memakai token terdekat. Berat huruf 500 diizinkan (keputusan pemilik G5-5).
- Lapor: nomor PR, ringkasan, beda tersisa, atau titik berhenti.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gelombang 5. Batch 5A (kolom chat P7): 7.1, 7.6, 7.8 sudah merge; 7.2 hampir merge. Sesi ini 7.6b, lanjutan lajur E2. Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-10 — merge
PR 379 merge (2d59c0c9). CI hijau. Uji dan beda tersisa: lihat bagian Status PR dan tabel sub-phase di `docs/status/perbaikan-pasca-audit-14b.md`.
