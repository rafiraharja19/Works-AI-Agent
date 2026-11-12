# p11-1e-gerbang-elemen-seed

- **Judul:** 14b 11.1e Gerbang elemen foto sama + seed sisa
- **Branch:** `fase-14b-p11-1e-gerbang-elemen-seed`
- **Model / effort:** claude-sonnet-5-5 / medium (naik ke high bila perlu, lapor di PR)
- **Batch:** P11 gelombang 1 ([rencana-p11-perbaikan-gerbang.md](../../design/rencana-p11-perbaikan-gerbang.md))

## Brief

Kerjakan:
1. **G3:** `apps/desktop/scripts/gerbang-mockup.mjs` memotret elemen yang sama di kedua sisi, pada ukuran CSS yang sama.
   - Contoh: kolom chat, kartu, rail, sidebar, modal Settings.
   - Per seksi, tentukan pasangan selector mockup ↔ Works dan tulis di `SECTIONS`.
   - Bila sebuah seksi tidak punya padanan elemen, catat alasannya di `docs/design/gerbang-mockup.md`.
   - Ini juga menutup B4: foto kartu Works ikut kolom chat seperti mockup.
2. **Seed sisa** (`services/agent/scripts/manual/seed_ui_audit.py`, `seed_p8_5.py`), tanpa menghapus data yang benar:
   - B3: kartu Confirm 2 opsi (bentuk yang memicu `confirmPair` di `question-card.tsx`);
   - S4: percakapan berstatus generating dan unread untuk titik status sidebar (bila status itu bisa diseed tanpa backend hidup; bila tidak, catat);
   - I2/I3: set Inbox ringkas untuk gerbang (4 kartu seperti mockup), lewat flag/mode seed, bukan menghapus seed lama.
   - Tes `test_seed_ui_audit.py` diperbarui.
3. Uji:
   - `run_offline_tests.py` 0 gagal;
   - gerbang `--list` berjalan;
   - sweep `kartu-inline`, `sidebar-kanal`, `inbox` 1280/1712 terang+gelap berjalan dengan elemen baru.
4. Tulis `docs/status/uji-14b/p11-1e/laporan.md`:
   - pasangan elemen per seksi;
   - status B3, B4, S4, I2, I3;
   - PNG berdampingan contoh 1280 terang+gelap per seksi (maks 2 per seksi).
5. Buka PR, lapor ke main chat. **Jangan merge.**

Batas: tidak mengubah `apps/ui/src`. 11.1f (sidebar) dan 11.1g (kartu) berjalan paralel dan mengubah UI; jangan sentuh berkas mereka.

Baca:
- `CLAUDE.md`;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-p11-perbaikan-gerbang.md` (keputusan G-1..G-3);
- `docs/design/gerbang-mockup.md`;
- laporan `docs/status/uji-14b/p11-1c/laporan.md` dan `docs/status/uji-14b/p11-1d/laporan.md` (definisi tiap beda).

Aturan:
- Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran. Bila mockup diam atau bertentangan dengan keputusan pemilik di `docs/status/perbaikan-pasca-audit-14b.md`, berhenti dan tanya main chat; jangan menebak.
- `WORKS_DATA_DIR` sementara; DB nyata tidak disentuh.
- Prasyarat worktree baru: `npm ci`, `node node_modules/electron/install.js`, `npm run build` di `apps/ui`.
- Aturan giliran:
  - jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor);
  - commit + push tiap kemajuan, lalu periksa bahwa commit ada di remote (`git log origin/<branch>`);
  - akhiri dengan laporan akhir atau laporan hambatan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF.

**Titik berhenti:** PR terbuka, atau perubahan menyentuh lebih dari 2 berkas tambahan di luar brief.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit, gerbang akhir P11. Sweep 11.1–11.1d: beda Besar sudah gugur semua; pemilik (2026-11-13) memilih memperbaiki semua beda UI nyata mengikuti mockup, menyamakan elemen foto gerbang, dan menambah seed sisa. Gelombang 1 = 11.1e, 11.1f, 11.1g paralel (berkas terpisah). Main chat (Opus) memeriksa dan merge. Balas bahasa Indonesia, ringkas.
