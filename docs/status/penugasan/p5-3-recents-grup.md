# 14b 5.3 Recents dan grup

- Nama sesi: `p5-3-recents-grup`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p5-3-recents-grup`
- Batch: 4B lajur A (setelah 5.2 PR 341 merge; 5.4 menyusul)
- PR: (belum)

## Brief

Kerjakan sub-phase **5.3 Recents dan grup** (UI, `apps/ui`).

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Branch harus memuat 5.1 (PR 335), 5.1a (PR 336), dan 5.2 (PR 341). Baca `CLAUDE.md`, §5.3 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`, `docs/design/rencana-gelombang-4-pasca-audit.md` ("Aturan brief UI"), dan `docs/design/apple-design.md`.

**Berkas:**
- `apps/ui/src/components/sidebar-recents.tsx` (label seksi, grup kanal, label hari, indentasi baris);
- `apps/ui/src/components/sidebar-recents.test.tsx`;
- skrip Electron baru `apps/desktop/test/p5-3-recents-interaksi.mjs` (pola: `p5-2-baris-nav-interaksi.mjs`).
- Baris nav (5.2), filter kanal (5.4), baris riwayat (5.5), dan wadah/rail (5.1) TIDAK diubah.

**Acuan mockup:** seksi `sidebar-kanal` (`docs/design/mockup-14b-spec/sidebar-kanal.md`, kelas `.sec`, `.grp`, `.day`, baris chat):
- label seksi "Recents" 12px `--text-secondary`, padding 10px 10px 4px;
- grup kanal 12px secondary, padding 6px 10px, radius 8 (token kontrol), hover `--surface-0`, jumlah di kanan;
- label hari 11px muted, padding 4px 10px 2px 28px, dengan teks "Today", "Yesterday", "Previous 7 days", "Older";
- baris chat menjorok 28px;
- Starred memakai ikon bintang;
- tanpa garis pemisah antar grup.
- Salin CSS persis dari spec ke Status PR. Nilai tanpa token memakai token terdekat (keputusan pemilik).

**Logika:** hanya gaya dan label. Pengelompokan, urutan, buka/tutup grup, dan navigasi tidak berubah. Bila label hari di Works berbeda dengan mockup (mis. bahasa atau batas hari), ikuti mockup. Bila ada keadaan yang tidak digambar mockup, berhenti dan lapor.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka. `test-prism-language-map` gagal lokal sejak lama.
- Tes unit: label hari benar per rentang tanggal; tanpa garis pemisah; indentasi 28px; ikon bintang di Starred.
- Electron (`WORKS_DATA_DIR` sementara + `seed_ui_audit.py`; venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`), terang + gelap, 1280 dan 1712. Screenshot di `docs/status/uji-14b/p5-3/`. Aturan pemilik: maksimal 1 uji Electron bersamaan; jangan jalankan paralel dengan sesi Electron lain.
- Gerbang 1.2: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section sidebar-kanal --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`, lalu sandingkan dengan screenshot Works. Path di Status PR.

**Selesai bila:** screenshot gerbang `sidebar-kanal` terang dan gelap sesuai; tes hijau.

**Titik berhenti:** keputusan visual yang tidak diatur mockup; perlu mengubah perilaku pengelompokan; lebih dari 2 berkas tambahan.

**Aturan:**
- DB nyata tidak disentuh.
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, bukti path screenshot, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, ringkasan, beda tersisa.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gelombang 4 batch 4B (shell P5), lajur A sidebar berurutan 5.1 → 5.5. Sudah di `main`: 5.1 wadah/rail, 5.1a mockup tombol lipat dan badge, 5.2 baris nav. Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran. Paralel: S3 (`chat-store.ts`, tanpa Electron). Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-09
PR 350 ditahan. Sesi memutuskan sendiri indentasi 10px untuk mode satu kanal. Pemilik: "Buat mockup dulu" (5.3a, `p5-3a-mockup-satu-kanal.md`).

### 2026-11-09 — pilihan pemilik
Varian A (rata 10px) untuk mode satu kanal. PR 352: varian B dihapus, lalu merge. PR 350 tidak perlu diubah.

### 2026-11-09 — merge
PR 350 merge. CI pertama gagal di `test:activity-interaksi` tanpa tes gagal bernama (dugaan macet); rerun hijau. Ini kejadian kedua setelah macet lokal di 5.8b, jadi kandidat T5.
