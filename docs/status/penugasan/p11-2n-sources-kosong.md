# p11-2n-sources-kosong

- **Judul:** 14b 11.2n Teks kosong kartu Sources saat pencarian web tidak tersedia
- **Branch:** `fase-14b-p11-2n-sources-kosong`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P11 11.2, masukan demo ulang, gelombang 2

## Brief
Kartu Sources di Session Rail menulis "0 · No sources for this answer" padahal jawaban memuat tautan. Audit 11.2m butir 1 (`docs/status/uji-14b/p11-2m/laporan.md`):
- kartu hanya membaca `webSources` dari tool `web_search` (`sources-card.tsx:79`, `finalize.py:192`);
- `web_search` hanya ditawarkan ke model bila kunci Tavily terisi (`tavily_configured()`, `web_search.py:88`).

Keputusan pemilik P10 (`docs/design/rencana-p11-2-perbaikan.md`):
- kartu tetap hanya memuat hasil pencarian web;
- tautan dalam teks jawaban tidak dihitung;
- bila pencarian web tidak tersedia (kunci Tavily kosong), teks kosong menjelaskannya dan menunjuk ke Settings › Models & keys › API keys.

Kerjakan:
- Cari cara yang sudah ada bagi UI untuk tahu apakah Tavily terisi (status kunci di `keys-section.tsx` / API kunci). Jangan buat endpoint baru bila data itu sudah tersedia.
- Bila tidak tersedia, teks kosong kartu menjelaskan bahwa pencarian web belum diatur. Sertakan tautan/aksi yang membuka Settings › Models & keys › API keys, dengan pola navigasi Settings yang sudah ada.
- Bila tersedia tetapi jawaban tanpa sumber, teks kosong tetap seperti sekarang.
- Teks literal Inggris, gaya teks kosong yang sudah ada (13/12 px, muted). Bila kalimat atau bentuk aksi perlu dipilih, berhenti dan tanya pemilik dengan pilihan ganda; rekomendasi pertama.
- Tes `sources-card.test.tsx` untuk dua keadaan. Gerbang `sources` tetap hijau.

Selesai bila:
- PNG terang+gelap kartu Sources di 1280: Tavily kosong, Tavily terisi tanpa sumber, dan dengan 5 sumber (tak berubah);
- klik aksi membuka pane API keys;
- vitest, `test:ui-sweep` seksi terkait, gerbang `sources` hijau;
- laporan `docs/status/uji-14b/p11-2n/laporan.md`;
- PR terbuka. **Jangan merge.**

Batas: `sources-card.tsx` dan berkas terkait kartu itu. Jangan ubah `keys-section.tsx` (11.2q) kecuali hanya membaca ekspornya.

Baca: `CLAUDE.md`, laporan 11.2m butir 1, `docs/design/rencana-p11-2-perbaikan.md` (P1, P10).

Aturan:
- DB nyata tidak disentuh; pakai `WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik/sesi lain;
- jangan akhiri giliran saat tugas latar berjalan; commit + push tiap kemajuan;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

**Titik berhenti:** PR terbuka.

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gerbang akhir P11. Audit 11.2m (PR 494) memeriksa 7 masukan demo ulang. Keputusan pemilik P10–P16 ada di `docs/design/rencana-p11-2-perbaikan.md`. Gelombang 1 (11.2o, 11.2p, 11.2s) sudah merge. Pemilik memutuskan semua pilihan visual. Balas bahasa Indonesia, ringkas.
