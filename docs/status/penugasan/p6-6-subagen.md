# 14b 6.6 Kartu Subagen di rail

- Nama sesi: `p6-6-subagen`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p6-6-subagen`
- Batch: 4C (ketiga; 6.2 menyusul)
- PR: (belum)

## Brief

Kerjakan sub-phase **6.6 Kartu Subagen** (UI `apps/ui`, plus API backend hanya bila sudah ada).

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Main harus memuat 6.1 (PR 358), 6.3 (PR 361), 6.4 (PR 363), dan 6.5 (PR 364). Baca:
- `CLAUDE.md`;
- §6.6 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-gelombang-4-pasca-audit.md` ("Aturan brief UI", "Titik berhenti");
- `docs/design/apple-design.md`.

**Langkah 1, periksa data dulu.** Cari sumber data run subagen di Works: migrasi 0067, router/API run subagen, event SSE, dan store UI. Catat field yang tersedia: peran, nama, tugas, status, langkah/log, progres, waktu mulai/selesai, dan cara menghentikan.
- **Titik berhenti resmi:** bila event run tidak memuat langkah atau progres, tulis kebutuhan backend (field, event, endpoint) ke `docs/status/p6-6-subagen.md`, commit, push, buka PR dokumen, lalu berhenti dan lapor. Jangan membuat data tiruan.

**Berkas (bila data cukup):**
- kartu baru `apps/ui/src/components/inspector/subagents-card.tsx` (atau nama yang mengikuti pola kartu lain);
- `session-rail.tsx` untuk memasang kartu;
- `i18n.tsx`;
- tes terkait;
- skrip Electron baru `apps/desktop/test/p6-6-subagen-interaksi.mjs`.
- Posisi kartu di rail mengikuti mockup. Bila mockup diam, berhenti dan tanya.

**Acuan mockup:** seksi `subagen` di `docs/design/mockup-14b.html`. Bangun spec dengan `node scripts/mockup-spec.mjs`, baca `docs/design/mockup-14b-spec/subagen.md`, dan salin CSS dan markup kunci ke Status PR.
- Satu kartu per subagen, header min 40px.
- Avatar 22px radius 6 per peran (res/cod/rev/wri tinted), nama 500.
- Ringkasan di kanan, chevron `.tri`.
- Tugas 12px menjorok 30px.
- Meta 11px dengan bar 3px `--fill-accent`.
- Log mono 11px dengan garis kiri 1.5px, maks 150px. Baris baru masuk dengan `fi` .25s; hormati `prefers-reduced-motion`.
- Tombol stop 22px (IconButton 4.2), memanggil API stop yang sudah ada. Bila API stop tidak ada, berhenti dan lapor.
- Grup "Finished" dengan baris yang bisa diklik.
- `.hl`: hairline accent saat baris Agent di kolom chat disorot. Pola dua arah mengikuti `.hl` Sources (6.5).
- Komponen dasar 4A (IconButton, Menu, kartu rail 4.6), `lib/motion.ts`, dan skala `--z-*`.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka.
- Tes unit untuk render per peran, log bertambah, stop, grup Finished, dan sorotan `.hl`.
- Electron dengan `WORKS_DATA_DIR` sementara + `seed_ui_audit.py` (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`). Terang + gelap, 1280 dan 1712.
  - Subagen berjalan lalu selesai dan pindah ke Finished.
  - Klik baris Agent di chat menyorot kartu.
  - Tombol stop bekerja.
  - Screenshot di `docs/status/uji-14b/p6-6/`. Maksimal 3 Electron bersamaan.
- Gerbang 1.2: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section <seksi> --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`. Tambah seksi `subagen` ke skrip bila belum ada. Sandingkan dengan screenshot Works dan tulis path-nya di Status PR.
- Bila backend diubah: `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` 0 gagal.

**Selesai bila:** demo menampilkan subagen berjalan dan selesai, dan uji klik baris Agent menyorot kartu.

**Titik berhenti (berhenti dan lapor ke main chat):**
- event tanpa langkah/progres;
- API stop tidak ada;
- butuh migrasi baru;
- keputusan visual yang tidak diatur mockup;
- lebih dari 2 berkas tambahan di luar daftar.

**Aturan:**
- DB nyata tidak disentuh.
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, bukti path screenshot, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, ringkasan, beda tersisa, atau titik berhenti.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gelombang 4 batch 4C (isi kartu rail P6). 6.1, 6.3, 6.4, dan 6.5 sudah merge; 6.2 baris Git menyusul setelah 6.6. Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran; nilai tanpa token memakai token terdekat. Pemilik menyetujui 6.6 pada 2026-11-09. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-09 — PR 365
CI hijau. Diminta: jalankan gerbang 1.2 `subagen`, berat nama 500 sesuai mockup. Warna `cod`: `--bg-pro` tidak didefinisikan di mockup maupun Works; pemilik: "Buat mockup dulu" (6.6a, `p6-6a-mockup-warna-cod.md`). Berkas di luar brief 5 (batas 2), semuanya kecil dan terkait langsung; diterima main chat.

### 2026-11-09 — pilihan pemilik
Warna `cod`: A violet (token `--status-pro-*` baru di Works). PR 366: varian B dihapus lalu merge.

### 2026-11-09 — merge
PR 365 merge (711dd742). CI hijau; satu kunci `subagen` di gerbang (diverifikasi main chat). Sisa: sisi Works gerbang 1.2 difoto oleh skrip Electron, bukan gerbang; baris "Started N subagents" di chat diuji unit, belum di Electron (seed tanpa frame `subagent_activity`).
