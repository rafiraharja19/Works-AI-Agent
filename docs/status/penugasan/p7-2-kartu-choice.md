# 14b 7.2 Kartu Choice dan Confirm (5A)

- Nama sesi: `p7-2-kartu-choice`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p7-2-kartu-choice`
- Batch: 5A (lajur C)
- PR: [#373](https://github.com/rafiraharja19/Works-AI-Agent/pull/373)

## Brief

Kerjakan sub-phase **7.2 Kartu pertanyaan: Choice dan Confirm** di `apps/ui`.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §7.2 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-gelombang-5-pasca-audit.md` dan "Aturan brief UI" di `docs/design/rencana-gelombang-4-pasca-audit.md`;
- `docs/design/apple-design.md`;
- lembar spesifikasi mockup 0.2 (cari seksinya dengan `node scripts/mockup-spec.mjs`; tampilan 0.2 disetujui pemilik 2026-11-10). Salin CSS dan markup kunci ke Status PR. Render acuan: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section <seksi> --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`.

**Berkas:** `apps/ui/src/components/question-card/question-card.tsx` (bagian Choice dan Confirm), `card-utils.ts` bila perlu, `i18n.tsx`, tes unit terkait, skrip Electron baru `apps/desktop/test/p7-2-kartu-interaksi.mjs`.
- Bagian Approval tidak diubah; itu 7.3, berikutnya di lajur ini.
- Jangan menyentuh baris activity di `styles.css` (lajur E1) atau `chat-composer.tsx` (lajur E2). Bila `activity-interaksi.mjs` perlu disesuaikan karena kartu berubah, catat di PR, dan merge biasa `origin/main` bila bentrok.

**Logika:** ikuti acuan §7.2 persis:
- hapus `min-h-48` dan `min-h-[4.5rem]`;
- header tanpa separator; opsi `.opt` berupa tombol terpisah; terpilih = hairline accent + `--bg-accent`, label tidak tebal; ada "Other…";
- footer: galat inline "Choose an option first", Back (langkah 2+), tombol utama "Next"/"Submit" + `kbd` "Ctrl ⏎";
- × skip di header dihapus;
- Confirm: tombol utama + "Not now".
- Keyboard: angka memilih opsi, Ctrl+Enter mengirim.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka; tes interaksi kartu yang ada diperbarui.
- Electron `p7-2-kartu-interaksi.mjs`: Choice 2 langkah (pilih, Next, Back, Submit, galat tanpa pilihan) dan Confirm; terang + gelap, 1280 dan 1712. Screenshot di `docs/status/uji-14b/p7-2/`, berdampingan dengan mockup 0.2.

**Selesai bila:** uji Electron lulus, tes hijau, screenshot gerbang Choice dan Confirm lengkap.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keadaan atau nilai visual yang tidak diatur mockup (main chat menanyakan ke pemilik; bisa jadi mockup sisipan);
- butuh migrasi;
- skip lewat composer tidak bisa jalan tanpa × di header;
- lebih dari 6 berkas.

**Aturan:**
- DB nyata tidak disentuh. `WORKS_DATA_DIR` sementara + `seed_ui_audit.py` (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`).
- Maksimal 1 Electron dari sesi ini (tiga sesi 5A berjalan paralel; batas total 3).
- Jangan melonggarkan tes. Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, path screenshot gerbang, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, ringkasan, beda tersisa, atau titik berhenti.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gelombang 5 batch 5A (kolom chat P7). Rencana gelombang 5 disetujui pemilik 2026-11-10. Tiga lajur berjalan paralel: C kartu (7.2), E1 stream (7.1), E2 composer (7.6). Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran; nilai tanpa token memakai token terdekat. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-10 — merge
PR 373 merge (3ef3b344). CI hijau. Gagal pertama karena larangan berat 500 di `design-tokens.test.ts`; pemilik mengizinkan 500 (G5-5). Uji dan beda tersisa: lihat bagian Status PR dan tabel sub-phase di `docs/status/perbaikan-pasca-audit-14b.md`.
