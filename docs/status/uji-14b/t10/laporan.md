# T10 — tes sidebar bawaan p5-1 dan g1

Empat kasus Electron gagal sejak sebelum 11.1f (baseline: `../p11-1f/laporan.md`). Penyebab ada di tes yang basi, bukan di UI.

## Perubahan (hanya berkas tes + dokumen)
- `apps/desktop/test/p5-1-wadah-sidebar-interaksi.mjs`: toolbar chat `bare` (5.6, 4d2a3d22) tidak punya tombol "Toggle sidebar" (`app-toolbar.tsx:14`; tombol itu masih ada di toolbar non-bare).
  - "toggle toolbar: rail -> expanded" → "pintasan: rail -> expanded": Ctrl+Backslash dua kali (rail → hidden → expanded), assert tetap `expanded` + 280 px.
  - "toggle toolbar: expanded -> rail" → "tombol lipat: expanded -> rail" (`Collapse sidebar`), assert tetap `rail`.
  - "kolom chat kembali ke posisi awal" tidak diubah; kini lulus.
- `apps/desktop/test/g1-sidebar-interaksi.mjs`: "label grup 11 px" → "12 px". Mockup `.grp` sidebar (`mockup-14b.html:365`) = 12 px; `.grp` 11 px di baris 2136 milik modal Settings, bukan sidebar.
- Dokumen: `docs/design/apple-design.md` §sidebar (11 → 12 px), `docs/status/demo-semua.md` baris G1.

Tidak ada assert dilonggarkan; `apps/ui/src` tidak diubah.

## Bukti (Electron nyata, `WORKS_DATA_DIR` sementara, terang+gelap)
- `p5-1`: 56/56 lulus (sebelumnya 48/56).
- `g1`: 28/28 lulus (sebelumnya 26/28).
- `p2-5`: 30/30 lulus.
