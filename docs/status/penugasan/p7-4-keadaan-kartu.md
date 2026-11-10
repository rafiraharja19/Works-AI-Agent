# 14b 7.4 Keadaan kartu dan pil tunggu (5A)

- Nama sesi: `p7-4-keadaan-kartu`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p7-4-keadaan-kartu`
- Batch: 5A (lajur C)
- PR: [#382](https://github.com/rafiraharja19/Works-AI-Agent/pull/382)

## Brief

Kerjakan sub-phase **7.4 Keadaan kartu dan pil tunggu (K2)** di `apps/ui`.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §7.4 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-gelombang-5-pasca-audit.md` (keputusan G5-0 sampai G5-8) dan "Aturan brief UI" di `docs/design/rencana-gelombang-4-pasca-audit.md`;
- `docs/design/apple-design.md`;
- lembar spesifikasi mockup 0.2 (Answered, Expired, Cancelled, pil tunggu; cari dengan `node scripts/mockup-spec.mjs`; tampilan disetujui pemilik). Salin CSS dan markup kunci ke Status PR. Render acuan: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section <seksi> --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`.

**Berkas:** `apps/ui/src/components/question-card/question-card.tsx` (keadaan), composer (pil tunggu dan placeholder; `chat-composer.tsx` atau `chat-dock.tsx`, ikuti tempat pil sekarang), `i18n.tsx`, tes unit, skrip Electron baru `apps/desktop/test/p7-4-keadaan-kartu-interaksi.mjs`.
- 7.2 dan 7.3 sudah merge (PR 373, 381). Kartu Plan tidak disentuh (7.6c).

**Logika (acuan §7.4):**
- Answered: baris 13px secondary dengan ikon circle-check, "Answered · Approach: … · Scope: …" + tautan "Show" yang membuka detail. Tanpa kartu.
- Expired: kartu dengan header "Run command" kiri dan ikon clock-off "Expired" kanan (13px secondary), blok command opacity .4, lalu baris "The command was not run".
- Cancelled (baru): baris 13px dengan ikon circle-x, "Cancelled · <pertanyaan>". Pemicu: giliran dihentikan saat kartu terbuka.
- Pil tunggu di atas composer, tengah: 12px, padding 4px 10px, radius 99, `--surface-2`, hairline, ikon arrow-up, teks "Works is waiting for your answer"; tampil selama kartu Choice, Confirm, atau Approval terbuka.
- Placeholder composer: "Type your own answer" (pertanyaan), "Tell Works what to do instead" (izin), "Reply to Works…" (normal; dari 7.6).

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka.
- Electron: keenam keadaan (Answered, Expired, Cancelled, pil tunggu + tiga placeholder); terang + gelap, 1280 dan 1712. Screenshot di `docs/status/uji-14b/p7-4/`, berdampingan dengan mockup.

**Selesai bila:** keenam keadaan lulus di Electron, tes hijau, screenshot gerbang lengkap.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keadaan atau nilai visual yang tidak diatur mockup;
- butuh migrasi;
- pemicu Cancelled butuh event backend baru;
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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gelombang 5. Batch 5A lajur C kartu: 7.2 dan 7.3 sudah merge; sesi ini 7.4, lalu 7.6c (kartu Plan). Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-10 — merge
PR 382 merge (e391d05e). CI hijau. Uji dan beda tersisa: lihat bagian Status PR dan tabel sub-phase di `docs/status/perbaikan-pasca-audit-14b.md`.
