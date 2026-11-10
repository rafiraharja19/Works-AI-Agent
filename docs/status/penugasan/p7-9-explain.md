# 14b 7.9 Explain (5B)

- Nama sesi: `p7-9-explain`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p7-9-explain`
- Batch: 5B (lajur E4)
- PR: [#394](https://github.com/rafiraharja19/Works-AI-Agent/pull/394)

## Brief

Kerjakan sub-phase **7.9 Explain** di `apps/ui`.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §7.9 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-gelombang-5-pasca-audit.md` (keputusan G5-0 sampai G5-11) dan "Aturan brief UI" di `docs/design/rencana-gelombang-4-pasca-audit.md`;
- `docs/design/apple-design.md`;
- lembar spesifikasi seksi `explain` (`.tb`, `.pop`; cari dengan `node scripts/mockup-spec.mjs`). Salin CSS dan markup kunci ke Status PR. Render acuan: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section <seksi> --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`.

**Berkas:** komponen Explain (pengganti gutter, termasuk `chat-explain-markers.tsx`), pemanggil API `explain_notes` yang ada, `i18n.tsx`, tes unit, skrip Electron baru `apps/desktop/test/p7-9-explain-interaksi.mjs`.
- Latar: crash #185 berasal dari `ChatExplainGutter` di lebar 1488–1712. Gutter diganti, bukan ditambal.

**Logika (acuan §7.9):**
- Penanda: garis bawah 1.5px dotted `--text-accent` pada frasa ber-catatan, digambar dengan CSS Highlight API (sudah dipakai sejak PR 208), tanpa mengubah DOM teks.
- Toolbar seleksi `.tb`: `--surface-2`, hairline-strong, radius 8, padding 3; tombol 12px "Explain" dan "Copy".
- Popover `.pop` 300px, radius 12, padding 12px 14px 13px: h3 13/600, isi, meta 12px secondary, aksi "Explain again" dan "Delete note".
- Data catatan memakai API `explain_notes` yang ada; tanpa migrasi.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka. Catatan: `legacy-scripts > test-prism-language-map.mjs` gagal di worktree karena modul Prism tidak terpasang di sana; lulus di CI. Laporkan saja, jangan diubah.
- Electron: pilih teks, Explain, popover muncul, Explain again, Delete note menghapus penanda, Copy; lebar 1280, 1488, 1600, dan 1712 tanpa crash; terang + gelap. Screenshot di `docs/status/uji-14b/p7-9/`, berdampingan dengan mockup.

**Selesai bila:** tes hijau, uji Electron lulus di keempat lebar tanpa crash, screenshot gerbang lengkap.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keadaan atau nilai visual yang tidak diatur mockup;
- butuh migrasi;
- butuh perubahan API `explain_notes`;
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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gelombang 5. Batch 5A selesai. Batch 5B lajur E4: Explain menggantikan gutter yang menyebabkan crash #185 di 1488–1712. Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-10 — merge
PR 394 merge (4f72259f). CI hijau. Uji dan beda tersisa: lihat bagian Status PR dan tabel sub-phase di `docs/status/perbaikan-pasca-audit-14b.md`.
