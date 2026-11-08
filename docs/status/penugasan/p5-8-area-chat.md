# 14b 5.8 Area chat, rail melayang, side chat

- Nama sesi: `p5-8-area-chat`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium (rencana induk: Sonnet high; dijalankan medium, aturan gelombang 4)
- Konteks: fresh
- Branch: `fase-14b-p5-8-area-chat`
- Batch: 4B lajur E (membuka lajur S 5.6/5.7 dan batch 4C)
- PR: (belum)

## Brief

Kerjakan sub-phase **5.8 Area chat, rail melayang, side chat (Revisi 1)** (UI, `apps/ui`). Bila ternyata terlalu berat untuk satu PR, berhenti dan minta main chat memecahnya.

Langkah awal: `git fetch origin`, lalu `git merge --ff-only origin/main` (atau reset branch baru ke `origin/main` bila belum ada komit). Branch harus memuat batch 4A (PR 327–332, termasuk 4.6 `InspectorCard`). Baca `CLAUDE.md`, §5.8 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`, `docs/design/rencana-gelombang-4-pasca-audit.md` ("Aturan brief UI", batch 4B), dan `docs/design/apple-design.md`.

**Berkas:**
- `apps/ui/src/routes/chat.tsx` (tata letak area chat, kolom gulir, footer composer);
- `apps/ui/src/components/inspector/session-rail.tsx` (wadah rail `SessionRail`, `SESSION_RAIL_WIDTH_PX`; ±baris 48);
- wadah side chat: `apps/ui/src/components/side-chat-layout.tsx` / `chat-side-chat.tsx`;
- `apps/ui/src/styles.css` bila perlu var `--insw`;
- tes terkait (`session-rail*.test.tsx`, `side-chat-layout.test.tsx`, `chat-side-chat.test.tsx`).
- Isi kartu rail (P6), toolbar (5.6), dan menu tata letak side chat (amandemen A6: menu tetap) TIDAK diubah.

**Acuan mockup** (`docs/design/mockup-14b-spec/side-chat.md`, v3; `sidebar.md` untuk animasi kartu):
```css
.area{flex:1;position:relative;min-width:0;--insw:282px}
.area.noins{--insw:0px}
.scroll{position:absolute;inset:0;overflow-y:auto;padding:8px calc(var(--insw) + 24px) 140px 24px;scroll-behavior:smooth;transition:padding .25s cubic-bezier(.2,0,0,1)}
.col{max-width:620px;margin:0 auto}
.ins{position:absolute;top:4px;right:18px;width:258px;display:flex;flex-direction:column;gap:8px;z-index:3;transition:opacity .25s,transform .25s cubic-bezier(.2,0,0,1)}
.area.noins .ins{opacity:0;transform:translateX(24px);pointer-events:none}
.foot{position:absolute;left:0;bottom:0;right:calc(var(--insw) + 10px);padding:24px 24px 14px;background:linear-gradient(to bottom,transparent,var(--surface-2) 40%);transition:right .25s cubic-bezier(.2,0,0,1)}
.side{width:0;flex-shrink:0;overflow:hidden;border-left:0.5px solid transparent;display:flex;flex-direction:column;background:var(--surface-2);transition:width .25s cubic-bezier(.2,0,0,1)}
.side.open{width:380px;border-left-color:var(--border)}
.side.wide{width:640px}
.side-in{width:380px;min-width:380px;height:100%;display:flex;flex-direction:column;transform:translateX(24px);opacity:0;transition:transform .25s cubic-bezier(.2,0,0,1),opacity .25s}
.side.wide .side-in{width:640px;min-width:640px}
.side.open .side-in{transform:none;opacity:1}
/* sidebar.md: kartu rail masuk bertahap */
.card{opacity:0;transform:translateX(24px);transition:opacity .25s ease,transform .25s cubic-bezier(.2,.8,.2,1)}
.ins.open .card{opacity:1;transform:none}
.ins.open .card:nth-child(2){transition-delay:.03s} /* dan seterusnya: stagger 30ms */
```
- `--insw` 282px saat rail terbuka, 0 saat tertutup. Padding kanan kolom gulir = `--insw + 24px`.
- Kolom jawaban maks 620px di tengah.
- Rail: absolut `top:4px; right:18px; width:258px`, gap 8, **tanpa latar dan tanpa `border-l`** (kartu mengambang di atas `--surface-2` = `bg-background`). Tertutup: opacity 0, `translateX(24px)`, `pointer-events:none`.
- Kartu masuk bertahap: stagger `STAGGER` (30ms) dari `lib/motion.ts`.
- Side chat: kolom paling kanan, lebar 0 → 380px (Expand 640px), hairline kiri saat terbuka; isi masuk dari `translateX(24px)` + opacity 0.
- Footer composer: absolut `bottom:0; right:calc(var(--insw) + 10px)`, gradien `transparent → --surface-2 40%`.
- Semua durasi/easing dari `lib/motion.ts` (`DURATION_BASE`, `--ease-standard`); `motion.test.ts` melarang nilai lain. Hormati `prefers-reduced-motion`. z-index dari skala `--z-*` (4.8: `--z-rail`, `--z-sidechat`).

**Logika:**
1. Toggle rail yang ada tetap (state `readRailOpen`/`writeRailOpen`); hanya tata letak yang berubah.
2. Side chat tidak menimpa rail: saat side chat terbuka, rail tetap di area chat (kiri side chat).
3. Gulir ke jawaban terakhir (2.5, `turn-spacer`) dan lebar sidebar (2.6) tetap benar.
4. **Crash #185**: lebar 1488–1712 pernah crash karena `ChatExplainGutter`. Uji khusus lebar itu; bila crash muncul, berhenti dan lapor (jangan menambal di luar brief).

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run` (angka; `test-prism-language-map` gagal lokal sejak lama, tidak terkait).
- Electron (`WORKS_DATA_DIR` sementara + seed `seed_ui_audit.py`) di lebar **1280 / 1488 / 1712 / 1920**, terang + gelap: rail mengambang (tanpa latar/border), kolom bergeser mulus saat rail dibuka/tutup, side chat 380/640 tidak menimpa rail, footer composer mengikuti `--insw`, tanpa crash. Tes interaksi yang ada (`activity-interaksi`, `chat-16-lanjut-interaksi`, `side-chat-interaksi`) tetap lulus. Screenshot di `docs/status/uji-14b/p5-8/`.
- Gerbang 1.2: `cd apps/desktop && node scripts/gerbang-mockup.mjs --list`; seksi `side-chat`. Bila sisi Works belum punya skrip langkah, render `--only mockup --widths 1280,1712 --themes light,dark` dan sandingkan dengan screenshot Works sendiri. Path gambar di Status PR.

