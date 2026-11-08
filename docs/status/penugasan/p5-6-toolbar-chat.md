# 14b 5.6 Toolbar halaman chat

- Nama sesi: `p5-6-toolbar-chat`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p5-6-toolbar-chat`
- Batch: 4B lajur S (pertama; 5.7 menyusul setelah merge)
- PR: (belum)

## Brief

Kerjakan sub-phase **5.6 Toolbar halaman chat (Revisi 2, K6)** (UI, `apps/ui`).

Langkah awal: `git fetch origin`, lalu `git merge --ff-only origin/main` (atau reset branch baru ke `origin/main` bila belum ada komit). Branch harus memuat 5.8 (PR 337) dan P4 (4.2 IconButton, 4.4 Menu). Baca `CLAUDE.md`, §5.6 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`, `docs/design/rencana-gelombang-4-pasca-audit.md` ("Aturan brief UI", batch 4B), dan `docs/design/apple-design.md`.

**Berkas:**
- `apps/ui/src/components/chat-toolbar-actions.tsx` (+ `chat-toolbar-actions.test.tsx`);
- header halaman chat di `apps/ui/src/routes/chat.tsx` (judul, badge Mode) — hanya bagian header;
- `apps/ui/src/lib/api.ts` hanya bila perlu fungsi klien `POST /api/browser/show` (3.8) yang belum ada.
- Isi menu ⋯ BUKAN bagian 5.6 (itu 5.7); tombol ⋯ tetap membuka menu yang ada.
- Jangan sentuh `lib/app-shell.tsx`, `app-sidebar.tsx`, `app-toolbar.tsx` (lajur A, PR 335 masih terbuka), kecuali hanya untuk menghapus tombol sidebar di kiri judul bila tombol itu dirender di sana; bila begitu, berhenti dan lapor dulu.

**Acuan mockup** (`docs/design/mockup-14b-spec/side-chat.md`, toolbar `.tb`; hasil 0.3):
```css
.tb{height:46px;display:flex;align-items:center;gap:2px;padding:0 10px;flex-shrink:0;position:relative}
.ttl{font-weight:500;margin-left:6px;white-space:nowrap}
.mode{margin-left:8px;font-size:11px;line-height:1.5;padding:1px 8px;border-radius:99px;background:var(--surface-1);color:var(--text-secondary)}
.mode.plan{color:var(--text-accent)}
.ib .dot{position:absolute;top:5px;right:5px;width:6px;height:6px;border-radius:50%;background:var(--text-warning)}
```
```html
<div class="tb">
<span class="ttl">Migrasi data ke SQLite</span><span class="mode" id="mode">Ask</span>
<span style="margin-left:auto"></span>
<button class="ib" aria-label="Show browser" title="Show browser"><i class="ti ti-world"></i></button>
<button class="ib" aria-label="Open work folder" title="Open work folder"><i class="ti ti-folder"></i></button>
<button class="ib" aria-label="Open terminal" title="Open terminal"><i class="ti ti-terminal-2"></i></button>
<button class="ib" id="moreBtn" aria-label="More" title="More"><i class="ti ti-dots"></i></button>
<button class="ib on" id="insBtn" aria-label="Toggle session rail" title="Toggle session rail"><i class="ti ti-layout-sidebar-right"></i><span class="dot" id="actDot"></span></button>
</div>
```
- `.tb` 46px, gap 2, padding 0 10px, **tanpa `border-b`**. Tombol memakai IconButton ukuran `toolbar` 30×30 (4.2).

**Logika:**
- Kiri: judul, lalu badge Mode dari query `["work-mode"]` (sumber tunggal, 2.4). Mode plan berwarna accent.
- Kanan berurutan:
  1. Globe (`Show browser`): `POST /api/browser/show` (3.8). Galat 409 `browser_disabled` / `browser_personal_mode`: notifikasi berkode yang ada (tidak menyalakan otomatis).
  2. Folder (`Open work folder`): `window.works.openFolder(work_folder)` (IPC 3.9). Nonaktif + tooltip "Choose a work folder" bila folder kerja kosong (data dari API folder kerja 3.1).
  3. Terminal (`Open terminal`): `window.works.openTerminal(work_folder)`; aturan nonaktif sama.
  4. ⋯ (menu yang ada).
  5. Toggle rail paling kanan, `pressed` saat rail terbuka, dengan titik aktivitas (`.dot` warning) bila ada run berjalan.
- Hapus tombol Side chat luar (`chat-toolbar-actions.tsx:28`; Side chat tetap lewat menu ⋯ dan `Ctrl+;`) dan tombol sidebar di kiri judul.
- Mode web/remote (tanpa `window.works`): Folder dan Terminal nonaktif dengan tooltip yang sama.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run` (angka; `test-prism-language-map` gagal lokal sejak lama, tidak terkait).
- Tes unit: urutan tombol; nonaktif saat folder kosong; titik aktivitas; badge Mode plan.
- Electron (`WORKS_DATA_DIR` sementara + seed `seed_ui_audit.py`, folder kerja sementara, terang + gelap, 1280 dan 1712): klik kelima tombol (browser show dengan backend uji/palsu; folder dan terminal pada folder sementara, proses anak terminal ditutup setelah diverifikasi; ⋯ membuka menu; toggle rail). Screenshot di `docs/status/uji-14b/p5-6/`.
- Gerbang 1.2: seksi `side-chat` (`node scripts/gerbang-mockup.mjs --list`; bila sisi Works belum ada, `--only mockup` lalu sandingkan dengan screenshot sendiri). Path di Status PR.

**Selesai bila:** uji Electron mengklik kelima tombol; screenshot gerbang; tes hijau.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keputusan visual yang tidak diatur mockup;
- data folder kerja / status run tidak tersedia di halaman chat;
- perlu menyentuh berkas lajur A (lihat di atas);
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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gelombang 4 batch 4B (shell P5). Sudah di main: P4 lengkap, P3 (3.1 folder kerja, 3.8 `POST /api/browser/show`, 3.9 IPC `openFolder`/`openTerminal`/`pickFolder`), 5.8 area chat + rail melayang (PR 337). Lajur A (5.1 sidebar, PR 335) masih terbuka di `lib/app-shell.tsx`/`app-sidebar.tsx`/`app-toolbar.tsx`. 5.7 (isi menu ⋯) menyusul setelah 5.6 merge. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Pesan lanjutan dari main chat

### 2026-11-08 — titik berhenti lajur A
Sesi berhenti: tombol sidebar dan border header ada di `AppToolbar` (lajur A, PR 335 terbuka). Main chat memilih A: tunggu PR 335 merge, lalu merge `origin/main` dan kerjakan 5.6; `AppToolbar` boleh disentuh sebatas kebutuhan 5.6 (dicatat di PR).

### 2026-11-08 — aba-aba lanjut
PR 335 merge (143d2457). Merge `origin/main`, kerjakan 5.6; `AppToolbar` hanya: hapus tombol sidebar kiri judul dan `border-b` header; tombol lipat/toggle rail 5.1 tidak diubah.

### 2026-11-08 — keputusan pemilik (PR 339)
Judul toolbar ikut mockup 500 lewat satu token tipografi baru (bukan `font-medium` bebas). Badge Mode tetap label Works ("Manual"/"Auto"/"Plan"), bukan "Ask".
