# 14b 7.10 Sitasi (5B)

- Nama sesi: `p7-10-sitasi`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p7-10-sitasi`
- Batch: 5B (lajur E5)
- PR: [#391](https://github.com/rafiraharja19/Works-AI-Agent/pull/391)

## Brief

Kerjakan sub-phase **7.10 Sitasi** di `apps/ui`.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §7.10 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-gelombang-5-pasca-audit.md` (keputusan G5-0 sampai G5-11) dan "Aturan brief UI" di `docs/design/rencana-gelombang-4-pasca-audit.md`;
- `docs/design/apple-design.md`;
- lembar spesifikasi `.cite` dan kartu Sources (cari dengan `node scripts/mockup-spec.mjs`). Salin CSS dan markup kunci ke Status PR. Render acuan: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section <seksi> --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`.

**Berkas:** renderer markdown jawaban (komponen sitasi), kartu Sources di rail (dari 6.5), `i18n.tsx` bila perlu, tes unit, skrip Electron (tambah langkah di `apps/desktop/test/chat-16-lanjut-interaksi.mjs` atau skrip baru `p7-10-sitasi-interaksi.mjs`).

**Logika (acuan §7.10):**
- `.cite`: min-width 16px, tinggi 16px, padding 0 4px, radius 4, `--surface-1`, 10.5px, vertical-align 2px; hover dan `.hl` memakai warna accent.
- Klik sitasi N: buka rail bila tertutup, buka kartu Sources, gulir ke sumber N, beri `.hl` selama 1.5 detik.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka. Catatan: `legacy-scripts > test-prism-language-map.mjs` gagal di worktree karena modul Prism tidak terpasang di sana; lulus di CI. Laporkan saja, jangan diubah.
- Electron: klik sitasi dengan rail tertutup dan terbuka, gulir ke sumber N, sorotan hilang setelah 1.5 detik; terang + gelap, 1280 dan 1712. Screenshot di `docs/status/uji-14b/p7-10/`, berdampingan dengan mockup.

**Selesai bila:** tes hijau, uji Electron lulus, screenshot gerbang lengkap.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keadaan atau nilai visual yang tidak diatur mockup;
- butuh migrasi;
- lebih dari 6 berkas.

**Aturan:**
- DB nyata tidak disentuh. `WORKS_DATA_DIR` sementara + `seed_ui_audit.py` (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`).
- Maksimal 1 Electron dari sesi ini (batas total 3).
- Jangan melonggarkan tes. Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, path screenshot gerbang, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Mockup menang bila berbeda dengan `apple-design.md`; catat bedanya di Status PR. Nilai tanpa token memakai token terdekat. Berat huruf 500 diizinkan (G5-5).
- Lapor: nomor PR, ringkasan, beda tersisa, atau titik berhenti.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gelombang 5. Batch 5A selesai. Batch 5B lajur E5: sesi ini 7.10, lalu 7.11 isi side chat. Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-10 — merge
PR 391 merge (1fce510e). CI hijau. Uji dan beda tersisa: lihat bagian Status PR dan tabel sub-phase di `docs/status/perbaikan-pasca-audit-14b.md`.
