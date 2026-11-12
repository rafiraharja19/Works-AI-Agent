# 14b 7.5 Action row (5B)

- Nama sesi: `p7-5-action-row`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p7-5-action-row`
- Batch: 5B (lajur E3)
- PR: [#390](https://github.com/rafiraharja19/Works-AI-Agent/pull/390)

## Brief

Kerjakan sub-phase **7.5 Action row** di `apps/ui`.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §7.5 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-gelombang-5-pasca-audit.md` (keputusan G5-0 sampai G5-11) dan "Aturan brief UI" di `docs/design/rencana-gelombang-4-pasca-audit.md`;
- `docs/design/apple-design.md`;
- lembar spesifikasi seksi `side-chat` (`.acts`, `.usage`; cari dengan `node scripts/mockup-spec.mjs`). Salin CSS dan markup kunci ke Status PR. Render acuan: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section <seksi> --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`.

**Berkas:** `chat-actions.tsx`, `chat-message-item.tsx`, `i18n.tsx`, tes unit, skrip Electron baru `apps/desktop/test/p7-5-action-row-interaksi.mjs`.
- Chapters (7.7) belum dikerjakan: "Pin as chapter" tampil tetapi nonaktif.

**Logika (acuan §7.5):**
- Baris `.acts`: gap 2, margin `4px 0 6px -8px`.
- Tombol 28px, ikon 15px, urutan: Copy, Retry, Pin as chapter (nonaktif; gaya `.pinned` = `--text-accent` disiapkan untuk 7.7), Read aloud, More. Fork dan aksi lain yang sekarang ada di baris pindah ke menu More; tidak ada aksi yang hilang.
- "Just now" (waktu relatif) 11px muted di kanan, selalu tampil.
- `.usage` 11px muted dengan tooltip 210px (token, biaya), hanya bila pesan membawa data usage.
- Baris terlihat saat hover, saat fokus, dan selalu di pesan terakhir.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka. Catatan: `legacy-scripts > test-prism-language-map.mjs` gagal di worktree karena modul Prism tidak terpasang di sana; lulus di CI. Laporkan saja, jangan diubah.
- Electron: hover/fokus/pesan terakhir, tiap tombol, isi More (termasuk Fork), Pin nonaktif, tooltip usage (bila ada data); terang + gelap, 1280 dan 1712. Screenshot di `docs/status/uji-14b/p7-5/`, berdampingan dengan mockup.

**Selesai bila:** tes hijau, uji Electron lulus, screenshot gerbang lengkap.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keadaan atau nilai visual yang tidak diatur mockup;
- butuh migrasi;
- pesan tidak membawa data usage: bagian usage ditunda, dicatat di Status PR, sisanya tetap dikerjakan (bukan berhenti);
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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gelombang 5. Batch 5A selesai. Batch 5B lajur E3: sesi ini 7.5, lalu 7.7 Chapters (mengaktifkan Pin as chapter). Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-10 — merge
PR 390 merge (bed27f00). CI hijau. Uji dan beda tersisa: lihat bagian Status PR dan tabel sub-phase di `docs/status/perbaikan-pasca-audit-14b.md`.
