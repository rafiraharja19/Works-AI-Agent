# Fase 30.9c: dokumen keputusan Fase 30, lisensi logo, cakupan logo

- Status: selesai (hanya dokumen); menunggu CI dan merge.
- Temuan audit yang ditutup: `S2` (lisensi MIT penuh), `S3` (keputusan belum di A11, penunjuk PROVENANCE salah), `R9` sebagian (nomor baris dan teks `cakupan-logo-penyedia.md`).
- `docs/design/works-design.md`: Lampiran A §11 menambah 9 entri keputusan pemilik 2026-12-09 (item 94, logo item 90); penunjuk logo di §6 kini `apps/ui/src/assets/logos/PROVENANCE.md`.
- `docs/design/mockup-acuan.md`: "Selisih terbuka" jadi KEPUTUSAN (radius dialog 16 px, Switch 32×18 tetap).
- `THIRD_PARTY_NOTICES.md`: teks MIT penuh Orca (Lovecast Inc.), lobe-icons (LobeHub), Ollama; ringkasan CC0 simple-icons; ditandai prasyarat rilis publik. Teks diambil dari `gh api repos/<repo>/license`.
- `docs/design/cakupan-logo-penyedia.md`: nomor baris A1, B2, B3 (dan B4, B6-B9) diverifikasi dengan rg di kode; teks B7, B8, B9 diselaraskan dengan kode terpasang. C13/C16 (sudah diperbarui 30.9d) tidak diubah.
- `docs/PLAN.md`: baris Fase 30 diperbarui.
- Sisa `R9` (penjaga SVG, id unik, hash PROVENANCE) sudah di main lewat commit 739b08f7; bukan bagian slice ini.
