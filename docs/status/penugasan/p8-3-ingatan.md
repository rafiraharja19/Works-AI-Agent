# 14b 8.3 What Works remembers (5C)

- Nama sesi: `p8-3-ingatan`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p8-3-ingatan`
- Batch: 5C
- PR: [#395](https://github.com/rafiraharja19/Works-AI-Agent/pull/395)

## Brief

Kerjakan sub-phase **8.3 What Works remembers** di `apps/ui`.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §8.3 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-gelombang-5-pasca-audit.md` (keputusan G5-0 sampai G5-13) dan "Aturan brief UI" di `docs/design/rencana-gelombang-4-pasca-audit.md`;
- `docs/design/apple-design.md`;
- lembar spesifikasi `docs/design/mockup-14b-spec/settings.md` (pane Personal, kartu "What Works remembers") dan toast `.toast`. Salin CSS dan markup kunci ke Status PR. Render acuan: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section <seksi> --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`.
Acuan umum §8.2: kartu `.card` (hairline, radius 12, margin-bottom 12); header `.ch` 13/500 padding 10px 14px dengan `small` 12 muted dan tombol 12px di kanan; baris `.r` padding 9px 14px hairline atas 13px, subteks `.s` 12px secondary, aksi `.rt` di kanan; `.note` 12px; `.warn`; `.bar` 6px fill-success; badge `.new` 10px tinted. Isi memakai API yang sudah ada; **data yang digambar mockup tetapi tidak ada di backend → berhenti dan lapor** (jangan buat tiruan).

**Berkas:** kartu "What Works remembers" di pane Personal (`personal-section.tsx` atau komponen kartu memori yang ada), komponen toast yang ada, pemanggil API memori yang ada, `i18n.tsx`, tes, uji Electron.
- 8.2d (PR 387) dan 8.2e (PR 389) sudah merge.

**Logika (acuan §8.3):**
- Kartu "What Works remembers" dengan badge New dan ringkasan "N preferences".
- Satu baris `.r` per hal yang diingat, dengan tombol Forget.
- Forget menghapus baris dan menampilkan toast `.toast` di bawah tengah dengan "Undo" bergaris bawah selama 5 detik. Undo memulihkan baris (dan datanya). Setelah 5 detik, penghapusan menetap.
- Pakai API memori yang ada; bila tidak ada jalur pulih, pakai pola hapus-tertunda di klien (hapus dikirim setelah 5 detik) dan catat di Status PR.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka. Catatan: `legacy-scripts > test-prism-language-map.mjs` gagal di worktree karena modul Prism tidak terpasang di sana; lulus di CI. Laporkan saja, jangan diubah.
- Uji Electron lewat skrip `apps/desktop/test/p8-1-settings-modal-interaksi.mjs` (tambah langkah) atau skrip baru `p8-2<x>-...-interaksi.mjs`: Forget lalu Undo (baris kembali), Forget lalu tunggu 5 detik (baris hilang setelah muat ulang); terang + gelap, 1280 dan 1712. Screenshot di `docs/status/uji-14b/p8-3/`, berdampingan dengan mockup.

**Selesai bila:** tes Forget lalu Undo lulus, screenshot gerbang lengkap.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keadaan atau nilai visual yang tidak diatur mockup;
- butuh migrasi;
- API memori tidak bisa menghapus satu hal (butuh endpoint baru);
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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gelombang 5. Batch 5C Settings: 8.1, 8.2a–8.2f sudah merge; sesi ini 8.3, sub-phase terakhir 5C. Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-10 — merge
PR 395 merge (2625b948). CI hijau. Uji dan beda tersisa: lihat bagian Status PR dan tabel sub-phase di `docs/status/perbaikan-pasca-audit-14b.md`.
