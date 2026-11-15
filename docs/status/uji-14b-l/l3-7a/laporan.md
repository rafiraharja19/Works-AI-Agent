# Laporan 14b-L L3.7a Cari daftar Approvals rules, Browser sites, Vault

- Branch: `fase-14b-l3-7a-cari-daftar`. Berkas: `components/settings/approvals-section.tsx`, `components/settings/browser-section.tsx` + tes. `routes/settings.tsx`, backend, pane lain tidak diubah.
- Pola L3.6: `ListToolbar` (kolom cari + hitungan "N of M"), hanya tampil bila daftar > 10 baris (13e). Tanpa hasil memakai teks "No results".
- Aturan Approvals: cari pada pola + catatan; filter lewat menu `ListToolbar` (grup Action: All/Allow/Deny, Applies to: All/Shell command/File change/MCP call). Browser sites dan Vault: cari saja (data tanpa kategori; Vault mencari nama + situs).
- **Teks baru di luar mockup (butuh keputusan pemilik):** "Search rules", "Search sites", "Search vault" (label + placeholder `…`); tombol filter memakai label bawaan komponen "Kind" untuk aturan; grup menu "Action" dan "Applies to" (label baris yang sudah ada di form tambah aturan). Mockup tidak menggambar kolom cari di tiga daftar ini.
- Tes: vitest `approvals-section.test.tsx` + `browser-section.test.tsx` (ambang 10 vs 11, cari, hitungan, tanpa hasil) lulus; `src/components/settings` 249 lulus; `design-tokens` + `motion` 127 lulus; lint 0 galat.
- Electron nyata (`apps/desktop/test/l3-7a-cari-daftar-interaksi.mjs`, data sementara, GET approval-policy/browser/vault diganti 12 baris): 24/24 lulus terang + gelap 1280.
- Tangkapan: `light|dark-rules.png`, `light|dark-sites.png`, `light|dark-vault.png`.
