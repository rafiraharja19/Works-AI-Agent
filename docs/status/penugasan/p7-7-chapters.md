# 14b 7.7 Chapters UI (5B)

- Nama sesi: `p7-7-chapters`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p7-7-chapters`
- Batch: 5B (lajur E3)
- PR: [#393](https://github.com/rafiraharja19/Works-AI-Agent/pull/393)

## Brief

Kerjakan sub-phase **7.7 Chapters UI (K17)** di `apps/ui`.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §7.7 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-gelombang-5-pasca-audit.md` (keputusan G5-0 sampai G5-13) dan "Aturan brief UI" di `docs/design/rencana-gelombang-4-pasca-audit.md`;
- `docs/design/apple-design.md`;
- lembar spesifikasi seksi `side-chat` (`.chap`, `.toc`, "Chapters · N"; cari dengan `node scripts/mockup-spec.mjs`). Salin CSS dan markup kunci ke Status PR. Render acuan: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section <seksi> --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`.

**Berkas:** komponen Chapters baru, `chat-actions.tsx` (aktifkan "Pin as chapter" dari 7.5, PR 390), menu ⋯ toolbar (aktifkan item Chapters; flag fitur dari 5.7), pemanggil API chapters 3.4, `i18n.tsx`, tes unit, skrip Electron baru `apps/desktop/test/p7-7-chapters-interaksi.mjs`.

**Logika (acuan §7.7):**
- Divider di atas giliran yang di-pin: margin 22px 0 4px, 12px secondary, garis 0.5px di kiri dan kanan judul.
- Rename: dobel-klik judul membuka `input` 200px radius 6; Enter simpan, Esc batal.
- Daftar `.toc`: absolut di kanan atas area chat (`right: --insw + 16px; top: 10px`), lebar 200, item 12px dengan titik 6px.
  - Kolom ≥ 860px: daftar selalu terbuka tanpa latar.
  - Kolom < 860px: tombol "Chapters · N" 28px membuka daftar berlatar.
- Klik item menggulir halus ke divider.
- Pin aktif memakai gaya `.pinned` (`--text-accent`); klik lagi melepas pin.
- Pakai API 3.4; optimistic update dengan rollback saat galat.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka. Catatan: `legacy-scripts > test-prism-language-map.mjs` gagal di worktree karena modul Prism tidak terpasang di sana; lulus di CI. Laporkan saja, jangan diubah.
- Electron: pin, rename (Enter dan Esc), lepas pin, navigasi lewat daftar, ambang 860px (di atas dan di bawah), rollback saat API galat; terang + gelap, 1280 dan 1712. Screenshot di `docs/status/uji-14b/p7-7/`, berdampingan dengan mockup.

**Selesai bila:** tes hijau, uji Electron lulus, screenshot gerbang lengkap.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keadaan atau nilai visual yang tidak diatur mockup;
- butuh migrasi;
- API 3.4 tidak cukup (butuh endpoint baru);
- lebih dari 8 berkas.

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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gelombang 5. Batch 5B lajur E3: 7.5 sudah merge (PR 390); sesi ini 7.7 Chapters. Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-10 — merge
PR 393 merge (4173b5ce). CI hijau. Uji dan beda tersisa: lihat bagian Status PR dan tabel sub-phase di `docs/status/perbaikan-pasca-audit-14b.md`.
