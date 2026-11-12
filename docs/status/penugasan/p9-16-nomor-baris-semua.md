# p9-16-nomor-baris-semua

- **Judul:** 14b 9.16 Nomor baris untuk semua blok kode
- **Branch:** `fase-14b-p9-16-nomor-baris-semua`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P9 (tambahan, keputusan pemilik 2026-11-12)

## Brief

Kerjakan sub-phase **9.16: saklar "Show line numbers" berlaku untuk semua blok kode**.

Latar: uji 9.15 (`docs/status/uji-14b/p9-15/laporan.md`, "Catatan perilaku" 1) menemukan nomor baris hanya muncul di blok ≥ 10 baris (`LINE_NUMBER_MIN_LINES = 10`, `apps/ui/src/lib/code-block-meta.ts`). Pemilik memutuskan 2026-11-12: saklar berlaku untuk **semua** blok kode, termasuk blok satu baris.

Baca: `CLAUDE.md`; `docs/design/apple-design.md`; `apps/ui/src/lib/code-block-meta.ts`, `components/code-view.tsx`, `components/chat-code-block.tsx`; mockup `docs/design/mockup-14b.html` seksi chat dan `appearance-*`.

**Berkas:** `lib/code-block-meta.ts`, `scripts/test-code-block-meta.mjs`, tes vitest terkait, `docs/design/mockup-14b.html` (bila blok kode chat di mockup tanpa gutter), lembar spesifikasi (`scripts/mockup-spec.mjs`) bila terdampak.

**Logika:**
- `canLineNumbers` tidak lagi bergantung jumlah baris; ambang `LINE_NUMBER_MIN_LINES` dihapus (atau 1). Blok non-kode dan blok tanpa sorotan tetap tanpa nomor seperti sekarang.
- Deskripsi saklar di pane Appearance tetap ("In code blocks, diffs, files and command output.").
- Mockup: bila blok kode chat di mockup tanpa gutter, tambahkan gutter nomor (gaya `CodeView`) supaya mockup sama dengan keputusan ini. Jangan ubah hal lain.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dan `node scripts/test-code-block-meta.mjs`, dengan angka.
- Electron dengan `WORKS_DATA_DIR` sementara + seed: blok 1 baris, 6 baris, 14 baris; saklar nyala (semua bernomor) dan mati (tanpa nomor); terang + gelap, jendela 1280 dan 1712 asli; screenshot berdampingan mockup di `docs/status/uji-14b/p9-16/`.

**Aturan giliran:** jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor); commit + push tiap kemajuan; akhiri dengan laporan akhir (PR siap) atau laporan hambatan.

**Titik berhenti:** keputusan visual lain yang tidak diatur mockup; lebih dari 10 berkas di luar tes. Buka PR, lapor ke main chat. Jangan merge.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P9. Rencana: `docs/design/rencana-14b-21.md`. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat
