# p11-1o-token-4-akhir

- **Judul:** 14b 11.1o Token MCP menampilkan 4 karakter akhir
- **Branch:** `fase-14b-p11-1o-token-4-akhir`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P11 tahap 4 ([rencana-p11-perbaikan-gerbang.md](../../design/rencana-p11-perbaikan-gerbang.md)), keputusan pemilik 2026-11-13

## Brief

Pemilik memutuskan (2026-11-13, 11.1n) bahwa baris Token di Settings › Developer › "Works as an MCP server" mengikuti mockup `docs/design/mockup-14b.html` seksi `settings`: `••••••••3f9a`, yaitu topeng dengan 4 karakter terakhir token terlihat. Sekarang Works hanya menampilkan `••••••••` (`apps/ui/src/components/settings/developer-section.tsx` baris ±42).

Keadaan backend (`services/agent/mcp_serve.py`):
- token disimpan sebagai hash SHA-256 di `app_settings` (kunci JSON `token_hash`);
- nilai polos hanya dikembalikan sekali oleh `rotate_token()`;
- `get_settings()` mengembalikan `enabled` dan `token_set`.

Kerjakan:
1. Backend:
   - `rotate_token()` juga menyimpan `token_last4` (4 karakter terakhir) di JSON yang sama;
   - `clear_token()` ikut menghapus `token_last4`;
   - `get_settings()` mengembalikan `token_last4`, atau `null` bila tidak ada.

   Tanpa migrasi, karena nilainya JSON di `app_settings`. Hash dan `verify()` tidak berubah. Tambah tes di tes `mcp_serve` yang sudah ada: rotate → last4 cocok; clear → null; token lama tanpa last4 → null.
2. Router `routers/mcp_serve.py` dan tipe API UI (`mcpServeApi`) meneruskan `token_last4`.
3. UI `developer-section.tsx`:
   - `••••••••` + `token_last4` bila ada;
   - tetap `••••••••` bila token ada tapi last4 null (token dibuat sebelum perubahan ini);
   - tanpa token: tetap seperti sekarang.

   Font mono tetap. Ikuti mockup untuk teks dan gaya.
4. Uji:
   - `run_offline_tests.py` 0 gagal;
   - vitest;
   - Electron `npm run gerbang:mockup -- --section settings --state all` 1280/1712 terang+gelap, pane Developer dengan token dibuat; bandingkan berdampingan dengan mockup.
5. Laporan singkat `docs/status/uji-14b/p11-1o/laporan.md` (perubahan + PNG berdampingan), PR, lapor ke main chat. **Jangan merge.**

Batas:
- hanya token MCP server di Developer. Token Remote, Telegram, webhook, dan ekstensi browser tidak disentuh;
- jangan pernah mencatat token polos ke log, respons selain `rotate_token`, atau berkas;
- bila perubahan ternyata butuh migrasi atau menyentuh lebih dari 8 berkas, berhenti dan tanya main chat.

Baca:
- `CLAUDE.md`;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/gerbang-mockup.md`.

Aturan:
- Mockup adalah sumber kebenaran. Bila mockup diam atau bertentangan, berhenti dan tanya main chat.
- `WORKS_DATA_DIR` sementara; DB nyata tidak disentuh. Jangan import `main` tanpa `WORKS_DATA_DIR` sementara.
- Prasyarat worktree baru: `npm ci`, `node node_modules/electron/install.js`, `npm run build` di `apps/ui`.
- Aturan giliran:
  - jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor);
  - commit + push tiap kemajuan, lalu periksa bahwa commit ada di remote (`git log origin/<branch>`);
  - akhiri dengan laporan akhir atau laporan hambatan.
- Tes yang gagal: jalankan baseline di `origin/main` dulu sebelum menyebutnya bawaan. Assert tidak dilonggarkan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF.

**Titik berhenti:** PR terbuka.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit, gerbang akhir P11. 11.1m (PR 467) dan 11.1n (PR 466, mockup Settings) sudah merge. Sub-phase ini adalah sisa terakhir sebelum demo 11.2. Main chat (Opus) memeriksa dan merge. Balas bahasa Indonesia, ringkas.
