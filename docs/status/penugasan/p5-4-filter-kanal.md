# 14b 5.4 Filter kanal (Revisi 10)

- Nama sesi: `p5-4-filter-kanal`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-haiku-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p5-4-filter-kanal`
- Batch: 4B lajur A (setelah 5.3 PR 350 merge; 5.5 menyusul)
- PR: (belum)

## Brief

Kerjakan sub-phase **5.4 Filter kanal** (UI, `apps/ui`).

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Branch harus memuat 4.5 Segmented (PR 330), 5.3 (PR 350), dan mockup 5.3a (PR 352). Baca `CLAUDE.md`, §5.4 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`, serta `docs/design/rencana-gelombang-4-pasca-audit.md` ("Aturan brief UI").

**Berkas:**
- `apps/ui/src/components/sidebar-recents.tsx`, bagian filter kanal (sekitar baris 320-327 di rencana; cari ulang karena 5.3 mengubah berkas ini);
- `apps/ui/src/components/sidebar-recents.test.tsx`;
- skrip Electron `apps/desktop/test/p5-3-recents-interaksi.mjs` diperluas, atau skrip baru `p5-4-filter-interaksi.mjs`.
- 5.5 (baris riwayat terpilih, titik status) TIDAK dikerjakan.

**Acuan:** mockup seksi `sidebar-kanal` (`docs/design/mockup-14b-spec/sidebar-kanal.md`).
- Filter memakai komponen Segmented 4.5 varian bawaan, dengan margin `2px 6px 6px` dan tanpa wrap.
- Label satu baris: ellipsis bila sempit.
- **Posisi:** mockup menaruh filter di bawah label "Recents", sedangkan Works menaruhnya di atas Starred (beda tercatat di PR 350). Ikuti mockup. Bila memindah posisi mengubah perilaku (mis. filter juga menyaring Starred), berhenti dan lapor.
- Salin CSS persis dari spec ke Status PR.

**Logika:** filter tetap berfungsi seperti sekarang; tes yang ada tetap hijau.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka. `test-prism-language-map` gagal lokal sejak lama.
- Electron (`WORKS_DATA_DIR` sementara + `seed_ui_audit.py`; venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`), terang + gelap, 1280 dan 1712, termasuk lebar sidebar sempit untuk ellipsis. Screenshot di `docs/status/uji-14b/p5-4/`.
- **Aturan Electron:** maksimal 1 uji Electron bersamaan. Sebelum mulai, cek `tasklist | grep -i electron`. Bila ada Electron uji dari worktree lain (sesi S4 / PR 344), tunggu sampai selesai.
- Gerbang: `gerbang-mockup.mjs --section sidebar-kanal --only mockup --widths 1280,1712 --themes light,dark`, sandingkan dengan screenshot Works.

**Titik berhenti:** keputusan visual yang tidak diatur mockup; perubahan perilaku filter; lebih dari 2 berkas tambahan.

**Aturan:**
- DB nyata tidak disentuh.
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, bukti, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, ringkasan, beda tersisa.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b batch 4B, lajur A sidebar berurutan 5.1 → 5.5. Sudah di `main`: 5.1, 5.1a, 5.2, 5.3, dan 5.3a. Mockup adalah sumber kebenaran; nilai tanpa token memakai token terdekat. RAM mesin terbatas, jadi maksimal 1 uji Electron bersamaan. Paralel: S4 (PR 344, menu ⋯). Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-09 — keputusan pemilik (PR 353)
- Label filter 11px sesuai mockup (token 11px yang ada; bila tidak ada, lapor).
- Filter lengket di atas (sticky) saat Recents digulir.
- Wajib sandingan dengan gerbang `sidebar-kanal`.

### 2026-11-09 — merge
PR 353 merge (5a47324c), CI hijau setelah T5.
