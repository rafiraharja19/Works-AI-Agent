# Laporan 14b-L L3.9 Dialog Configure MCP

- Branch: `fase-14b-l3-9-configure-mcp` (base `fase-14b-3c-integrasi`). Berkas: `components/settings/access-section.tsx`, `mcp-env-editor.test.tsx`. Backend, `developer-section.tsx` tidak diubah.
- Pola custom connector (14b): tombol **Configure variables** di rincian server membuka dialog; satu baris per variabel yang dideklarasikan (`VariableRow`: nama mono + pill Set/Missing, input password, hint di bawah, Remove hanya untuk nilai yang tersimpan khusus server ini, dengan konfirmasi). "Add variable…" (nama + nilai) terlipat di tombol **Advanced**. Nilai tidak pernah ditampilkan ulang; input selalu kosong.
- Tombol tersembunyi bila server tidak mendeklarasikan env (`manifest.env` kosong); rincian server menampilkan ringkasan "N variables · M missing / All set" bila ada.
- Keputusan: lihat `docs/status/keputusan-3c/l3-9.md` (ikon gear "Configure" tetap membuka rincian di tempat, sesuai L3.6).
- Tes: `mcp-env-editor.test.tsx` ditulis ulang (baris per variabel + Set/Missing tanpa nilai, tersembunyi tanpa env, simpan + kosongkan, Advanced terlipat + validasi nama, Remove hanya nilai server + konfirmasi); `access-section.test.tsx` tetap lulus; `src/components/settings` 255 lulus; `design-tokens` + `motion` 123 lulus; lint 0 galat.
- Electron nyata (`apps/desktop/test/l3-9-configure-mcp-interaksi.mjs`, GET `/api/mcp/servers` diganti 2 server): 16/16 lulus terang + gelap 1280. Tangkapan: `light|dark-dialog.png`, `light|dark-dialog-advanced.png`.