**Selesai bila:** uji Electron di 1280/1488/1712/1920 terang dan gelap: rail mengambang, kolom bergeser mulus, side chat tidak menimpa rail, tanpa crash; tes hijau.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keputusan visual yang tidak diatur mockup (mis. rail di layar sempit < 1280, rail + side chat 640 di 1280);
- crash #185 muncul lagi;
- isi kartu Output perlu dipindah (milik 6.1, bukan 5.8);
- perlu menyentuh berkas 5.1 (`lib/app-shell.tsx`, `app-sidebar.tsx`, `app-toolbar.tsx`) yang sedang dikerjakan paralel;
- lebih dari 2 berkas tambahan di luar brief.

**Aturan:**
- DB nyata tidak disentuh: uji memakai `WORKS_DATA_DIR` sementara.
- Stage path eksplisit (jangan `git add -A`).
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Push, lalu buka PR ke `main`. Badan PR memuat bagian **Status**: uji (perintah + angka per lebar), bukti (path screenshot), beda tersisa, berkas di luar brief. Diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- JANGAN ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Jangan merge, dan jangan memantau CI dengan loop.
- Bila konflik, merge biasa `origin/main` (tanpa rebase/force push).
- Lapor ke main chat setelah push: nomor PR, ringkasan, beda tersisa.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gelombang 4 rencana perbaikan pasca-audit, batch 4B (shell P5): lajur A sidebar (5.1 berjalan paralel di `lib/app-shell.tsx`/`app-sidebar.tsx`/`app-toolbar.tsx`), lajur E = sub-phase ini, lajur S (5.6 toolbar, 5.7 menu ⋯) mulai setelah 5.8 merge. Sudah di main: P4 lengkap (token, IconButton, Switch, Menu, Segmented, `InspectorCard` 4.6, motion 4.7, z-index 4.8). Crash #185 (ChatExplainGutter di 1488–1712px) tercatat; pemilik memilih tanpa hotfix, tunggu 14b. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-08
PR 337 merge (67245329). Keputusan pemilik: dua keadaan yang tidak diatur mockup (1280 + rail + side chat 640; layar < 1280) digambar dulu di mockup (sub-phase 5.8a, `p5-8a-mockup-sempit.md`).
