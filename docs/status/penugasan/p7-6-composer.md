# 14b 7.6 Composer (5A)

- Nama sesi: `p7-6-composer`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p7-6-composer`
- Batch: 5A (lajur E2)
- PR: [#374](https://github.com/rafiraharja19/Works-AI-Agent/pull/374)

## Brief

Kerjakan sub-phase **7.6 Composer** di `apps/ui`.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §7.6 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-gelombang-5-pasca-audit.md` dan "Aturan brief UI" di `docs/design/rencana-gelombang-4-pasca-audit.md`;
- `docs/design/apple-design.md`;
- lembar spesifikasi `docs/design/mockup-14b-spec/chat-changes.md` (`.cmp`, `.plan`). Salin CSS dan markup kunci ke Status PR. Render acuan: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section <seksi> --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`.

**Berkas:** `apps/ui/src/components/chat-composer.tsx`, komponen kartu Plan, `i18n.tsx`, tes unit terkait, `apps/desktop/test/composer-interaksi.mjs` (perbarui).
- Bilah goal (7.6b) tidak dikerjakan di sini; itu sub-phase berikutnya di lajur ini.
- Pil tunggu dan placeholder kartu adalah 7.4, bukan sub-phase ini.
- Jangan menyentuh `question-card/` (lajur C) atau baris activity di `styles.css` (lajur E1).

**Logika:** ikuti acuan §7.6:
- hairline-strong, radius 20, padding 10px 12px 8px, `--surface-2`;
- urutan bar `+ · Mode pill · spacer · Model pill · Mic · Send` (Send 32px bulat);
- pill 28px, radius 99, 12px; Plan `--text-accent`, Auto `--text-warning`;
- placeholder "Reply to Works…";
- kartu Plan `.plan` sesuai acuan.
- Fungsi composer yang ada (lampiran, mode, model, mic, kirim, keyboard) tidak boleh hilang. Bila mockup tidak punya tempat untuk kontrol yang ada, berhenti dan lapor.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka.
- `composer-interaksi` hijau, terang + gelap, 1280 dan 1712. Screenshot composer kosong, berisi, mode Plan, mode Auto, dan kartu Plan di `docs/status/uji-14b/p7-6/`, berdampingan dengan mockup `chat-changes`.

**Selesai bila:** `composer-interaksi` hijau dan screenshot gerbang lengkap.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keadaan atau nilai visual yang tidak diatur mockup (main chat menanyakan ke pemilik; bisa jadi mockup sisipan);
- butuh migrasi;
- kontrol composer yang ada tidak punya tempat di mockup;
- lebih dari 6 berkas.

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
PR 374 merge (d73c8f04). CI hijau. Uji dan beda tersisa: lihat bagian Status PR dan tabel sub-phase di `docs/status/perbaikan-pasca-audit-14b.md`.
