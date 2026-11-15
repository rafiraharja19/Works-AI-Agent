# Laporan 14b-L L3.3 Nama ramah di Settings

- Branch: `fase-14b-l3-3-nama-ramah`. Keputusan pemilik: opsi B (nama provider di Usage + daftar kapabilitas terstruktur). Backend tidak diubah.
- **Kapabilitas** (`providers-section.tsx`, `ModelCard`): grup `role="group" aria-label="Capabilities"` berisi baris label + nilai: `Vision` On/Off, `Max output` (hanya bila `max_output_tokens` ada; angka polos). Chip toggle "Vision" tetap (satu-satunya yang dibaca backend). Teks baru, menunggu persetujuan pemilik.
- **Usage** (`usage-section.tsx`): `provider_id` diganti nama provider dari `providersApi.list` (kartu "By model" dan tabel "By day and model"); id tak dikenal jatuh ke id. Di tabel, id asli ada di atribut `title`.
- **Tidak berubah**: `model_id` tetap judul kartu/baris (tak ada display name model di data; backend tak diubah). Combobox Provider di form model sudah memakai nama.
- **Tidak ditemukan / dicatat saja**: `worktree_id` di `external-agents-section.tsx:111` (teks dialog hapus worktree; tak diubah); ref `env:` di form provider (placeholder/isian kunci, memang perlu id); ID MCP/plugin/subagen tak tampil mentah di Settings.
- Tes: vitest baru `providers-keys.test.tsx` (kapabilitas terstruktur, tanpa `{`) dan `usage-section.test.tsx` (nama ramah, id di tooltip, cadangan id). `src/components/settings` 363 lulus, `design-tokens` + `motion` hijau, `tsc` bersih, lint 0 galat.
- Electron nyata (`apps/desktop/test/l3-3-nama-ramah-interaksi.mjs`, data sementara, `GET /api/usage` diganti data contoh): 14/14 lulus terang + gelap 1280.
- Tangkapan: `light|dark-kartu-model.png`, `light|dark-usage.png`.
- Opsi tata letak untuk pemilik: (1) seperti sekarang, daftar di bawah chip (Vision tampil dua kali: chip + baris); (2) hapus chip, toggle jadi Switch di baris "Vision"; (3) daftar ringkas satu baris "Vision · Max output 8192" tanpa baris.
