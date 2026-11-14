# p11-2p-kolom-rail

- **Judul:** 14b 11.2p Kolom chat bergeser seperlunya saat rail terbuka
- **Branch:** `fase-14b-p11-2p-kolom-rail`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P11 11.2, masukan demo ulang, gelombang 1

## Brief
Saat sidebar riwayat tersembunyi dan Session Rail terbuka (≥1280 px, docked), kolom jawaban bergeser 141 px ke kiri di semua lebar. Keputusan pemilik P11 (`docs/design/rencana-p11-2-perbaikan.md`):
- kolom bergeser hanya sejauh perlu agar tidak menimpa rail, dengan jarak 24 px;
- di 1280 sekitar 40 px; di ≥1488 tidak bergeser.

Ini mencabut pemesanan penuh `--insw` 282 px mockup 5.8 untuk posisi kolom.

Akar (audit 11.2m butir 3):
- `chat.tsx:639` (`--insw` 282 saat docked);
- `chat.tsx:723` (`paddingRight: calc(var(--insw) + 24px)` kolom gulir);
- `chat.tsx:792` (dock/komposer `paddingRight: var(--insw)`);
- `session-rail.tsx:14-20`;
- `styles.css:1266`.

Kolom `mx-auto max-w-(--chat-column-width)` dipusatkan di sisa ruang.

Kerjakan:
- Ubah rumus agar kolom dipusatkan di lebar penuh area chat. Kolom hanya bergeser ke kiri sebanyak `max(0, (tepi kanan kolom terpusat + 24) − tepi kiri rail)`. Pilih cara paling sederhana: CSS `max()`/`min()` atau perhitungan di `chat.tsx`. Komposer tetap sejajar kolom.
- Berlaku juga untuk sidebar `rail` (56) dan `expanded` (280): tidak boleh ada tabrakan dengan rail di lebar mana pun ≥1280.
- `chat-chapters.tsx` (TOC memakai `--insw`): pastikan tidak menimpa rail.
- Perbarui mockup `docs/design/mockup-14b.html` `.area`/`.scroll` + `scripts/mockup-spec.mjs` bila seksinya mengunci nilai itu.
- Perbarui tes `p5-8-area-chat-interaksi.mjs` dan gerbang `side-chat` sesuai P11.

Selesai bila:
- tabel ukur posisi kolom (seperti laporan 11.2m) di 1280/1488/1712, sidebar `hidden`/`rail`/`expanded`, rail terbuka/tertutup;
- PNG terang+gelap;
- vitest, `test:ui-sweep` seksi terkait, dan gerbang mockup hijau;
- laporan `docs/status/uji-14b/p11-2p/laporan.md`;
- PR terbuka. **Jangan merge.**

Batas: hanya berkas di atas, tanpa `app-toolbar.tsx` (11.2s).

Baca: `CLAUDE.md`, laporan 11.2m butir 3, `docs/design/rencana-perbaikan-pasca-audit-14b.md` 5.8 dan "Aturan kerja tiap sub-phase", `docs/design/rencana-p11-2-perbaikan.md` (P11).

Aturan:
- DB nyata tidak disentuh; pakai `WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik/sesi lain;
- jangan akhiri giliran saat tugas latar berjalan; commit + push tiap kemajuan;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

**Titik berhenti:** PR terbuka.

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gerbang akhir P11. Audit 11.2m (PR 494) memeriksa 7 masukan demo ulang; keputusan pemilik P10–P16 ada di `docs/design/rencana-p11-2-perbaikan.md`. Pemilik memutuskan semua pilihan visual: bila ada pilihan visual baru, berhenti dan tanya. Balas bahasa Indonesia, ringkas.
