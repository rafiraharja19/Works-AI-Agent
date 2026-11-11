# 14b 9.9c Kode sebaris, lint pre, hapus Prism

- Nama sesi: `p9-9c-lint-prism`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p9-9c-lint-prism`
- Batch: P9
- PR: (belum)

## Brief

Kerjakan sub-phase **9.9c Tingkat 2 dan lint (14b.21f-3 bagian 3), lalu hapus Prism**.

**PENTING, sesi ini dimulai lebih awal dan MENUNGGU.** Jangan mengubah apa pun sampai main chat mengirim pesan berisi kata **"MULAI <id>"**. Saat pesan itu datang: `git fetch origin`, lalu reset branch ke `origin/main` (pendahulu sudah merge saat itu), baru kerjakan. Pesan "MULAI" bisa membawa keputusan pemilik tambahan; ikuti.

Baca:
- `CLAUDE.md`;
- `docs/design/rencana-14b-21.md`: bagian sub-phase ini di §11, §3–§7, §12 (keputusan pemilik), dan catatan main chat di berkas brief ini;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/apple-design.md` dan `docs/design/mockup-14b-spec/settings.md` (mockup menang);
- komponen 9.7–9.9: `apps/ui/src/components/code-view.tsx`, `lib/code-highlight.ts`, `lib/code-themes.ts`, `lib/use-code-theme.ts`.

Aturan umum P9: batas chunk awal Shiki ≤ 70 KB gzip (tes ukuran 9.7 harus tetap hijau); sorotan baris = varian A (PR 422); blok kode ikut tema kode; screenshot berdampingan dengan mockup (1280/1712, terang + gelap) wajib sebelum merge untuk perubahan visual, disimpan di `docs/status/uji-14b/<id>/`; uji Electron dengan `WORKS_DATA_DIR` sementara.

**Berkas:** `chat-markdown.tsx` (kode sebaris), sisa `chat-code-block.tsx`, `settings/*` (label monospace), `math-code.tsx`, `explain-rich-text.tsx`, `eslint.config.js`, `raw-pre.test.tsx` (baru), `components/prism-light.ts` dan dependensi Prism (`react-syntax-highlighter`) bila tidak lagi dipakai.

**Logika:**
- Lint melarang `<pre>` di luar `CodeView`; pengecualian terdaftar untuk teks non-kode.
- Setelah semua permukaan memakai `CodeView`, hapus Prism (keputusan pemilik: Prism dihapus setelah 9.9). Cari sisa pemakaian Prism di `apps/ui/src` dan hapus; catat ukuran bundel sebelum/sesudah.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka (`legacy-scripts > test-prism-language-map.mjs` boleh gagal di worktree; lulus di CI).
- `raw-pre.test.tsx`; lint lulus; sapuan `code-surfaces` terang + gelap; build produksi sukses dan ukuran bundel dicatat.

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual yang tidak diatur mockup; butuh dependensi baru; butuh migrasi; lebih dari 10 berkas di luar tes (minta main chat memecah).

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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P9 Appearance + Notifications. Rencana: `docs/design/rencana-14b-21.md`. Pemilik meminta P9 dikerjakan end to end; main chat (Opus) memulai sesi ini lebih awal dalam keadaan menunggu, lalu membangunkannya dengan pesan "MULAI 9.9c" setelah pendahulunya merge. Main chat memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

**2026-11-12, aturan giliran (persetujuan pemilik).** Beberapa sesi berhenti di tengah kerja tanpa laporan. Karena itu:
- Jangan mengakhiri giliran saat tugas latar (sapuan Electron, build, tes panjang) masih berjalan. Jalankan di latar depan dengan `timeout` (maks 10 menit per perintah), atau pakai Monitor sampai selesai, di giliran yang sama.
- Commit dan push tiap kemajuan yang berarti (seed, skrip uji, screenshot), jangan menumpuk sampai akhir.
- Setiap giliran berakhir dengan laporan akhir (PR siap) atau laporan hambatan yang jelas. Tidak ada giliran yang berakhir diam.

**2026-11-12, keputusan pemilik (kode sebaris).** Dari perbandingan `docs/status/uji-14b/p9-9c/banding-kode-sebaris-*.png`, pemilik memilih Opsi 3: chip latar `--surface-1`, radius 4px, padding 2px 4px; warna teks dari tema kode. Mockup `code` sebaris diperbarui di PR 427 sebelum merge.
