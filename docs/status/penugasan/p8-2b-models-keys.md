# 14b 8.2b Pane Models & keys (5C)

- Nama sesi: `p8-2b-models-keys`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p8-2b-models-keys`
- Batch: 5C
- PR: [#383](https://github.com/rafiraharja19/Works-AI-Agent/pull/383)

## Brief

Kerjakan sub-phase **8.2b Pane Models & keys** di `apps/ui`.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §8.2 (8.2b) dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-gelombang-5-pasca-audit.md` (keputusan G5-0 sampai G5-8) dan "Aturan brief UI" di `docs/design/rencana-gelombang-4-pasca-audit.md`;
- `docs/design/apple-design.md`;
- lembar spesifikasi `docs/design/mockup-14b-spec/settings.md` (pane Models & keys). Salin CSS dan markup kunci ke Status PR. Render acuan: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section <seksi> --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`.
Acuan umum §8.2: kartu `.card` (hairline, radius 12, margin-bottom 12); header `.ch` 13/500 padding 10px 14px dengan `small` 12 muted dan tombol 12px di kanan; baris `.r` padding 9px 14px hairline atas 13px, subteks `.s` 12px secondary, aksi `.rt` di kanan; `.note` 12px; `.warn`; `.bar` 6px fill-success; badge `.new` 10px tinted. Isi memakai API yang sudah ada; **data yang digambar mockup tetapi tidak ada di backend → berhenti dan lapor** (jangan buat tiruan).

**Berkas:** `apps/ui/src/components/settings/keys-section.tsx` dan komponen anaknya, `i18n.tsx`, tes (`keys-section.test.tsx`, `providers-keys.test.tsx`), uji Electron.
- Jangan menyentuh `usage-section.tsx` (8.2c) atau `diagnostics-section.tsx`/`developer-section.tsx` (8.2f), yang berjalan paralel.

**Logika:**
- Kartu "Providers · N connected" + tombol "Add provider": satu baris per provider (nama; subteks "2 keys · rotates on limit", atau "Key rejected. Replace it to use … models." berwarna danger; tombol Edit/Replace key).
- Kartu kapabilitas model ("<model> · <provider>", note "What this model can do"): chip `.chip` per kapabilitas (Tools, Vision, Reasoning, Long context · 1M, Audio input, Image output); klik = toggle; tanpa JSON.
- Kartu "Roles · which model does what": baris Chat, Fast tasks and titles, Risk check (Auto mode) dengan pemilih model di kanan.
- Fungsi pane yang ada (tambah/ganti kunci, pool kunci) tidak boleh hilang.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka.
- Uji Electron lewat skrip `apps/desktop/test/p8-1-settings-modal-interaksi.mjs` (tambah langkah) atau skrip baru `p8-2<x>-...-interaksi.mjs`: tambah provider, ganti kunci, toggle kapabilitas, ganti role; terang + gelap, 1280 dan 1712. Screenshot di `docs/status/uji-14b/p8-2b/`, berdampingan dengan mockup.

**Selesai bila:** tes hijau dan screenshot gerbang lengkap.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keadaan atau nilai visual yang tidak diatur mockup;
- butuh migrasi;
- data kapabilitas atau role tidak ada di backend;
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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gelombang 5. Batch 5C Settings: 8.1 dan 8.2a sudah merge. 8.2b, 8.2c, 8.2f berjalan paralel (berkas pane berbeda). Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-10 — merge
PR 383 merge (7b7e618f). CI hijau. Uji dan beda tersisa: lihat bagian Status PR dan tabel sub-phase di `docs/status/perbaikan-pasca-audit-14b.md`.
