# Laporan 14b-L L3.3 Nama ramah di Settings

- Branch: `fase-14b-l3-3-nama-ramah`. Keputusan pemilik: opsi B (nama provider di Usage + daftar kapabilitas terstruktur). Backend tidak diubah.
- **Kapabilitas** (`providers-section.tsx`, `ModelCard`): keputusan pemilik: chip Vision dihapus. Grup `role="group" aria-label="Capabilities"`: baris "Vision" dengan `Switch` (perilaku simpan sama seperti chip lama, `aria-label` Vision lewat label baris) dan baris "Max output" (angka polos, hanya bila `max_output_tokens` ada). Teks bantuan menjadi "What this model can do." (tanpa "Click to toggle"); lencana "No price set" tetap.
- **Usage** (`usage-section.tsx`): `provider_id` diganti nama provider dari `providersApi.list` (kartu "By model" dan tabel "By day and model"); id tak dikenal jatuh ke id. Di tabel, id asli ada di atribut `title`.
- **Tidak berubah**: `model_id` tetap judul kartu/baris (tak ada display name model di data; backend tak diubah). Combobox Provider di form model sudah memakai nama.
- **Tidak ditemukan / dicatat saja**: `worktree_id` di `external-agents-section.tsx:111` (teks dialog hapus worktree; tak diubah); ref `env:` di form provider (placeholder/isian kunci, memang perlu id); ID MCP/plugin/subagen tak tampil mentah di Settings.
- Tes: vitest `providers-keys.test.tsx` (kapabilitas terstruktur, Switch Vision, tanpa "Click to toggle", tanpa `{`) dan `usage-section.test.tsx` (nama ramah, id di tooltip, cadangan id). `src/components/settings` 240 lulus, `design-tokens` + `motion` hijau, `tsc` bersih, lint 0 galat.
- Electron nyata (`apps/desktop/test/l3-3-nama-ramah-interaksi.mjs`, data sementara, `GET /api/usage` diganti data contoh): 18/18 lulus terang + gelap 1280.
- Tangkapan: `light|dark-kartu-model.png` (Switch Vision), `light|dark-usage.png`.
