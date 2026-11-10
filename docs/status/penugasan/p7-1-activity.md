# 14b 7.1 Activity stream (5A)

- Nama sesi: `p7-1-activity`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p7-1-activity`
- Batch: 5A (lajur E1)
- PR: [#375](https://github.com/rafiraharja19/Works-AI-Agent/pull/375)

## Brief

Kerjakan sub-phase **7.1 Activity stream (K4)** di `apps/ui`.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §7.1 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-gelombang-5-pasca-audit.md` dan "Aturan brief UI" di `docs/design/rencana-gelombang-4-pasca-audit.md`;
- `docs/design/apple-design.md`;
- lembar spesifikasi `docs/design/mockup-14b-spec/activity-stream.md` dan `chat-changes.md`. Salin CSS dan markup kunci ke Status PR. Render acuan: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section <seksi> --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`.

**Berkas:** `apps/ui/src/styles.css` (`activity-text` dan sekitarnya), komponen baris dan kartu activity, tes terkait, `apps/desktop/test/activity-interaksi.mjs` (perbarui nilai yang diasersi).
- Jangan menyentuh `question-card/` (lajur C) atau `chat-composer.tsx` (lajur E2).

**Logika:** samakan visual dengan acuan §7.1, termasuk semua butir "Wajib tercakup": baris memori/preferensi, empat varian Dihentikan, baris delegasi, dan strip "Reconnecting…". Seksi mockup `chat-stream` tidak dipakai. Motion lewat `lib/motion.ts`; `reduced-motion` mematikan animasi baris baru.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka.
- `activity-interaksi` hijau dengan nilai baru (sekitar 92 detik setelah T7), terang + gelap, lebar 1280/1488/1712 (crash #185 pernah di 1488–1712).
- Gerbang 1.2: screenshot kelima keadaan (berjalan, selesai, gagal, Thought, Dihentikan) berdampingan dengan mockup. Simpan di `docs/status/uji-14b/p7-1/`.

**Selesai bila:** `activity-interaksi` hijau dan screenshot gerbang lengkap.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keadaan atau nilai visual yang tidak diatur mockup (main chat menanyakan ke pemilik; bisa jadi mockup sisipan);
- butuh migrasi;
- lebih dari 8 berkas.

**Aturan:**
- DB nyata tidak disentuh. `WORKS_DATA_DIR` sementara + `seed_ui_audit.py` (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`).
- Maksimal 1 Electron dari sesi ini (tiga sesi 5A berjalan paralel; batas total 3).
- Jangan melonggarkan tes. Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, path screenshot gerbang, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, ringkasan, beda tersisa, atau titik berhenti.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gelombang 5 batch 5A (kolom chat P7). Rencana gelombang 5 disetujui pemilik 2026-11-10. Tiga lajur berjalan paralel: C kartu (7.2), E1 stream (7.1), E2 composer (7.6). Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran; nilai tanpa token memakai token terdekat. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-10 — merge
PR 375 merge (de3a03c7). CI hijau. Uji dan beda tersisa: lihat bagian Status PR dan tabel sub-phase di `docs/status/perbaikan-pasca-audit-14b.md`.
