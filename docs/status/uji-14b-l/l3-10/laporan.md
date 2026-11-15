# Laporan 14b-L L3.10 Daftar kunci

- Branch: `fase-14b-l3-10-daftar-kunci` (base `fase-14b-3c-integrasi`). Berkas: `components/settings/keys-section.tsx`, `providers-section.tsx` + tes. Backend tidak diubah; tidak ada nilai rahasia yang baru tampil.
- Baris kunci (mockup 14c): nama, lencana sumber, nilai tersamar mono `…abcd` (hanya 4 akhir yang sudah dikirim backend), menu ⋯ **Replace / Test / Remove** (Remove dengan konfirmasi). Replace membuka kolom tempel (password, selalu kosong) + Save/Cancel. Kunci belum diisi menampilkan kolom tempel langsung.
- Developer mode (`useDeveloperMode`): tanpa Developer mode **tidak** tampil (a) nama internal kunci (`groq_api_key`), (b) kalimat ".env" (intro kartu dan catatan "Using X from the .env file"), (c) ref `env:...` di baris provider (diganti "Key N"; ref `secret:` tetap tampil), (d) petunjuk/placeholder `env:` di form provider (diganti `secret:name`). Developer mode menampilkan semuanya seperti sebelumnya.
- Keputusan teks: `docs/status/keputusan-3c/l3-10.md`.
- Tes: `keys-section.test.tsx` (…abcd, tanpa nilai, tersembunyi vs Developer mode, Replace menyimpan di nama yang sama), `providers-keys.test.tsx` (ref env: hanya di Developer mode); `src/components/settings` 259 + `src/routes` 47 lulus; tsc bersih; `design-tokens` + `motion` 123 lulus; lint 0 galat.
- Electron nyata (`apps/desktop/test/l3-10-daftar-kunci-interaksi.mjs`, GET `/api/secrets` diganti 2 kunci): 16/16 lulus terang + gelap 1280, mode biasa + Developer. Tangkapan: `light|dark-menu|replace|dev.png`.
