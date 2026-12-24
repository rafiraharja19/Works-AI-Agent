# T2b sesi 1: halaman Skills & tools tanpa tab
- Status: **belum selesai**. Berhenti karena batas 2 compact; serah terima. Tidak ada PR.
- Diperbarui: 2026-12-24 (worker Orca task_3b18a173e5e8, Sonnet 5.6)
- Branch / worktree: `t2b-skills-tools` di `D:\Works-AI-Agent\t2b-skills-tools`
- Acuan: `docs/design/mockup-memory-skills.html` (rinci), `docs/design/mockup-tasks-memory-skills-tanpa-tab.html` (gaya), "Sesi 2" di `docs/status/t2-memory-skills.md`

## Selesai
- Tes kontrak seluruh sesi 1 di `apps/ui/src/routes/skills-tools.test.tsx` (24 tes). Terhadap kode lama 23 gagal.
- Langkah 2: rincian `/skills-tools/$kind/$name` (skill, plugin, tool, connector) dan halaman tambah `/skills-tools/add/$kind` (skill, plugin, tool), dengan jejak, tombol kembali, hapus paling bawah berkonfirmasi, dan peringatan isian belum disimpan.
- Rute lama diganti nama jadi `skills-tools.index.tsx` supaya rute anak bisa tampil. Halaman daftar lama (bertab) masih utuh.
- Halaman baru **belum ditautkan** dari daftar; hanya bisa dibuka lewat alamat.

## Verifikasi (sesi ini)
- `npm run typecheck` (apps/ui): lulus.
- `eslint --quiet` pada `components/knowledge`, `plugins-section.tsx`, `tools-api.ts`, `routes`: 0 error. Lint penuh hanya terlihat sebagian (peringatan `react-refresh`); jalankan ulang.
- Vitest (8 berkas, `--maxWorkers=2`): 212 lulus, 16 gagal, semuanya di `skills-tools.test.tsx` (langkah 1 dan 3–6 belum dikerjakan). CI akan merah sampai selesai.
- Build, Vitest lain yang terdampak, Electron: **belum dijalankan**.

## Sisa sesi 1
Urutan supaya tiap commit bisa di-build:

1. **Langkah 3, tinjau** `/skills-tools/review/$kind/$name` (`skill`, `catalog` = id item, `tool`, `plugin`, `lesson` = id usulan).
   - Cari butir di query antrean yang sama; bila tidak ada tampilkan "This item is no longer waiting."
   - `ProposalCard` (skills-tab) dan `ItemCard` (catalog-tab) selalu terbuka; Approve mati sampai rincian termuat. Semua syarat lama tetap (`blocked` tool, `install_problem`, teks konfirmasi). Cabang approved `ItemCard` tetap punya "Remove from catalog".
   - Approve plugin diberi dialog konfirmasi. `onDone`: pindah halaman dulu, baru invalidasi.
2. **Langkah 1 + 6, daftar dan Catalog.**
   - Urutan: "Waiting for your approval" (hanya bila berisi, jumlah di `badge` PaneCard), Skills, Plugins, Tools, Connectors, Deleted skills. 5 baris + "Show all N". Satu kotak cari "Search skills and tools", menu "Type". Baris Waiting hanya punya Review (`aria-label="Review <nama>"`) dan Reject; kotak Waiting hilang saat mencari; satu antrean gagal tidak menyembunyikan yang lain.
   - Simpan cari, saringan, Show all, dan gulir per QueryClient (pola `memory-page.tsx`). Baris tambah: "Add skill", "Add plugin", "New tool", "Manage connectors in Settings"; tautan "Add from catalog".
   - Data tool sudah ada: `skills-tools-data.ts` (`useToolItems`, `pluginsQuery`, `connectorOf`).
   - Rute `skills-tools.catalog.index/.catalog.$item/.catalog.sources` memakai `CatalogTab` + jejak; `RecommendedView` (catalog-tab ~406) membaca `item` dari search, ganti ke parameter rute. Catalog punya baris "Catalog sources".
   - `validateSearch` baru `{section?: "waiting"; type?}`, `beforeLoad` mengalihkan `?tab=&item=`; ubah juga `knowledge.tsx` dan `settings.tsx` (plugins menjadi `{type:"plugin"}`). Hapus `search: { tab: "installed" }` sementara di `skills-tools-shell/detail/add.tsx`.
   - Hapus yang tak terpakai: `SkillsTab`, `WaitingTab`, daftar `ToolsCard`, `ToolsSection`, `PluginsInstalled`, `PluginProposalRow`, `useSkillsToolsCounts`; sesuaikan `catalog-tab.test.tsx`, `tools-card.test.tsx`, `tabs-toolbar.test.tsx`.
3. **Langkah 4:** usulan skill Learning (`learningApi.proposals`, `kind === "skill"`) masuk Waiting dan `useWaitingCount`; ditinjau di `review/lesson/<id>` ("Send to safety checks"). `learning-card.tsx` tinggal pengaturan + satu tautan; ubah `learning-card.test.tsx` (baris ~57, ~131).
4. **Langkah 5:** `inbox-page.tsx` (skill/tool/plugin menunggu menuju `review/<kind>/<key>`; `pages.test.tsx:68`), `app-sidebar.tsx:224`, `inspector/git-row.tsx:149`, `settings/browser-section.tsx:114`, `lib/settings-index.ts`, `memory.test.tsx` (alamat lama ~278–302).
5. Gerbang: Vitest terkait termasuk `text-sweep`, typecheck, lint, `rtk vite build`.

## Sesi 2
Rapikan isi Catalog dan Sources. "Installed from the catalog" masih di halaman Catalog (mockup memindahkannya ke rincian skill).

## Sesi 3
Electron, screenshot terang dan gelap, PR. Periksa skrip `apps/desktop/test/` yang memakai alamat lama.

## Fungsi lama yang belum punya tempat / celah
- Isian env untuk tool yang sudah aktif: API tidak menyediakan `env_set` (UI lama juga tidak).
- Connector yang tidak tersambung tidak muncul di daftar Connectors.

## Pertanyaan untuk pemilik
- Inbox punya tombol Approve langsung untuk tool dan plugin. Task meminta "Approve baru aktif di halaman tinjau, tidak dari daftar". Apakah tombol Inbox juga harus diganti "Review"? Belum diubah.
