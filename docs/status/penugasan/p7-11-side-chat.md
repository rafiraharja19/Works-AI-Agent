# 14b 7.11 Isi side chat (5B)

- Nama sesi: `p7-11-side-chat`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p7-11-side-chat`
- Batch: 5B (lajur E5)
- PR: [#392](https://github.com/rafiraharja19/Works-AI-Agent/pull/392)

## Brief

Kerjakan sub-phase **7.11 Isi side chat** di `apps/ui`.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §7.11 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-gelombang-5-pasca-audit.md` (keputusan G5-0 sampai G5-13) dan "Aturan brief UI" di `docs/design/rencana-gelombang-4-pasca-audit.md`;
- `docs/design/apple-design.md`;
- lembar spesifikasi seksi `side-chat` (`.tab`, `.sum`, `.scmp`, Expanded; cari dengan `node scripts/mockup-spec.mjs`). Salin CSS dan markup kunci ke Status PR. Render acuan: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section <seksi> --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`.

**Berkas:** komponen side chat (tab bar, isi, composer), `i18n.tsx`, tes unit, `apps/desktop/test/chat-16-lanjut-interaksi.mjs` (diperbarui).
- 7.10 (sitasi, PR 391) sudah merge. Jangan menyentuh `chat-actions.tsx` atau komponen Chapters (7.7 berjalan paralel).

**Logika (acuan §7.11):**
- Tab bar 46px tanpa garis bawah. Tab `.tab`: 30px, maks 150px, radius 8, 12px; aktif `--surface-1` dengan hairline; tombol × 18px.
- Ikon mata pada konteks "Reads".
- Bubble user `.sum`: `--surface-1`, radius 14, 13px.
- Jawaban serif 14px, line-height 1.6.
- Composer `.scmp` radius 14, placeholder "Reply in side chat…", ikon kirim-ke-main (`ti-corner-up-left`, lucide terdekat).
- Tombol Expand 640px ditambahkan. Menu tata letak yang ada (kiri/kanan/atas/bawah, Fill, Split, mengapung) **tetap** (amandemen A5); panel kanan 380px menjadi bawaan.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka. Catatan: `legacy-scripts > test-prism-language-map.mjs` gagal di worktree karena modul Prism tidak terpasang di sana; lulus di CI. Laporkan saja, jangan diubah.
- Electron: `chat-16-lanjut-interaksi` diperbarui untuk tampilan baru (asersi lama diganti yang setara, tidak dilonggarkan) dan hijau; tambah langkah Expand dan kirim-ke-main; terang + gelap, 1280 dan 1712. Screenshot di `docs/status/uji-14b/p7-11/`, berdampingan dengan mockup.

**Selesai bila:** `chat-16-lanjut-interaksi` hijau, tes unit hijau, screenshot gerbang lengkap.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keadaan atau nilai visual yang tidak diatur mockup;
- butuh migrasi;
- lebih dari 8 berkas.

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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gelombang 5. Batch 5B lajur E5: 7.10 sudah merge (PR 391); sesi ini 7.11. Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-10 — merge
PR 392 merge (2cc99f7f). CI hijau. Uji dan beda tersisa: lihat bagian Status PR dan tabel sub-phase di `docs/status/perbaikan-pasca-audit-14b.md`.
