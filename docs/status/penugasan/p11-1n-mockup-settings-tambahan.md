# p11-1n-mockup-settings-tambahan

- **Judul:** 14b 11.1n Mockup Settings: kartu tambahan Diagnostics/Developer
- **Branch:** `fase-14b-p11-1n-mockup-settings-tambahan`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P11 tahap 3 ([rencana-p11-perbaikan-gerbang.md](../../design/rencana-p11-perbaikan-gerbang.md)), keputusan pemilik 2026-11-13

## Brief

Keputusan pemilik 2026-11-13: kartu Works yang tidak ada di mockup **dipertahankan**, dan mockup yang ditambah. Kartu yang dimaksud:
- **T2 Diagnostics:** "Backend status", "Capabilities".
- **T3 Developer:** "Works as an MCP server" (toggle, Address, Token Create/Copy) dan "Tools". Mockup menampilkan Token bertopeng dan "Saved 18% of input tokens". Info build Works berbunyi `v1.9.8`, sedangkan mockup "commit … · electron 33".

Kerjakan (**dokumen saja**):
1. Tambah kartu itu ke seksi `settings` di `docs/design/mockup-14b.html` (pane Diagnostics dan Developer).
   - Ambil isi dan urutan dari Works sekarang. Rujukan: PNG `settings-diag-awal-*` dan `settings-dev-nyala-*` di `docs/status/uji-14b/p11-1k/`, dan komponen pane Settings terkait di `apps/ui/src` (baca saja).
   - Pakai pola mockup yang ada (`.card/.ch/.r/.tg/.chip/.note`), terang + gelap.
2. Bila Works dan mockup sama-sama punya baris yang isinya berbeda (Token bertopeng, info build), **tanya main chat** mana yang dipakai.
3. Jalankan ulang `scripts/mockup-spec.mjs`, lalu commit hasilnya.
4. Render terang + gelap kedua pane, lalu simpan PNG di `docs/status/uji-14b/p11-1n/`.
5. `test_docs_sync` lulus. PR, lalu lapor ke main chat. **Titik berhenti: pemilik menyetujui screenshot.** Jangan merge.

Batas: tidak mengubah `apps/ui/src`, gerbang, atau seed (milik 11.1m).

Baca:
- `CLAUDE.md`;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/gerbang-mockup.md`;
- laporan `docs/status/uji-14b/p11-1k/laporan.md`.

Aturan:
- Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran. Bila mockup diam, bertentangan, atau bertentangan dengan keputusan pemilik di `docs/status/perbaikan-pasca-audit-14b.md` / `docs/design/apple-design.md` §11, berhenti dan tanya main chat. Jangan menebak.
- Keputusan sengaja yang tidak boleh diubah (laporan 11.1k bagian "Untuk 11.2"):
  - sidebar 280 px;
  - lencana "Manual";
  - "Approve and run" primer hitam;
  - K3;
  - baris ringkas saat stream;
  - tombol tutup sidebar + "Ctrl K";
  - kartu rail ikut `sources`;
  - "Not now" lokal.
- `WORKS_DATA_DIR` sementara; DB nyata tidak disentuh.
- Prasyarat worktree baru: `npm ci`, `node node_modules/electron/install.js`, `npm run build` di `apps/ui`.
- Aturan giliran:
  - jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor);
  - commit + push tiap kemajuan, lalu periksa bahwa commit ada di remote (`git log origin/<branch>`);
  - akhiri dengan laporan akhir atau laporan hambatan.
- Tes yang gagal: jalankan baseline di `origin/main` dulu sebelum menyebutnya bawaan. Assert tidak dilonggarkan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF.

**Titik berhenti:** PR terbuka (11.1n: persetujuan screenshot pemilik).

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit, gerbang akhir P11. Sweep ulang 11.1k (PR 464, `docs/status/uji-14b/p11-1k/laporan.md`) tidak menemukan beda Besar, 0 galat konsol, dan crash #185 tidak muncul. Keputusan pemilik 2026-11-13:
- semua beda Kecil yang tersisa diperbaiki dalam satu sub-phase (11.1m) sebelum demo 11.2;
- kartu tambahan Settings Diagnostics/Developer (T2/T3) dipertahankan, dan mockup yang ditambah (11.1n).

11.1m dan 11.1n berjalan paralel (berkas terpisah). Main chat (Opus) memeriksa dan merge. Balas bahasa Indonesia, ringkas.
