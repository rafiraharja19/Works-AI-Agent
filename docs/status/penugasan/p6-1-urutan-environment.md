# 14b 6.1 Urutan kartu rail, motion, dan Environment

- Nama sesi: `p6-1-urutan-environment`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p6-1-urutan-environment`
- Batch: 4C (pertama; 6.3–6.5 menyusul paralel)
- PR: (belum)

## Brief

Kerjakan sub-phase **6.1 Urutan kartu rail, motion, dan Environment** (UI, `apps/ui`).

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Branch harus memuat 4.6 kartu rail (PR 332), 5.8 (PR 337), 5.8b (PR 343), dan S4 (PR 344, kartu "Moved turn"). Baca:
- `CLAUDE.md`;
- §6.1 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-gelombang-4-pasca-audit.md` ("Aturan brief UI", "Titik berhenti");
- `docs/design/apple-design.md`.

**Berkas:**
- `apps/ui/src/components/inspector/session-rail.tsx` (urutan kartu);
- `apps/ui/src/components/inspector/environment-card.tsx` (atau berkas kartu Environment yang ada);
- tes terkait, dan skrip Electron baru `apps/desktop/test/p6-1-environment-interaksi.mjs`.
- Isi kartu Context, Connectors, Background (6.3), Files (6.4), Sources (6.5), Subagen (6.6), dan baris Git (6.2) TIDAK diubah.

**Acuan mockup:** kartu rail di `docs/design/mockup-14b.html`. Cari seksinya dengan `node scripts/mockup-spec.mjs` lalu baca `docs/design/mockup-14b-spec/sidebar.md` atau `side-chat.md`, tergantung seksi mana yang menggambar rail. Salin CSS dan markup kartu Environment persis ke Status PR.
- **Urutan kartu:** Environment, Context, Connectors, Changes, Background, Files, Sources (paling bawah).
- **Output keluar dari rail.** Cari dulu apakah isi Output punya tempat lain di Works (mis. kolom chat, panel lain). **Bila tidak punya tempat lain, berhenti dan lapor.** Ini titik berhenti resmi gelombang 4: main chat akan menanyakannya ke pemilik.
- **Kartu Environment:**
  - baris model · provider;
  - baris folder kerja + "Change…": memanggil `pickFolder`, lalu `PUT work-folder`, lalu invalidasi query git dan folder;
  - Remote control dengan switch kecil (Switch 4.3 `size="sm"`);
  - ikon settings di header (IconButton 4.2).
- Motion buka/tutup kartu memakai `lib/motion.ts` (4.7). z-index memakai skala `--z-*` (4.8). Hormati `prefers-reduced-motion`.
- Bila Remote control tidak punya fitur atau endpoint di Works, berhenti dan lapor; jangan membuat tiruan.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka.
- Tes unit untuk urutan kartu, Output tidak ada di rail, dan Change… memanggil `pickFolder` → `PUT work-folder` → invalidasi.
- Electron (`WORKS_DATA_DIR` sementara + `seed_ui_audit.py`; venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`), terang + gelap, 1280 dan 1712:
  - urutan kartu;
  - mengganti folder lewat Change… langsung mengubah toolbar Folder/Terminal dan cwd giliran berikutnya (`pickFolder` boleh di-stub di uji);
  - switch Remote control.
  - Screenshot di `docs/status/uji-14b/p6-1/`. Maksimal 3 Electron bersamaan.
- Gerbang 1.2: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section <seksi rail> --only mockup --widths 1280,1712 --themes light,dark --out <sementara>`, sandingkan dengan screenshot Works. Path di Status PR.

**Selesai bila:** mengganti folder di demo langsung mengubah toolbar Folder/Terminal dan cwd giliran berikutnya; urutan sesuai; tes hijau.

**Titik berhenti (berhenti dan lapor ke main chat):** Output tidak punya tempat di luar rail; Remote control tanpa fitur; keputusan visual yang tidak diatur mockup; lebih dari 2 berkas tambahan.

**Aturan:**
- DB nyata tidak disentuh.
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, bukti path screenshot, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, ringkasan, beda tersisa, atau titik berhenti.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gelombang 4. Batch 4A (komponen dasar) dan 4B (shell P5) sudah merge. Batch 4C mengisi kartu rail (P6), berurutan: 6.1 → (6.3, 6.4, 6.5 paralel) → 6.6 → 6.2. Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran; nilai tanpa token memakai token terdekat. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-09
PR 358 ditahan. Baris folder: mockup menampilkan path abu, PR menaruh Change… di tempat path. Pemilik: "Buat mockup dulu" (6.1a, `p6-1a-mockup-baris-folder.md`). Titik berhenti Output dan Remote tidak terpicu.

### 2026-11-09 — pilihan pemilik
Varian B (path abu, Change… saat hover/fokus). PR 359: varian A/C dihapus lalu merge. PR 358 disesuaikan.

### 2026-11-09 — merge
PR 359 (mockup varian B) merge 58221080; PR 358 merge ae3cebc3. CI hijau.
