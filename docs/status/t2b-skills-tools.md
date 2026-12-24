# T2b: halaman Skills & tools tanpa tab
- Status: **sesi 1 selesai, sesi 2 sebagian** (merge main dan Catalog/Sources). Belum diuji di Electron. Tidak ada PR.
- Diperbarui: 2026-12-24 (worker Orca task_00e6ff8ae769, Sonnet 5.6)
- Branch / worktree: `t2b-skills-tools` di `D:\Works-AI-Agent\t2b-skills-tools`
- Acuan: `docs/design/mockup-memory-skills.html` (rinci), `docs/design/mockup-tasks-memory-skills-tanpa-tab.html` (gaya), "Sesi 2" di `docs/status/t2-memory-skills.md`

## Selesai
- Sesi 1: daftar satu halaman, rincian, tambah, tinjau, Catalog dan Sources; alamat lama `?tab=` / `?item=` dialihkan. Usulan skill dari Learning masuk kotak Waiting. Inbox membuka halaman tinjau; tool dan plugin tanpa Approve langsung (keputusan pemilik 24 Desember 2026). 12 skrip `apps/desktop/test/` mengikuti halaman baru (`8eefbf55`).
- `origin/main` digabung (`2378e912`, membawa 34.18b-2).
- Catalog dan Sources dirapikan sesuai mockup (`8563e0b4`):
  - Catalog berupa daftar ringkas; tier, lisensi, sumber, dan "Missing" ada di `/skills-tools/catalog/$item`.
  - "Installed from the catalog" pindah ke rincian skill: kartu "From the catalog" dan baris "Remove from catalog" di kartu Delete.
  - Tambahan di luar mockup: kartu "Left in the catalog" di Sources, untuk butir disetujui yang tidak punya halaman (skill-nya sudah dihapus, atau impor bukan skill). Tanpa itu, fungsi hapus dari katalog hilang dan butir itu tidak bisa diimpor ulang.

## Verifikasi sesi 2 (belum lengkap)
- Tes Catalog ditulis lebih dulu: 6 gagal sebelum perbaikan.
- `tsc --noEmit` (apps/ui): lulus.
- `eslint` penuh apps/ui: 0 galat. Sesudah dua hook dipindah ke `skills-tools-data.ts`, hanya `components/knowledge` dan `routes` yang dicek ulang: 0 galat, 1 peringatan lama (`chat.tsx`).
- Vitest (`--maxWorkers=2`): `skills-tools`, `catalog-tab`, `design-tokens` 220 lulus. Sebelum hook dipindah: 8 berkas terkait lain 276 lulus, 5 berkas penjaga 20 lulus.
- `npm run build`, Electron, skrip desktop, screenshot, PR, CI: **tidak dijalankan**.

## Sisa (compact pertama terjadi sebelum butir 5, jadi berhenti di sini)
1. Butir 3: `lib/settings-index.ts` masih memberi pane `plugins`, yang tidak ada di `PANES` (`routes/settings.tsx`). Dari membaca kode saja, hasil pencarian itu kemungkinan tanpa label pane; tautannya dialihkan ke `?type=plugin`.
2. Butir 4: `22u-knowledge-interaksi.mjs`, `p11-2t2-tab-knowledge.mjs`, `l4-6-knowledge-interaksi.mjs` masih mengharapkan segmen Knowledge lama. Jalankan hanya skrip yang menyentuh Skills & tools, Memory, dan Inbox, satu per satu. Kegagalan yang juga terjadi di `main` dicatat saja.
3. Butir 5: Electron dengan `WORKS_DATA_DIR` sementara; screenshot gelap dan terang 1280 px, ditambah 720 px untuk daftar (daftar dengan Waiting, rincian skill, tinjau tool, tambah skill, Catalog, Sources, Inbox dengan Review); dua lembar PNG berlabel Indonesia.
4. Butir 6: PR ke `main`, kawal sampai `ci-ok` hijau. Jangan merge.

## Fungsi lama yang belum punya tempat / celah
- Isian env untuk tool yang sudah aktif: API tidak menyediakan `env_set` (UI lama juga tidak).
- Connector yang tidak tersambung tidak muncul di daftar Connectors.
