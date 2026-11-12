# 14b 5.1a Mockup tombol lipat sidebar dan badge rail

- Nama sesi: `p5-1a-mockup-lipat`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p5-1a-mockup-lipat`
- Batch: 4B lajur A (sisipan sebelum merge 5.1; PR 335 ditahan)
- PR: (belum)

## Brief

Kerjakan sub-phase **5.1a Mockup tombol lipat sidebar dan badge rail** (dokumen desain saja, tanpa kode aplikasi). PR mockup **tidak di-merge sebelum pemilik menyetujui screenshot**.

Latar keputusan: PR 335 (5.1 wadah sidebar) memakai dua keputusan visual yang tidak diatur mockup. Pemilik meminta keduanya digambar di mockup dulu, lalu ia memilih/menyetujui.

Langkah awal: `git fetch origin`, lalu `git merge --ff-only origin/main` (atau reset branch baru ke `origin/main` bila belum ada komit). Baca `CLAUDE.md`, §5.1 dan §0.3 di `docs/design/rencana-perbaikan-pasca-audit-14b.md`, `docs/design/apple-design.md`, dan contoh brief mockup `docs/status/penugasan/p0-3-mockup-shell.md`. Lihat implementasi PR 335 untuk acuan bentuk: `gh pr diff 335` dan screenshot `docs/status/uji-14b/p5-1/` di branch `origin/claude/fase-14b-p5-1-wadah-sidebar-0b6cb8`.

**Berkas:**
- `docs/design/mockup-14b.html`, seksi `<section id="sidebar">` (srcdoc). Tambah keadaan baru; keadaan lama tidak diubah.
- `docs/design/mockup-14b-spec/sidebar.md` dibangun ulang: `node scripts/mockup-spec.mjs` (keluaran deterministik; jangan edit tangan).
- PNG di `docs/status/uji-14b/p5-1a/`.

**Yang digambar** (terang + gelap, lebar 1280 dan 1712):
1. **Tombol lipat, varian A** (seperti PR 335): ikon `PanelLeftClose` (padanan Tabler `ti-layout-sidebar-left-collapse`) di kanan header sidebar saat expanded, ukuran IconButton `row` 28×28 (4.2). Di mode rail tidak ada tombol; rail dibuka lewat toggle toolbar / `Ctrl+\`.
2. **Tombol lipat, varian B**: sama dengan A saat expanded, ditambah tombol buka (`ti-layout-sidebar-left-expand`) di mode rail, di bawah logo, 36×36 terpusat seperti baris rail lain.
3. **Badge rail berupa angka** (keputusan pemilik: opsi angka 16px): badge Inbox di mode rail = angka kecil tinggi 16px, `position:absolute; top:2px; right:0` (aturan `.rail .bd` di `sidebar-kanal`), warna badge tinted yang sudah ada di mockup (`--bg-accent` / `--text-accent`, 11px). Gambar dengan angka 1 digit dan 2 digit (mis. 3 dan 12).
- Hover tombol mengikuti `.ib` (latar `--surface-1`); fokus ring global.
- Tambah tombol keadaan (pola mockup yang ada) supaya pemilik bisa berpindah: Expanded · Rail A · Rail B.

**Uji / bukti:**
- `node scripts/mockup-spec.mjs` lalu tes determinisme spec yang ada (lihat `p0-5-mockup-spec.md`; mis. `node --test` pada tes spec) hijau.
- Render PNG: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section sidebar --only mockup --widths 1280,1712 --themes light,dark --out <folder sementara>`, lalu salin PNG keadaan baru ke `docs/status/uji-14b/p5-1a/`. Bila skrip belum bisa memilih keadaan baru, tambah entri seksi `sidebar` di `SECTIONS` (sisi mockup saja) dan catat di PR.
- `D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe services/agent/test_docs_sync.py` OK.

**Selesai bila:** keadaan Expanded, Rail A, Rail B (dengan badge angka 1 dan 2 digit) tergambar di seksi `sidebar`, terang + gelap; PNG di repo; spec dibangun ulang; tes spec hijau.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keputusan visual lain yang tidak diatur (mis. tooltip, posisi tombol bila header punya elemen lain);
- perlu mengubah seksi mockup selain `sidebar` / skrip di luar `gerbang-mockup.mjs`;
- lebih dari 2 berkas tambahan di luar brief.

**Aturan:**
- Tidak menyentuh kode aplikasi (`apps/ui/src`, `services/`).
- Stage path eksplisit (jangan `git add -A`).
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Push, lalu buka PR ke `main`. Badan PR memuat bagian **Status**: keadaan yang digambar, path PNG, tes, hal yang belum digambar/ditanyakan. Diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- JANGAN ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Jangan merge, dan jangan memantau CI dengan loop.
- Bila konflik, merge biasa `origin/main` (tanpa rebase/force push).
- Lapor ke main chat setelah push: nomor PR, path PNG, hal terbuka.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gelombang 4 batch 4B (shell P5). Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran visual; PR mockup tidak di-merge sebelum pemilik menyetujui screenshot (pola: PR 293, 303, 307). PR 335 (5.1) ditahan sampai mockup ini disetujui; setelah itu sesi 5.1 menyesuaikan implementasinya. Main chat (Opus) mengorkestrasi dan merge. Balas bahasa Indonesia, ringkas.

## Pesan lanjutan dari main chat

### 2026-11-08 — keputusan pemilik
Varian B jadi desain final (keadaan Rail A dihapus; keadaan: Expanded · Rail). Badge Inbox di rail memakai gaya solid seperti di expanded (accent, teks putih), bukan tinted. Spec dan PNG dibangun ulang; PNG rail-a dihapus. Pemilik melihat ulang screenshot sebelum merge.

### 2026-11-08 — persetujuan pemilik
Screenshot versi baru (varian B final, badge rail solid) disetujui; PR 336 di-merge setelah CI hijau.
