# p11-1k-sweep-ulang-penuh

- **Judul:** 14b 11.1k Sweep ulang penuh gerbang (audit saja)
- **Branch:** `fase-14b-p11-1k-sweep-ulang-penuh`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P11 tahap 3 ([rencana-p11-perbaikan-gerbang.md](../../design/rencana-p11-perbaikan-gerbang.md))

## Brief

Semua perbaikan gerbang P11 sudah merge:

| Sub-phase | Isi | PR |
|---|---|---|
| 11.1e | gerbang + seed | #455 |
| 11.1f | sidebar 280 px | #453 |
| 11.1g | kartu | #454 |
| 11.1h | activity chat | #459 |
| 11.1i | rail + side chat | #457 |
| 11.1j | Inbox | #458 |
| T10 | — | #461 |
| 11.1l | status Waiting subagen | #462 |

Sub-phase ini mengukur ulang dan menyusun daftar beda yang tersisa untuk 11.2 (demo pemilik). **Audit saja: tidak mengubah kode UI, skrip gerbang, atau seed.**

**Prasyarat:** PR 462 (11.1l) sudah merge ke `main`. Bila belum, berhenti dan lapor.

Kerjakan:
1. Sweep penuh 11 seksi dari `origin/main` terbaru:

   ```
   npm run gerbang:mockup -- --section <id> --state all --widths 1280,1488,1712,1920 --themes light,dark
   ```

   - Folder mentah disimpan di luar repo.
   - Tambah pemeriksa crash #185: seksi `chat-stream`, keadaan `crash-185` dan `crash-185-rail-tutup`, lebar 1488/1600/1712.
2. Untuk **setiap** beda yang pernah dicatat di laporan 11.1, 11.1c, dan 11.1d (B*, S*, I*, T*, SB*, SR*, SG1, SC*, CC*, CS*, AS*, K*, G*, N*), tulis status akhirnya beserta bukti PNG. Status yang dipakai:
   - **gugur**;
   - **sengaja**: keputusan pemilik tercatat, misalnya 280 px, "Manual", tombol primer, K3, atau lencana mode;
   - **tetap** dengan tingkat Besar/Sedang/Kecil;
   - **artefak data/stream tiruan**.
3. Catat beda **baru** bila ada, bernomor Besar/Sedang/Kecil. Bila beda baru itu muncul dari PR gelombang 1/2, sebut PR-nya.
4. Catat galat konsol dan crash dari `console.json` semua folder.
5. Tulis `docs/status/uji-14b/p11-1k/laporan.md` dengan format laporan 11.1c:
   - ringkasan per seksi;
   - tabel status semua beda lama;
   - beda baru;
   - konsol/crash;
   - batas pemeriksaan: berapa pasangan yang dilihat langsung dan berapa yang disimpulkan.

   Lampirkan PNG berdampingan 1280 + 1712 terang+gelap hanya untuk beda yang **tetap** atau **baru**.
6. Tambah bagian **"Untuk 11.2"**: daftar singkat yang perlu dilihat pemilik saat demo, yaitu beda tetap, keputusan sengaja yang perlu dikonfirmasi ulang, dan keadaan yang tidak bisa difoto.
7. Buka PR, lalu lapor ke main chat. **Jangan merge.**

Baca:
- `CLAUDE.md`;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-p11-perbaikan-gerbang.md`;
- `docs/design/gerbang-mockup.md`;
- laporan `docs/status/uji-14b/` p11-1, p11-1b, p11-1c, p11-1d, p11-1e, p11-1f, p11-1g, p11-1h, p11-1i, p11-1j, p11-1l, t10;
- `docs/design/apple-design.md` §11 (keputusan tercatat).

Aturan:
- `WORKS_DATA_DIR` sementara; DB nyata tidak disentuh.
- Prasyarat worktree baru: `npm ci`, `node node_modules/electron/install.js`, dan `npm run build` di `apps/ui`.
- Aturan giliran:
  - jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor);
  - commit + push tiap kemajuan, lalu periksa bahwa commit ada di remote (`git log origin/<branch>`);
  - akhiri dengan laporan akhir atau laporan hambatan.
- Bila sebuah keadaan gagal difoto karena gerbang rusak, catat sebagai temuan dan jangan perbaiki skripnya.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

**Titik berhenti:** PR laporan terbuka.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit, gerbang akhir P11. Pemilik (2026-11-13) memilih memperbaiki semua beda UI nyata mengikuti mockup sebelum 11.2. Perbaikan 11.1e–11.1j, T10, dan 11.1l sudah merge. 11.1k adalah pengukuran akhir sebelum demo. Sesudahnya: 11.2 demo dan uji ulang pemilik, lalu 11.3 laporan akhir. Main chat (Opus) memeriksa dan merge. Balas bahasa Indonesia, ringkas.
