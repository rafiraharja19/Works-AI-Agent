# 14b 4.7 Konstanta motion

- Nama sesi: `p4-7-motion`
- Id sesi: `local_547520aa-9950-4d0f-a8fe-b810c395388d`
- Dimulai: 2026-11-08T01:50:38.625Z
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/fase-14b-p4-7-motion-a1fe32`
- PR: [#320](https://github.com/rafiraharja19/Works-AI-Agent/pull/320) (MERGED)
- Aktivitas terakhir: 2026-11-08T01:54:14.656Z
- Diarsipkan: tidak

## Brief

Kerjakan sub-phase **4.7 Konstanta motion** (UI, `apps/ui`).

Langkah awal: `git fetch origin`, kerja dari `origin/main`. Baca `CLAUDE.md`, lalu §4.7 + amandemen A2 di `docs/design/rencana-perbaikan-pasca-audit-14b.md`, `docs/design/rencana-gelombang-3-pasca-audit.md`, dan `docs/design/apple-design.md` (bagian motion bila ada). Untuk nilai durasi/easing mockup, cek `docs/design/mockup-14b-spec/_root.md`.

**Berkas:**
- `apps/ui/src/lib/motion.ts` (baru);
- `apps/ui/src/styles.css` (hanya menambah var `--ease-standard`, plus durasi bila perlu);
- `apps/ui/src/lib/motion.test.ts` (baru);
- berkas pemakai framer-motion yang ada (pindahkan angka langsung ke konstanta).

**Isi:**
- `DURATION_FAST = 150`, `DURATION_BASE = 250` (ms; sediakan juga versi detik untuk framer bila perlu);
- `EASE_STANDARD = cubic-bezier(.2,0,0,1)` (array untuk framer) + CSS var `--ease-standard`;
- `STAGGER = 30`;
- preset spring tanpa overshoot (mis. `damping` cukup tinggi / `bounce: 0`).

Pemakai framer yang ada mengganti durasi/easing langsung dengan konstanta ini. Pertahankan perilaku: bila nilai lama berbeda jauh dari konstanta, pilih konstanta terdekat dan catat di PR.

**Selesai bila:**
- `motion.test.ts` memeriksa (scan sumber) bahwa tidak ada durasi/easing framer berupa angka langsung di luar `motion.ts`;
- tes unit UI hijau, typecheck dan lint hijau;
- `reduced motion` tetap dihormati.

**Titik berhenti:**
- keputusan visual yang tidak diatur mockup/rencana;
- lebih dari 2 berkas di luar brief (pemakai framer tidak dihitung);
- tugas ternyata besar (mis. > 25 berkas pemakai). Lapor jumlahnya dan usulkan pemecahan.

**Aturan:**
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Push, lalu buka PR ke `main`. Badan PR memuat bagian **Status**: uji (perintah + angka), daftar berkas yang diubah, nilai lama → konstanta, beda tersisa. Diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- JANGAN ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Jangan merge, dan jangan memantau CI dengan loop.
- Bila konflik, merge biasa `origin/main`.
- Lapor ke main chat setelah push.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gelombang 3 rencana perbaikan pasca-audit. Rencana induk: `docs/design/rencana-perbaikan-pasca-audit-14b.md` (Aturan kerja tiap sub-phase, amandemen A2, §4.7). Gelombang 3: `docs/design/rencana-gelombang-3-pasca-audit.md` (batch 3C). 4.1 (token global fokus/tekan) sudah di main. Sesudah 4.7 merge, sub-phase 4.8 (skala z-index) juga menyentuh `styles.css`, jadi 4.7 harus menyentuh `styles.css` seminimal mungkin. Main chat (Opus) yang merge. Balas bahasa Indonesia, ringkas.
