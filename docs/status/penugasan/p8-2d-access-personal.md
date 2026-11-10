# 14b 8.2d Pane Access dan Personal (5C)

- Nama sesi: `p8-2d-access-personal`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p8-2d-access-personal`
- Batch: 5C
- PR: [#387](https://github.com/rafiraharja19/Works-AI-Agent/pull/387)

## Brief

Kerjakan sub-phase **8.2d Pane Access dan Personal** di `apps/ui`.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §8.2 (8.2d) dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-gelombang-5-pasca-audit.md` (keputusan G5-0 sampai G5-8) dan "Aturan brief UI" di `docs/design/rencana-gelombang-4-pasca-audit.md`;
- `docs/design/apple-design.md`;
- lembar spesifikasi `docs/design/mockup-14b-spec/settings.md` (pane Access dan Personal). Salin CSS dan markup kunci ke Status PR. Render acuan: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section <seksi> --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`.
Acuan umum §8.2: kartu `.card` (hairline, radius 12, margin-bottom 12); header `.ch` 13/500 padding 10px 14px dengan `small` 12 muted dan tombol 12px di kanan; baris `.r` padding 9px 14px hairline atas 13px, subteks `.s` 12px secondary, aksi `.rt` di kanan; `.note` 12px; `.warn`; `.bar` 6px fill-success; badge `.new` 10px tinted. Isi memakai API yang sudah ada; **data yang digambar mockup tetapi tidak ada di backend → berhenti dan lapor** (jangan buat tiruan).

**Berkas:** `apps/ui/src/components/settings/access-section.tsx`, `personal-section.tsx`, `learning-card.tsx` (dipindah tempatnya), `approvals-section.tsx` (hanya mencabut kartu Learning), `i18n.tsx`, tes terkait, uji Electron.
- 8.2b, 8.2c, 8.2f sudah merge. Jangan mengerjakan isi "What Works remembers" (8.3) atau Automations (8.2e); keduanya sesudah sub-phase ini.

**Logika:**
- Access: kartu "Allowed folders" + tombol "Add folder" (baris: ikon folder, nama, path muted, "Read and write"/"Read only"); kartu "Outside allowed folders" dengan badge New dan switch, note sesuai K11, baris status "On. Each outside read still needs your approval and is logged." saat nyala.
- Personal: kartu "About you" (teks bebas); tempat kartu "What Works remembers" dibiarkan seperti sekarang (8.3 yang merombak); kartu "Learning · moved here from Approvals" dengan ringkasan "N lessons this week".
- Kartu Learning dicabut dari Approvals & safety. Fungsi Learning yang ada tidak boleh hilang.
- Fungsi Access yang ada (tambah/hapus folder, mode baca) tidak boleh hilang.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka.
- Uji Electron lewat skrip `apps/desktop/test/p8-1-settings-modal-interaksi.mjs` (tambah langkah) atau skrip baru `p8-2<x>-...-interaksi.mjs`: Add folder, switch Outside allowed folders nyala/mati, Learning tampil di Personal dan tidak di Approvals; terang + gelap, 1280 dan 1712. Screenshot di `docs/status/uji-14b/p8-2d/`, berdampingan dengan mockup.

**Selesai bila:** tes hijau dan screenshot gerbang lengkap.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keadaan atau nilai visual yang tidak diatur mockup;
- butuh migrasi;
- data "N lessons this week" atau "About you" tidak ada di backend;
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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gelombang 5. Batch 5C Settings: 8.1, 8.2a, 8.2b, 8.2c, 8.2f sudah merge. Sesudah sesi ini: 8.2e Automations, lalu 8.3. Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-10 — merge
PR 387 merge (ccc50856). CI hijau. Uji dan beda tersisa: lihat bagian Status PR dan tabel sub-phase di `docs/status/perbaikan-pasca-audit-14b.md`.
