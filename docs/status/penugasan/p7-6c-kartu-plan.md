# 14b 7.6c Kartu Plan (5A)

- Nama sesi: `p7-6c-kartu-plan`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p7-6c-kartu-plan`
- Batch: 5A (lajur C)
- PR: [#386](https://github.com/rafiraharja19/Works-AI-Agent/pull/386)

## Brief

Kerjakan sub-phase **7.6c Kartu Plan** di `apps/ui`.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §7.6 (bagian kartu Plan `.plan`) dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-gelombang-5-pasca-audit.md` (keputusan G5-0 sampai G5-8) dan "Aturan brief UI" di `docs/design/rencana-gelombang-4-pasca-audit.md`;
- `docs/design/apple-design.md`;
- lembar spesifikasi `chat-changes` (kartu `.plan`; cari dengan `node scripts/mockup-spec.mjs`). Salin CSS dan markup kunci ke Status PR. Render acuan: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section <seksi> --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`.

**Berkas:** `apps/ui/src/components/question-card/question-card.tsx` (bagian kartu Plan saja), `i18n.tsx`, tes unit, skrip Electron baru `apps/desktop/test/p7-6c-kartu-plan-interaksi.mjs`.
- 7.2, 7.3, 7.4, dan 7.6 sudah merge. Choice/Confirm/Approval, keadaan kartu, dan composer tidak diubah.

**Logika (acuan §7.6, kartu `.plan`):**
- Kartu hairline-strong, radius 12, padding 12px 14px.
- Judul h4 14/500; daftar langkah `ol` 13px line-height 1.7.
- Grid meta 70px / 1fr (label muted kiri, nilai kanan) sesuai mockup.
- Tombol 12px; tombol utama terisi, lainnya gaya sekunder. Label dan urutan tombol persis mockup.
- Fungsi kartu Plan yang sudah ada (setujui, ubah, tolak, atau aksi yang ada) tidak boleh hilang; bila mockup menggambar aksi yang tidak ada di backend, berhenti dan lapor.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka.
- Electron: kartu Plan tampil, tiap tombol berfungsi; terang + gelap, 1280 dan 1712. Screenshot di `docs/status/uji-14b/p7-6c/`, berdampingan dengan mockup.

**Selesai bila:** tes hijau, uji Electron lulus, screenshot gerbang lengkap.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keadaan atau nilai visual yang tidak diatur mockup;
- butuh migrasi;
- aksi yang digambar mockup tidak ada di backend;
- lebih dari 5 berkas.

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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gelombang 5. Batch 5A lajur C kartu: 7.2, 7.3, 7.4 sudah merge; sesi ini 7.6c, sub-phase terakhir lajur C. Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-10 — merge
PR 386 merge (5496640c). CI hijau. CI pertama gagal: `chat-16-lanjut-interaksi` N14b-32 memeriksa kartu Plan lama; asersi diganti yang setara untuk tata letak baru (ee1693d7). Uji dan beda tersisa: lihat bagian Status PR dan tabel sub-phase di `docs/status/perbaikan-pasca-audit-14b.md`.
