# 14b 4.4 Menu

- Nama sesi: `p4-4-menu`
- Id sesi: `local_06867faf-c4fb-4dba-a97d-8ef56e521c10`
- Dimulai: 2026-11-08
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/fase-14b-p4-4-menu-1859a3`
- Batch: 4A gelombang 2 (bersama 4.5 dan 4.6; mulai setelah gelombang 1 merge)
- PR: [#331](https://github.com/rafiraharja19/Works-AI-Agent/pull/331) (MERGED)

## Brief

Kerjakan sub-phase **4.4 Menu** (UI, `apps/ui`).

Langkah awal: `git fetch origin`, kerja di branch worktree ini dari `origin/main` (harus sudah memuat 4.2 IconButton dan 4.3 Switch). Baca `CLAUDE.md`, §4.4 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`, `docs/design/rencana-gelombang-4-pasca-audit.md` ("Aturan brief UI"), dan `docs/design/apple-design.md`.

**Berkas:**
- `apps/ui/src/components/ui/dropdown-menu.tsx` (Radix; ±11 pemakai);
- tes menu (baru atau perluasan yang ada).
- Pemakai tidak diubah kecuali gaya lokal yang menimpa gaya baru; dicatat di PR.

**Acuan mockup** (`docs/design/mockup-14b-spec/side-chat.md`, menu ⋯ toolbar):
```css
.menu{position:absolute;top:42px;right:46px;width:250px;background:var(--surface-2);border:0.5px solid var(--border-strong);border-radius:12px;padding:6px;z-index:10}
.mi{display:flex;align-items:center;gap:10px;padding:7px 8px;border-radius:8px;font-size:13px;cursor:pointer}
.mi:hover{background:var(--surface-1)}
.mi i{font-size:16px;color:var(--text-secondary)}
.mi .tx{min-width:0;flex:1}
.mi kbd{margin-left:auto;font-family:var(--font-sans);font-size:11px;color:var(--text-muted)}
.mi small{display:block;font-size:11px;line-height:1.35;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sep{height:0.5px;background:var(--border);margin:4px 2px}
```
- Wadah: lebar 250px lewat prop (bawaan tetap lebar sekarang bila pemakai lama bergantung padanya), `--surface-2`, hairline-strong (utilitas 4.1), radius 12, padding 6, tanpa bayangan berat.
- Item: padding 7px 8px, radius 8, gap 10, 13px; ikon 16px `--text-secondary`; `kbd` (shortcut) kanan 11px muted; subjudul `small` 11px muted.
- Hover/sorot keyboard `--surface-1`. Separator 0.5px margin 4px 2px.
- z-index pakai skala `--z-menu` (4.8). Animasi buka (bila ada) pakai `lib/motion.ts` (4.7).
- Seksi `chat-changes.md` punya varian menu composer (gap 8, padding 6px 8px). Abaikan untuk 4.4; menu composer bukan bagian sub-phase ini.

**Logika:**
1. Gaya baru jadi bawaan untuk semua pemakai `DropdownMenu*`.
2. Tambah slot opsional untuk shortcut (`kbd`) dan subjudul bila belum ada; jangan ubah API yang dipakai.
3. Navigasi keyboard (panah, Enter, Esc, typeahead) tidak berubah.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run` (angka; `test-prism-language-map` gagal lokal sejak lama, tidak terkait).
- Tes keyboard unit: buka dengan Enter/Space, panah atas/bawah memindah sorot, Esc menutup dan fokus kembali ke pemicu.
- Tanpa Electron. Bila ingin, render seksi mockup acuan: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section side-chat --only mockup --widths 1280 --themes light,dark`.

**Selesai bila:** semua menu lama memakai gaya baru; tes keyboard hijau; typecheck/lint hijau.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keputusan visual yang tidak diatur mockup (mis. submenu, item destruktif, item terpilih/centang);
- pemakai lama rusak tata letaknya karena lebar 250px;
- lebih dari 2 berkas tambahan di luar brief.

**Aturan:**
- DB nyata tidak disentuh.
- Stage path eksplisit (jangan `git add -A`).
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Push, lalu buka PR ke `main`. Badan PR memuat bagian **Status**: uji (perintah + angka), beda tersisa, berkas di luar brief. Diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- JANGAN ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Jangan merge, dan jangan memantau CI dengan loop.
- Bila konflik, merge biasa `origin/main` (tanpa rebase/force push).
- Lapor ke main chat setelah push: nomor PR, ringkasan, beda tersisa.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gelombang 4 rencana perbaikan pasca-audit (batch 4A: sisa komponen dasar P4). Sudah di main: 4.1 token global, 4.7 motion, 4.8 skala z-index, dan (gelombang 1 batch ini) 4.2 IconButton, 4.3 Switch. 5.7 (isi menu ⋯) nanti memakai komponen ini. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-08
PR 331 merge (e321fd78). Beda tersisa: animasi buka masih kelas `animate-in` (belum `lib/motion.ts`); submenu/centang/destruktif belum diatur mockup.
