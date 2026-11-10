# 14b 7.3 Kartu izin (Approval) (5A)

- Nama sesi: `p7-3-kartu-izin`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p7-3-kartu-izin`
- Batch: 5A (lajur C)
- PR: [#381](https://github.com/rafiraharja19/Works-AI-Agent/pull/381)

## Brief

Kerjakan sub-phase **7.3 Kartu izin (Approval)** di `apps/ui`, dengan backend kecil bila perlu.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Main harus memuat 7.2 (PR 373, 3ef3b344). Baca:
- `CLAUDE.md`;
- §7.3 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-gelombang-5-pasca-audit.md` (termasuk keputusan G5-5 sampai G5-8) dan "Aturan brief UI" di `docs/design/rencana-gelombang-4-pasca-audit.md`;
- `docs/design/apple-design.md`;
- mockup 0.2: Approval (command, command panjang) dan "Approval (file edit)". Cari dengan `node scripts/mockup-spec.mjs`; tampilan disetujui pemilik. Juga foto `docs/design/foto-pasca-audit/12-diff-warna.png`.
- Salin CSS dan markup kunci ke Status PR. Render acuan: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section <seksi> --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`.

**Berkas:**
- `apps/ui/src/components/question-card/question-card.tsx` (bagian approval);
- tokenizer syntax sederhana (berkas baru kecil bila perlu);
- pemanggil API persetujuan, `i18n.tsx`, tes unit;
- backend persetujuan untuk `scope=session` → `grant_session`, bila belum ada;
- skrip Electron baru `apps/desktop/test/p7-3-kartu-izin-interaksi.mjs`.
- Choice/Confirm (7.2) tidak diubah. Keadaan Answered/Expired/Cancelled dan pil tunggu adalah 7.4.

**Logika:** ikuti acuan §7.3 persis.
- Header 13px `--text-secondary`, ikon sesuai jenis aksi (terminal untuk command, file-diff untuk edit; jangan Shield). Kanan: "Expires in m:ss" 13px muted dengan ikon jam, tanpa warna warning.
- Tanpa separator. Deskripsi 13px secondary, jarak 4px dari header.
- Blok command bergaya editor:
  - nomor baris sticky, tanpa garis antar baris;
  - warna syntax per token;
  - max-height 128px, scrollbar tipis, padding-bottom 10px;
  - gradien pudar 16px dan baris "N lines · Copy" untuk command panjang.
- Approval file edit: diff dengan nomor lama/baru sticky. Baris dihapus `--bg-danger` dan tanda `−`, baris ditambah `--bg-success` dan tanda `+`. Ada baris "+N −M lines".
- Tiga opsi `.opt` bernomor (gaya 7.2): Allow once, Allow for this chat, Deny.
- "Allow for this chat" memanggil jalur persetujuan yang sama dengan `scope=session`; backend memanggil `grant_session`.
  - Untuk aksi tanpa jalur (shell tanpa jalur luar), cek apakah izin per-chat ada untuk tier itu.
  - Bila tidak ada, opsi disembunyikan untuk jenis itu dan dicatat di Status PR.
- Berat huruf 500 diizinkan (G5-5).

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka.
- Bila backend diubah: `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` 0 gagal, ditambah tes `scope=session`.
- Electron `p7-3-kartu-izin-interaksi.mjs`:
  - ketiga opsi;
  - command pendek dan panjang;
  - file edit;
  - akses luar folder kedua di chat yang sama tidak bertanya lagi setelah "Allow for this chat";
  - terang + gelap, 1280 dan 1712.
- Screenshot di `docs/status/uji-14b/p7-3/`, berdampingan dengan mockup.

**Selesai bila:** uji Electron lulus, tes hijau, screenshot gerbang lengkap.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keadaan atau nilai visual yang tidak diatur mockup;
- butuh migrasi;
- `grant_session` tidak ada dan butuh perubahan backend besar;
- lebih dari 8 berkas.

**Aturan:**
- DB nyata tidak disentuh. Pakai `WORKS_DATA_DIR` sementara dan `seed_ui_audit.py` (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`).
- Maksimal 1 Electron dari sesi ini.
- Jangan melonggarkan tes. Stage path eksplisit.
- Commit dengan `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji dan angka, path screenshot gerbang, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Mockup menang bila berbeda dengan `apple-design.md`; catat bedanya di Status PR. Nilai tanpa token memakai token terdekat.
- Lapor: nomor PR, ringkasan, beda tersisa, atau titik berhenti.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gelombang 5 batch 5A, lajur C kartu: 7.2 sudah merge (PR 373), sesi ini 7.3, lalu 7.4 dan 7.6c (kartu Plan). Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-10 — merge
PR 381 merge (158f68bb). CI hijau. Uji dan beda tersisa: lihat bagian Status PR dan tabel sub-phase di `docs/status/perbaikan-pasca-audit-14b.md`.
