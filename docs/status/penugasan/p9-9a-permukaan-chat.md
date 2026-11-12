# 14b 9.9a Permukaan kode chat (kartu izin, diff)

- Nama sesi: `p9-9a-permukaan-chat`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p9-9a-permukaan-chat`
- Batch: P9 jalur A
- PR: (belum)

## Brief

Kerjakan sub-phase **9.9a Permukaan kode chat: kartu izin dan diff (14b.21f-3 bagian 1)**.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main` (sudah memuat 9.7 PR 417, 9.8 PR 421, mockup 9.8a PR 422). Baca:
- `CLAUDE.md`;
- `docs/design/rencana-14b-21.md`: bagian **9.9a** di §11, §3–§7, dan §12;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/apple-design.md`, `docs/design/mockup-14b-spec/settings.md` dan `kartu-inline.md`;
- mockup `appearance-kode`, keadaan tema terang/gelap, "Line highlight" (9.8a, varian A disetujui), dan kartu izin berdiff (seksi `kartu-inline`);
- `apps/ui/src/components/code-view.tsx` dan `lib/use-code-theme.ts` (9.8);
- `apps/ui/src/components/question-card/` (`approval-blocks.tsx`, `DetailBlock`) dan `apps/ui/src/components/chat-diff-view.tsx`.

**Berkas:** `question-card/approval-blocks.tsx` (atau tempat `DetailBlock` berada), `chat-diff-view.tsx`, ditambah tesnya dan skenario sapuan.

**Logika:**
- Blok kode dan diff di kartu izin (`DetailBlock`) memakai `CodeView`: tema kode aktif, nomor baris mengikuti `showLineNumbers`, `diff` untuk perubahan berkas, ukuran dari `--code-font-size`.
- `chat-diff-view.tsx` memakai `CodeView` dengan `diff`. Warna tambah/hapus diambil dari tema kode atau token yang sudah ada; jangan membuat warna baru di luar mockup.
- Perilaku kartu (tombol, keadaan Answered/Expired, ringkas/luas) tidak berubah.
- Prism JANGAN dihapus (dihapus setelah 9.9c). Permukaan 9.9b/9.9c tidak disentuh.
- Batas chunk awal Shiki ≤ 70 KB gzip; tes ukuran 9.7 harus tetap hijau.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka (`legacy-scripts > test-prism-language-map.mjs` boleh gagal di worktree; lulus di CI).
- vitest per permukaan: kartu izin berkode (tema aktif, gutter, bahasa), diff (baris tambah/hapus, nomor baris).
- Sapuan `code-surfaces` di Electron dengan `WORKS_DATA_DIR` sementara: kartu izin berkode dan diff, terang + gelap (pemilih tema baru ada di 9.10, jadi cukup Claude Light/Dark; catat di PR).
- Screenshot berdampingan dengan mockup kartu izin berdiff, 1280 dan 1712, terang + gelap, di `docs/status/uji-14b/p9-9a/` (wajib sebelum merge).

**Selesai bila:** semua uji hijau, screenshot gerbang tersimpan, beda tersisa dicatat.

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual yang tidak diatur mockup (mis. warna diff baru, gaya gutter di kartu); perilaku kartu ikut berubah; lebih dari 8 berkas di luar tes.

**Aturan:**
- DB nyata tidak disentuh. Pakai `WORKS_DATA_DIR` sementara (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`).
- Maksimal 1 Electron dari sesi ini (batas total 3).
- Jangan melonggarkan tes. Stage path eksplisit. File Python memakai LF.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, ringkasan, beda tersisa, atau titik berhenti.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P9 Appearance. 9.7 (Shiki, 30 tema) dan 9.8 (`CodeView`, Show line numbers, sorotan baris varian A) sudah merge. 9.9a memasang `CodeView` di kartu izin berdiff dan diff chat; 9.9b/9.9c menyusul untuk permukaan lain, lalu Prism dihapus. Mockup `docs/design/mockup-14b.html` sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-11 (keputusan pemilik atas titik berhenti diff)

CodeView diperluas dengan dua kolom nomor (lama + baru) dan kolom tanda +/−, lalu dipakai di kartu izin (`DiffBlock`/`CommandBlock`) dan `ChatDiffView`. Kartu izin ikut tema kode. Mockup diperbarui dulu lewat 9.9a-m (`p9-9a-m-mockup-diff.md`); 9.9a menunggu persetujuan mockup itu.
