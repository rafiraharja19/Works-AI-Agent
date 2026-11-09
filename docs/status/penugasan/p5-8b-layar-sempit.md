# 14b 5.8b Rail + side chat di layar sempit (penerapan 5.8a)

- Nama sesi: `p5-8b-layar-sempit`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p5-8b-layar-sempit`
- Batch: 4B lajur E (setelah mockup 5.8a merge)
- PR: (belum)

## Brief

Kerjakan sub-phase **5.8b: penerapan mockup 5.8a** (UI, `apps/ui`).

Langkah awal: `git fetch origin`, lalu `git merge --ff-only origin/main` (atau reset branch baru ke `origin/main` bila belum ada komit). Branch harus memuat 5.8 (PR 337) dan mockup 5.8a (PR 338). Baca `CLAUDE.md`, §5.8 di `docs/design/rencana-perbaikan-pasca-audit-14b.md`, brief `docs/status/penugasan/p5-8a-mockup-sempit.md` (keputusan pemilik), dan `docs/design/apple-design.md`.

**Berkas:**
- `apps/ui/src/routes/chat.tsx` (tata letak area chat; 5.7 berjalan paralel dan hanya menyentuh prop menu ⋯ di berkas ini);
- `apps/ui/src/components/inspector/session-rail.tsx` (wadah rail);
- `apps/ui/src/components/side-chat-layout.tsx` bila perlu;
- tes terkait + skrip Electron `apps/desktop/test/p5-8-area-chat-interaksi.mjs` (perluas).

**Acuan mockup** (`docs/design/mockup-14b.html` seksi `side-chat`, keadaan "1280 · Expand", "1024 · side chat · overlay", "1024 · tanpa side chat · overlay"; spec `docs/design/mockup-14b-spec/side-chat.md`; PNG `docs/status/uji-14b/p5-8a/`):
```css
.area.ovl{--insw:0px}
.area.ovl .ins{right:10px;width:274px;padding:8px;background:var(--surface-2);border-radius:14px;z-index:6;box-shadow:0 8px 28px rgba(0,0,0,.22)}
```
Perilaku (dari keterangan keadaan mockup, keputusan pemilik):
1. **≥ 1280, side chat Expand 640 dibuka:** bila kolom chat (diukur dengan rail terbuka) < 620px, rail menutup otomatis. Tombol toggle rail tetap bisa membukanya (kolom menyempit lagi). Saat Expand ditutup, rail dipulihkan bila tadi ditutup otomatis (bukan bila pengguna yang menutupnya).
2. **< 1280:** rail menjadi panel overlay di atas kolom chat (`--insw: 0`, kolom tidak bergeser), latar `--surface-2`, radius 14 (token terdekat; keputusan pemilik), bayangan sesuai mockup, z-index dari skala `--z-*` (4.8). Esc atau klik di luar rail menutupnya; toggle rail membukanya lagi. Fokus: saat overlay dibuka, fokus masuk ke rail; saat ditutup, kembali ke tombol toggle.
3. Keadaan rail tutup otomatis tidak menimpa preferensi tersimpan pengguna (`writeRailOpen` hanya untuk aksi pengguna).
- Durasi/easing dari `lib/motion.ts`; hormati `prefers-reduced-motion`.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run` (angka; `test-prism-language-map` gagal lokal sejak lama, tidak terkait).
- Tes unit: logika tutup otomatis + pemulihan; overlay < 1280 (Esc, klik luar, fokus).
- Electron (`WORKS_DATA_DIR` sementara + seed `seed_ui_audit.py`) di 1024, 1280, 1488, 1712, terang + gelap: tiga keadaan mockup + pemulihan rail + overlay Esc/klik luar; tanpa crash #185 di 1488–1712. Tes interaksi lama (`p5-8-area-chat-interaksi`, `side-chat-interaksi`, `activity-interaksi`) tetap lulus. Screenshot di `docs/status/uji-14b/p5-8b/`.
- Gerbang 1.2: sandingkan screenshot Works dengan PNG `docs/status/uji-14b/p5-8a/`. Path di Status PR.

**Selesai bila:** tiga keadaan mockup 5.8a tampil dan berperilaku sesuai keterangan, terang dan gelap; tes hijau.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keputusan visual/perilaku yang tidak diatur mockup (mis. lebar di bawah 1024, transisi 1280 ↔ 1024 saat overlay terbuka);
- crash #185 muncul;
- perlu menyentuh berkas 5.7 (`conversation-menu.tsx`) atau 5.2 (`app-sidebar.tsx`);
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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gelombang 4 batch 4B (shell P5). 5.8 (PR 337) membuat rail mengambang dan side chat; dua keadaan sempit tidak diatur mockup, jadi pemilik meminta mockup 5.8a (PR 338, disetujui): 1280 + Expand → rail tutup otomatis; < 1280 → rail overlay. Sub-phase ini menerapkannya. Paralel: 5.7 (menu ⋯) dan 5.2 (baris nav sidebar). Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Pesan lanjutan dari main chat

### 2026-11-08
Tambahan: `rounded-card` di `session-rail.tsx:93` tidak terdefinisi (kartu rail bersudut siku; regresi 4.6) → ganti token 12px yang ada. Jalankan ulang `side-chat-interaksi` dan `activity-interaksi`.

### 2026-11-09 — merge
PR 343 merge (e13d48a9). Sisa: `activity-interaksi` macet lokal; tes Move→Left usang; `developer-section.tsx` masih memakai `rounded-card`.
