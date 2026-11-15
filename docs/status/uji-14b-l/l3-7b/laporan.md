# Laporan 14b-L L3.7b Cari daftar Webhooks dan Tool hooks

- Branch: `fase-14b-l3-7b-cari-webhooks`. Berkas: `components/settings/webhooks-card.tsx`, `tool-hooks-card.tsx` + tes. `developer-section.tsx`, backend tidak diubah.
- Pola L3.7a: `ListToolbar` (kolom cari + "N of M"), hanya tampil bila daftar > 10 baris; tanpa hasil "No results". Placeholder "Search webhooks…" dan "Search hooks…" (pola disetujui). Webhooks mencari nama + instruksi; Tool hooks mencari nama + perintah + nama tool.
- **Filter tidak dibuat (titik berhenti):** webhooks tidak punya kategori tetap (hanya status terakhir); tool hooks punya event (Before/After a tool) tetapi grup menu filter butuh teks baru di luar mockup. Opsi bila pemilik mau: (1) filter "Event" (Before a tool / After a tool) di Tool hooks; (2) filter "Last result" di Webhooks.
- **Data nyata:** `max_hooks` tool hooks = 20, jadi bisa > 10; webhooks tanpa batas di UI. Keduanya jarang > 10 pada pemakaian pribadi; dikerjakan karena murah.
- Tes: vitest `webhooks-card` + `tool-hooks-card` (ambang 10 vs 11, cari, hitungan, tanpa hasil) lulus; `src/components/settings` 255 lulus; `design-tokens` + `motion` 123 lulus; lint 0 galat.
- Electron nyata (`apps/desktop/test/l3-7b-cari-webhooks-interaksi.mjs`, data sementara, GET hooks/tool-hooks diganti 12 baris): 16/16 lulus terang + gelap 1280.
- Tangkapan: `light|dark-webhooks.png`, `light|dark-hooks.png`.
