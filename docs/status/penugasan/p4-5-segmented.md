# 14b 4.5 Segmented control

- Nama sesi: `p4-5-segmented`
- Id sesi: `local_9120d5a6-c359-4a57-b675-cb845751a555`
- Dimulai: 2026-11-08
- Cara mulai: user_asked
- Model / effort: claude-haiku-5-5 / medium
- Konteks: fresh
- Branch: `claude/fase-14b-p4-5-segmented-c39e9c`
- Batch: 4A gelombang 2 (bersama 4.4 dan 4.6; mulai setelah gelombang 1 merge)
- PR: [#330](https://github.com/rafiraharja19/Works-AI-Agent/pull/330) (MERGED)

## Brief

Kerjakan sub-phase **4.5 Segmented control** (UI, `apps/ui`).

Langkah awal: `git fetch origin`, kerja di branch worktree ini dari `origin/main`. Baca `CLAUDE.md`, §4.5 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`, dan `docs/design/rencana-gelombang-4-pasca-audit.md` ("Aturan brief UI").

**Berkas:**
- `apps/ui/src/components/ui/segmented-control.tsx` (sudah ada, di atas Radix RadioGroup; ±9 pemakai). Jangan buat `segmented.tsx` baru.
- tes segmented (baru atau perluasan yang ada).
- Pemakai tidak diubah kecuali untuk memilih varian; dicatat di PR.

**Acuan mockup:**
- Bawaan (`docs/design/mockup-14b-spec/sidebar-kanal.md`, `.seg`):
  ```css
  .seg{display:flex;gap:2px;padding:2px;background:var(--surface-0);border-radius:8px}
  .seg button{flex:1;border:0;font-size:11px;padding:4px 2px;border-radius:6px;min-height:0;background:transparent;color:var(--text-secondary)}
  .seg button.on{background:var(--surface-2);color:var(--text-primary)}
  ```
  (Margin `2px 6px 6px` milik pemakai sidebar di 5.4, bukan komponen.)
- Varian `inbox` (`inbox.md`, `.seg`):
  ```css
  .seg{display:flex;gap:2px;background:var(--surface-1);border-radius:9px;padding:2px}
  .seg span{font-size:12px;padding:4px 12px;border-radius:7px;color:var(--text-secondary);cursor:pointer}
  .seg span.on{background:var(--surface-2);color:var(--text-primary);border:0.5px solid var(--border)}
  ```
- Padanan warna: `--surface-0` = `bg-surface-2`, `--surface-1` = `bg-surface`/`bg-card`, `--surface-2` = `bg-background` (tabel "Peta warna" rencana induk).

**Logika:**
1. Tambah prop `variant?: "default" | "inbox"`. Bawaan mengikuti `.seg` sidebar-kanal.
2. Radix tetap dipakai, jadi panah kiri/kanan dan pembaca layar tidak berubah.
3. Label panjang: satu baris dengan ellipsis.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run` (angka; `test-prism-language-map` gagal lokal sejak lama, tidak terkait).
- Tes unit + keyboard: panah kanan/kiri memindah pilihan dan memanggil `onChange`; varian `inbox` punya kelas yang benar; `aria-checked` sesuai.
- Tanpa Electron.

**Selesai bila:** tes unit dan keyboard hijau; typecheck/lint hijau.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keputusan visual yang tidak diatur mockup;
- pemakai lama rusak tata letaknya karena `flex:1`;
- lebih dari 2 berkas tambahan di luar brief.

**Aturan:**
- DB nyata tidak disentuh.
- Stage path eksplisit (jangan `git add -A`).
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>`.
- Push, lalu buka PR ke `main`. Badan PR memuat bagian **Status**: uji (perintah + angka), beda tersisa, berkas di luar brief. Diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- JANGAN ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Jangan merge, dan jangan memantau CI dengan loop.
- Bila konflik, merge biasa `origin/main` (tanpa rebase/force push).
- Lapor ke main chat setelah push: nomor PR, ringkasan, beda tersisa.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gelombang 4 rencana perbaikan pasca-audit (batch 4A: sisa komponen dasar P4). Sudah di main: 4.1 token global, 4.7 motion, 4.8 skala z-index. 5.4 (filter kanal sidebar) nanti memakai varian bawaan. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Keputusan pemilik

### 2026-11-08
Gaya mockup (11px, tinggi ~20px, tanpa border, aktif tidak tebal) dipakai untuk semua 9 pemakai lama, walau target klik di bawah 24px. PR 330 tidak diubah. CI ui-desktop pertama gagal `timeout CDP Page.captureScreenshot` di `activity-interaksi` (tidak terkait); dijalankan ulang.
