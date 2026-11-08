# 14b 5.1 Wadah sidebar dan rail

- Nama sesi: `p5-1-wadah-sidebar`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p5-1-wadah-sidebar`
- Batch: 4B lajur A (pertama; 5.2–5.5 menyusul berurutan)
- PR: (belum)

## Brief

Kerjakan sub-phase **5.1 Wadah sidebar dan rail (Revisi 7)** (UI, `apps/ui`).

Langkah awal: `git fetch origin`, lalu `git merge --ff-only origin/main` (atau reset branch baru ke `origin/main` bila belum ada komit). Branch harus memuat batch 4A (PR 327–332). Baca `CLAUDE.md`, §5.1 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`, `docs/design/rencana-gelombang-4-pasca-audit.md` ("Aturan brief UI", batch 4B), dan `docs/design/apple-design.md`.

**Berkas:**
- `apps/ui/src/lib/app-shell.tsx` (mode expanded/rail/hidden sudah ada: `cycleMode`, `SIDEBAR_RAIL_KEY`);
- `apps/ui/src/components/app-sidebar.tsx` (wadah, `NavContent` dengan prop `rail`);
- `apps/ui/src/components/app-toolbar.tsx` (toggle toolbar);
- tes (`app-shell.test.tsx`, `app-sidebar.test.tsx`, `app-toolbar.test.tsx`).
- Isi baris nav (5.2), Recents/grup (5.3), filter kanal (5.4), baris riwayat (5.5) BUKAN bagian 5.1.

**Acuan mockup** (`docs/design/mockup-14b-spec/sidebar.md` dan `sidebar-kanal.md`):
```css
.sb{width:240px;flex-shrink:0;background:var(--surface-1);border-right:0.5px solid var(--border);display:flex;flex-direction:column;padding:10px 8px;gap:2px;transition:width .25s ease}
.sb.rail{width:56px}
.rail .lbl,.sb.rail .rec,.sb.rail .badge{display:none}
/* sidebar-kanal: */
.rail .row{padding:0;width:36px;height:36px;justify-content:center;position:relative}
.rail .bd{position:absolute;top:2px;right:0}
```
- Lebar 240px (expanded) dan 56px (rail), latar `--surface-1` (= `bg-surface`), hairline kanan (utilitas 4.1), padding 10px 8px, gap 2.
- Transisi lebar `.25s`: `DURATION_BASE` + `--ease-standard` dari `lib/motion.ts` (4.7; `motion.test.ts` melarang easing lain). Hormati `prefers-reduced-motion`.
- Rail: label, Recents, dan badge teks disembunyikan; baris 36×36 terpusat; badge jadi titik/angka di `top:2px; right:0`.

**Logika:**
1. Tombol lipat di header sidebar dan toggle di toolbar berpindah expanded ↔ rail.
2. `Ctrl+\` tetap bersiklus expanded → rail → hidden. Mode tersimpan seperti sekarang (kunci localStorage yang ada).
3. Layar sempit (overlay) tidak berubah perilakunya.
4. Kolom chat tidak melompat saat lebar sidebar berubah.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run` (angka; `test-prism-language-map` gagal lokal sejak lama, tidak terkait).
- Tes unit: tombol lipat/toggle expanded ↔ rail; `Ctrl+\` tiga keadaan; mode tersimpan.
- Electron (`WORKS_DATA_DIR` sementara + seed `seed_ui_audit.py`, terang + gelap, 1280 dan 1712): rail 56px dengan ikon dan badge, animasi lebar, tanpa lompatan kolom chat (ukur posisi kolom sebelum/sesudah). Screenshot di `docs/status/uji-14b/p5-1/`.
- Gerbang 1.2: `cd apps/desktop && node scripts/gerbang-mockup.mjs --list`; seksi `sidebar` / `sidebar-kanal`. Bila sisi Works belum punya skrip langkah, render `--only mockup` lalu sandingkan dengan screenshot Works sendiri. Path gambar di Status PR.

**Selesai bila:** uji Electron di 1280/1712 menunjukkan rail 56px dengan ikon dan badge, animasi lebar, dan tanpa lompatan kolom chat; tes hijau.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keputusan visual yang tidak diatur mockup (mis. letak tombol lipat di header, bentuk badge rail);
- perlu mengubah berkas milik 5.2–5.5 (`sidebar-recents.tsx`) atau 5.8 (`routes/chat.tsx`, `session-rail.tsx`);
- lebih dari 2 berkas tambahan di luar brief.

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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gelombang 4 rencana perbaikan pasca-audit, batch 4B (shell P5) dengan tiga lajur: A sidebar (5.1 → 5.5 berurutan), E area chat (5.8), S toolbar (5.6 → 5.7 setelah 5.8). Sudah di main: P4 lengkap (4.1 token, 4.2 IconButton, 4.3 Switch, 4.4 Menu, 4.5 Segmented, 4.6 Kartu rail, 4.7 motion, 4.8 z-index). Sesi 5.8 berjalan paralel di `routes/chat.tsx` / `session-rail.tsx`; jangan sentuh berkas itu. Keputusan pemilik sebelumnya: radius tanpa token diganti token terdekat. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Keputusan pemilik

### 2026-11-08
PR 335 ditahan. Dua keputusan visual di luar mockup (tombol lipat `PanelLeftClose` di kanan header dan tidak tampil di rail; badge rail angka 16px) harus digambar di mockup dulu (sub-phase 5.1a, `p5-1a-mockup-lipat.md`). Badge: pemilik condong ke angka 16px. Setelah mockup disetujui, sesi ini menyesuaikan PR 335.

## Pesan lanjutan dari main chat

### 2026-11-08 — sesuaikan ke mockup 5.1a (PR 336 merge d75ee65e)
Merge `origin/main`; tombol lipat tetap di kanan header saat expanded, tambah tombol buka (`PanelLeftOpen`) di bawah logo di mode rail (36×36); badge Inbox rail biru solid teks putih 16px `top:2px; right:0`; tes unit tombol buka; uji Electron ulang + screenshot `docs/status/uji-14b/p5-1/`; perbarui Status PR 335.

### 2026-11-08 — merge
PR 335 merge (143d2457) setelah penyesuaian ke mockup 5.1a dan CI hijau.
