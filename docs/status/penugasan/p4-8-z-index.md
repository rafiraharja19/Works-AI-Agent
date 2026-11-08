# 14b 4.8 Skala z-index + composer-muted

- Nama sesi: `p4-8-z-index`
- Id sesi: `local_2dec6979-9659-45a0-a40f-30736c4b9f72`
- Dimulai: (tidak tercatat)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/fase-14b-p4-8-z-index-2c7069`
- PR: [#322](https://github.com/rafiraharja19/Works-AI-Agent/pull/322) (MERGED)
- Aktivitas terakhir: 2026-11-08T03:07:27.583Z
- Diarsipkan: tidak

## Brief

Kerjakan sub-phase **4.8 Skala z-index + token composer-muted** (UI, `apps/ui`).

Langkah awal: `git fetch origin`, kerja dari `origin/main` (harus sudah memuat PR 320). Baca `CLAUDE.md`, §4.8 + amandemen A3 di `docs/design/rencana-perbaikan-pasca-audit-14b.md`, `docs/design/rencana-gelombang-3-pasca-audit.md`, dan `docs/design/apple-design.md`. Nilai warna composer-muted diambil dari mockup: `docs/design/mockup-14b-spec/_root.md` (dan seksi `chat-stream.md` bila composer ada di sana).

**Berkas:**
- `apps/ui/src/styles.css`;
- berkas pemakai kelas `z-<angka>` (perkiraan 22 pemakaian di 16 berkas; hitung ulang dengan `rg "\bz-\[?\d"`);
- konfigurasi ESLint UI;
- tes token (baru atau perluasan tes token yang ada).

**Isi:**
1. Skala CSS var `--z-base / --z-raised / --z-rail / --z-sidechat / --z-menu / --z-modal / --z-toast`. Urutan nilai dipilih supaya tumpukan sekarang tetap sama, dengan memetakan tiap pemakaian lama ke tingkat yang setara.
2. Semua pemakaian `z-<angka>` diganti dengan kelas/var skala.
3. Lint melarang `z-<angka>` baru.
4. `--color-composer-muted` didefinisikan (terang + gelap).
5. Pemeriksa token:
   - tiap kelas token yang dipakai punya definisi;
   - daftar `--text-*` sama dengan `apps/ui/src/lib/utils.ts`.

**Selesai bila:**
- tes UI, typecheck, dan lint hijau;
- tumpukan rail / side chat / menu / modal / toast tetap benar. Uji Electron dengan `WORKS_DATA_DIR` sementara, terang + gelap: buka menu di atas rail, modal di atas side chat, toast di atas modal. Simpan screenshot ke repo dan cantumkan path-nya di PR.
- DB nyata tidak disentuh.

**Titik berhenti:**
- keputusan visual yang tidak diatur mockup, termasuk nilai composer-muted yang tidak ada di mockup;
- lebih dari 2 berkas di luar brief (berkas pemakai `z-` tidak dihitung);
- tumpukan lama ternyata saling bertentangan.

**Aturan:**
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Push, lalu buka PR ke `main`. Badan PR memuat bagian **Status**: uji (perintah + angka), pemetaan z lama → skala, bukti screenshot, beda tersisa, berkas di luar brief. Diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- JANGAN ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Jangan merge, dan jangan memantau CI dengan loop.
- Bila konflik, merge biasa `origin/main`.
- Lapor ke main chat setelah push.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gelombang 3 rencana perbaikan pasca-audit. Rencana induk: `docs/design/rencana-perbaikan-pasca-audit-14b.md` (Aturan kerja tiap sub-phase, amandemen A3, §4.8). Gelombang 3: `docs/design/rencana-gelombang-3-pasca-audit.md` (batch 3C). Sudah di main: 4.1 (token global fokus/tekan) dan 4.7 (konstanta motion `apps/ui/src/lib/motion.ts`, PR 320). Main chat (Opus) yang merge. Balas bahasa Indonesia, ringkas.
