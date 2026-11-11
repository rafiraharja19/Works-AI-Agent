# 14b 9.8 CodeView dan Show line numbers

- Nama sesi: `p9-8-code-view`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p9-8-code-view`
- Batch: P9 jalur A
- PR: (belum)

## Brief

Kerjakan sub-phase **9.8 `CodeView` dan Show line numbers (14b.21f-2)**.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main` (sudah memuat 9.6 PR 414 dan 9.7 PR 417). Baca:
- `CLAUDE.md`;
- `docs/design/rencana-14b-21.md`: bagian **9.8** di §11, §3–§7, dan §12 (keputusan pemilik 2026-11-11, termasuk no. 3 batas Shiki);
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/apple-design.md` dan `docs/design/mockup-14b-spec/settings.md`;
- mockup `appearance-kode` (baris "Show line numbers", bawaan menyala) di `docs/design/mockup-14b.html`;
- kode 9.7: `apps/ui/src/lib/code-highlight.ts`, `lib/code-themes.ts`, `lib/code-color.ts` (mesin Shiki engine JS, pemuatan malas);
- `apps/ui/src/components/chat/chat-code-block.tsx`, `lib/appearance.ts`, pola sapuan `apps/desktop/test/ui-sweep-scenarios.mjs`.

**Berkas:** `components/code-view.tsx` (baru), `chat-code-block.tsx`, `lib/appearance.ts`, ditambah tesnya.

**Logika:**
- `CodeView` dengan props `code`, `language`, `lineNumbers`, `highlightLines`, `diff`, `wrap`, `maxHeight`, `firstLine`, `focusLine`, `variant`.
- Penyorotan memakai `code-highlight.ts` (9.7). Selama grammar/tema dimuat malas, tampilkan teks polos dengan ukuran yang sama (tanpa lompatan tata letak). Bahasa tanpa grammar (`abnf`, `dot`, `ebnf`, `plantuml`) ditampilkan polos.
- Kunci `showLineNumbers` di `lib/appearance.ts`, bawaan menyala, beserta baris "Show line numbers" di pane Appearance sesuai mockup.
- `CodeBlock` di chat memakai `CodeView` dan mempertahankan toggle nomor baris per blok.
- Prism JANGAN dihapus (dihapus setelah 9.9). Permukaan lain (kartu izin, diff, pratinjau, dan seterusnya) tidak diubah; itu bagian 9.9a–9.9c.
- Batas chunk awal Shiki ≤ 70 KB gzip tetap berlaku. Tes ukuran 9.7 harus tetap hijau.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka (`legacy-scripts > test-prism-language-map.mjs` boleh gagal di worktree; lulus di CI).
- vitest `CodeView`: gutter dan `firstLine`, rentang `highlightLines`, `focusLine` menggulir ke baris, `wrap`, `maxHeight`, tema tak dikenal jatuh ke bawaan, bahasa tanpa grammar tampil polos.
- Sapuan `code-themes` (3 tema × terang/gelap) di Electron dengan `WORKS_DATA_DIR` sementara.
- Screenshot berdampingan dengan mockup `appearance-kode` (1280 dan 1712, terang + gelap) di `docs/status/uji-14b/p9-8/`.

**Selesai bila:** semua uji hijau, screenshot gerbang tersimpan, dan beda tersisa dicatat di PR.

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual yang tidak diatur mockup (mis. warna sorotan baris atau gaya gutter yang tidak digambar); chunk awal melewati 70 KB; butuh dependensi baru; lebih dari 8 berkas di luar tes.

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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P9 Appearance + Notifications. Rencana: `docs/design/rencana-14b-21.md`. 9.1–9.7 sudah merge; 9.7 (PR 417) menambah mesin Shiki (engine JS, 30 tema, pemuatan malas, batas chunk awal 70 KB). 9.8 membuat komponen bersama `CodeView` dan memakainya di blok kode chat. Permukaan lain menyusul di 9.9. Mockup `docs/design/mockup-14b.html` sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat
