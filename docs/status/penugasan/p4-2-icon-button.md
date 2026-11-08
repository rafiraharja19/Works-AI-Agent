# 14b 4.2 IconButton

- Nama sesi: `p4-2-icon-button`
- Id sesi: `local_5d06c130-79de-40dd-be4e-31a6b51ebb63`
- Dimulai: 2026-11-08
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/fase-14b-p4-2-icon-button-0ef7eb`
- Batch: 4A gelombang 1 (bersama 4.3 dan 3.7b)
- PR: [#328](https://github.com/rafiraharja19/Works-AI-Agent/pull/328) (MERGED)

## Brief

Kerjakan sub-phase **4.2 IconButton** (UI, `apps/ui`).

Langkah awal: `git fetch origin`, kerja di branch worktree ini dari `origin/main`. Baca `CLAUDE.md`, §4.2 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`, `docs/design/rencana-gelombang-4-pasca-audit.md` (bagian "Aturan brief UI"), dan `docs/design/apple-design.md`.

**Berkas:**
- `apps/ui/src/components/icon-button.tsx` (bukan `components/ui/`; rencana induk salah tulis path);
- tes IconButton (baru atau perluasan yang ada);
- pemakai lama (±32 berkas) hanya bila perlu, dan dicatat di PR.

**Acuan mockup** (`docs/design/mockup-14b-spec/sidebar.md` dan `chat-stream.md`, selector `.ib`):
```css
.ib{width:30px;height:30px;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;color:var(--text-secondary);cursor:pointer;position:relative;border:none;background:none;padding:0}
.ib i{font-size:17px}
.ib:hover,.ib.on{background:var(--surface-1)}
/* chat-stream: */ .ib:hover{background:var(--surface-1);color:var(--text-primary)}
```
- Ukuran `toolbar` 30×30, radius 7, ikon 16–17px. Ukuran `row` 28×28, ikon 15px.
- Warna `--text-secondary`. Hover dan `pressed` (`.on`) = latar `--surface-1`, teks `--text-primary`.
- Tanpa lift, scale (kecuali `:active` scale .98 dari 4.1), atau shadow. Fokus memakai ring fokus global (4.1).
- Padanan warna mockup → Works: tabel "Peta warna" di rencana induk dan tabel padanan di `apple-design.md` (4.1). `--surface-1` = `bg-surface`/`bg-card`.

**Logika:**
1. Petakan ukuran lama (`sm` 28, `md` 32) ke ukuran baru (`row` 28, `toolbar` 30). Pertahankan nama prop lama bila mengganti nama memaksa ubah banyak pemakai; catat pemetaannya di PR.
2. Varian `secondary`/`primary` tetap ada; hanya `plain` yang mengikuti `.ib`. Bila varian lain ternyata harus berubah, berhenti dan tanya.
3. Tidak ada perubahan perilaku (tooltip, `aria-label`, `pressed` → `aria-pressed`).

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run` (sebutkan angka; `test-prism-language-map` gagal lokal sejak lama, tidak terkait).
- Tes unit: semua ukuran/varian render; kelas hover/pressed sesuai.
- Electron (`WORKS_DATA_DIR` sementara, terang + gelap): screenshot toolbar halaman chat **sebelum** (dari `origin/main`) dan **sesudah**. Simpan di `docs/status/uji-14b/p4-2/`.
- Gerbang 1.2: `cd apps/desktop && node scripts/gerbang-mockup.mjs --list`. Seksi `chat-stream` belum punya skrip langkah Works; jalankan `--section chat-stream --only mockup --widths 1280,1712 --themes light,dark` untuk PNG acuan, lalu sandingkan dengan screenshot Works sendiri. Path gambar di bagian Status PR.

**Selesai bila:** semua pemakai lama tetap render (tes unit hijau); screenshot toolbar sebelum/sesudah dan gerbang ada di repo; typecheck/lint/vitest hijau (kecuali prism pra-ada).

**Titik berhenti (berhenti dan lapor ke main chat):**
- keputusan visual yang tidak diatur mockup;
- lebih dari 2 berkas tambahan di luar brief (berkas pemakai IconButton yang hanya ganti nama prop tidak dihitung, tetapi didaftar);
- varian `secondary`/`primary` perlu diubah.

**Aturan:**
- DB nyata tidak disentuh: uji memakai `WORKS_DATA_DIR` sementara.
- Stage path eksplisit (jangan `git add -A`).
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Push, lalu buka PR ke `main`. Badan PR memuat bagian **Status**: uji (perintah + angka), bukti (path screenshot), beda tersisa, berkas di luar brief. Diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- JANGAN ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Jangan merge, dan jangan memantau CI dengan loop.
- Bila konflik, merge biasa `origin/main` (tanpa rebase/force push).
- Lapor ke main chat setelah push: nomor PR, ringkasan, beda tersisa.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gelombang 4 rencana perbaikan pasca-audit (batch 4A: sisa komponen dasar P4). Sudah di main: 4.1 token global (fokus/tekan, hairline, radius), 4.7 konstanta motion `apps/ui/src/lib/motion.ts`, 4.8 skala z-index `--z-*`. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Keputusan pemilik

### 2026-11-08
Radius 8px (token kontrol) diterima; beda 1px dari mockup (7px) dicatat sebagai beda tersisa. PR 328 tidak diubah.
