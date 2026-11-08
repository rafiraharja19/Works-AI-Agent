# 14b 4.3 Switch

- Nama sesi: `p4-3-switch`
- Id sesi: `local_dcb509e3-4ae7-4b7a-84e8-d95de3b5543c`
- Dimulai: 2026-11-08
- Cara mulai: user_asked
- Model / effort: claude-haiku-5-5 / medium
- Konteks: fresh
- Branch: `claude/fase-14b-p4-3-switch-a64984`
- Batch: 4A gelombang 1 (bersama 4.2 dan 3.7b)
- PR: [#327](https://github.com/rafiraharja19/Works-AI-Agent/pull/327) (MERGED)

## Brief

Kerjakan sub-phase **4.3 Switch** (UI, `apps/ui`).

Langkah awal: `git fetch origin`, kerja di branch worktree ini dari `origin/main`. Baca `CLAUDE.md`, §4.3 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`, dan `docs/design/rencana-gelombang-4-pasca-audit.md` ("Aturan brief UI").

**Berkas:**
- `apps/ui/src/components/ui/switch.tsx`;
- tes switch (baru atau perluasan `controls.test.tsx` / `controls-17a.test.tsx`).
- Pemakai (±20 berkas) tidak diubah kecuali untuk memilih varian kecil; bila perlu, dicatat di PR.

**Acuan mockup:**
- Bawaan (`docs/design/mockup-14b-spec/settings.md`, `.tg`):
  ```css
  .tg{width:32px;height:18px;border-radius:99px;background:var(--border-strong);position:relative;cursor:pointer;flex-shrink:0;transition:background .15s}
  .tg::after{content:"";position:absolute;left:2px;top:2px;width:14px;height:14px;border-radius:50%;background:#fff;transition:left .15s}
  .tg.on{background:var(--fill-accent)}
  ```
  Nyala: knob di left 16px.
- Kecil (`sidebar.md`, `.tg` di rail/menu): 28×16 radius 99, knob 12px, top/kanan 2px saat nyala (knob kiri 2px saat mati).
- Transisi `.15s`: pakai `DURATION_FAST` dari `apps/ui/src/lib/motion.ts` (4.7) atau CSS var yang setara.

**Logika:**
1. Tambah prop `size?: "default" | "sm"` (atau nama yang sudah dipakai di komponen). Bawaan tetap = 32×18.
2. Perilaku (klik, keyboard Space/Enter, disabled) tidak berubah.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run` (angka; `test-prism-language-map` gagal lokal sejak lama, tidak terkait).
- Tes unit: `role="switch"`, `aria-checked` berubah saat klik dan Space; varian `sm` punya ukuran kelas yang benar; disabled tidak berubah.
- Tanpa Electron.

**Selesai bila:** tes unit dan aksesibilitas hijau; typecheck/lint hijau.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keputusan visual yang tidak diatur mockup (mis. warna knob di tema gelap);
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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gelombang 4 rencana perbaikan pasca-audit (batch 4A: sisa komponen dasar P4). Sudah di main: 4.1 token global, 4.7 konstanta motion, 4.8 skala z-index. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Pesan lanjutan dari main chat

### 2026-11-08 — keputusan pemilik (warna)
Warna Switch ikuti mockup: knob `#fff` di kedua tema (token putih bila lint melarang literal), trek mati `--border-strong` (ganti `bg-switch-off`; hapus bila tak dipakai lagi), trek nyala tetap `--fill-accent`. Uji ulang, push ke branch yang sama, perbarui Status PR 327.

### 2026-11-08 — keputusan pemilik (kontras)
Trek mati `--border-strong` diterima mengikuti mockup walau kontras tema gelap ~1,85:1 (di bawah WCAG 1.4.11 3:1); dicatat sebagai beda tersisa. PR 327 tidak diubah lagi.
