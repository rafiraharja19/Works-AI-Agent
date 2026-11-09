# 14b 5.2 Baris nav sidebar

- Nama sesi: `p5-2-baris-nav`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-haiku-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p5-2-baris-nav`
- Batch: 4B lajur A (setelah 5.1 merge; 5.3 menyusul)
- PR: (belum)

## Brief

Kerjakan sub-phase **5.2 Baris nav sidebar** (UI, `apps/ui`).

Langkah awal: `git fetch origin`, lalu `git merge --ff-only origin/main` (atau reset branch baru ke `origin/main` bila belum ada komit). Branch harus memuat 5.1 (PR 335) dan 5.1a (PR 336). Baca `CLAUDE.md`, §5.2 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`, dan `docs/design/rencana-gelombang-4-pasca-audit.md` ("Aturan brief UI").

**Berkas:**
- `apps/ui/src/components/app-sidebar.tsx` (komponen `NavContent`, baris nav, logo);
- `apps/ui/src/components/app-sidebar.test.tsx`;
- `apps/ui/src/components/ui/row-classes.ts` hanya bila kelas baris nav berasal dari sana (catat di PR).
- Recents/grup (5.3), filter kanal (5.4), baris riwayat (5.5), wadah dan mode rail (5.1) TIDAK diubah.

**Acuan mockup** (`docs/design/mockup-14b-spec/sidebar.md`):
```css
.row{display:flex;align-items:center;gap:10px;height:34px;padding:0 10px;border-radius:8px;color:var(--text-secondary);white-space:nowrap;overflow:hidden;cursor:pointer}
.row i{font-size:18px;flex-shrink:0}
.row:hover,.row.act{background:var(--surface-0)}
.badge{margin-left:auto;font-size:11px;background:#0a84ff;color:#fff;border-radius:99px;padding:0 6px}
```
- Baris 34px, padding 0 10px, radius 8 (token kontrol), gap 10, ikon 18px, teks `--text-secondary`.
- Hover dan aktif `--surface-0` (= `bg-surface-2`); aktif teks `--text-primary`, **tidak tebal**.
- Badge Inbox: ikuti seksi `sidebar` mockup yang sudah disetujui (5.1a: biru solid teks putih 11px). Catatan: rencana induk §5.2 menulis badge tinted `--bg-accent`; mockup (sumber kebenaran) yang menang — badge solid.
- Logo 24px radius 6 (token terdekat bila tak ada; keputusan pemilik: radius tanpa token → token terdekat), latar accent, huruf 13/600.
- Hint "Ctrl K" di kanan baris Search, 11px muted. Mode rail: hint disembunyikan.

**Logika:** hanya gaya; navigasi, shortcut, dan perilaku rail (5.1) tidak berubah.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run` (angka; `test-prism-language-map` gagal lokal sejak lama, tidak terkait).
- Tes unit: kelas baris aktif tidak tebal; hint Ctrl K ada di expanded, tidak di rail.
- Electron (`WORKS_DATA_DIR` sementara + seed, terang + gelap, 1280 dan 1712): screenshot sidebar expanded dan rail. Simpan di `docs/status/uji-14b/p5-2/`.
- Gerbang 1.2: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section sidebar --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`, sandingkan dengan screenshot Works. Path di Status PR.

**Selesai bila:** screenshot gerbang seksi `sidebar` terang dan gelap; tes hijau.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keputusan visual yang tidak diatur mockup;
- perlu mengubah perilaku rail/tombol lipat 5.1;
- lebih dari 2 berkas tambahan di luar brief.

**Aturan:**
- DB nyata tidak disentuh: uji memakai `WORKS_DATA_DIR` sementara.
- Stage path eksplisit (jangan `git add -A`).
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>`.
- Push, lalu buka PR ke `main`. Badan PR memuat bagian **Status**: uji (perintah + angka), bukti (path screenshot), beda tersisa, berkas di luar brief. Diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- JANGAN ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Jangan merge, dan jangan memantau CI dengan loop.
- Bila konflik, merge biasa `origin/main` (tanpa rebase/force push).
- Lapor ke main chat setelah push: nomor PR, ringkasan, beda tersisa.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gelombang 4 batch 4B (shell P5), lajur A sidebar berurutan 5.1 → 5.5. Sudah di main: 5.1 wadah sidebar/rail (PR 335) dan mockup 5.1a (PR 336: tombol buka di rail, badge rail solid). Paralel: 5.7 (menu ⋯, `conversation-menu.tsx`) dan 5.8b (`routes/chat.tsx`, `session-rail.tsx`). Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Pesan lanjutan dari main chat

### 2026-11-08
PR 341 draft tanpa uji Electron (worktree tanpa venv). Pakai venv checkout utama `D:/VSCode/Works-AI-Agent/services/agent/.venv`; gerbang `sidebar` sisi mockup saja + screenshot Works sendiri; lalu `gh pr ready 341`.

### 2026-11-08 — izin commit
`git commit` sesi ditolak classifier auto mode. Pemilik: "Izinkan commit" (diteruskan ke sesi).

### 2026-11-09 — merge
PR 341 merge (c2216437), CI hijau. Beda tersisa: badge `bg-primary` #0066d6 vs mockup #0a84ff; radius logo 8; gerbang sisi Works disandingkan manual.
