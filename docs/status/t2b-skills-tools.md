# T2b sesi 1: halaman Skills & tools tanpa tab
- Status: **belum selesai**. Sesi 1b berhenti setelah compact pertama, sebelum ada edit untuk butir 2a. Tidak ada PR.
- Diperbarui: 2026-12-24 (worker Orca task_792be1652bf9, Sonnet 5.6)
- Branch / worktree: `t2b-skills-tools` di `D:\Works-AI-Agent\t2b-skills-tools`
- Acuan: `docs/design/mockup-memory-skills.html` (rinci), `docs/design/mockup-tasks-memory-skills-tanpa-tab.html` (gaya), "Sesi 2" di `docs/status/t2-memory-skills.md`

## Selesai
- Tes kontrak seluruh sesi 1 di `apps/ui/src/routes/skills-tools.test.tsx` (24 tes).
- Langkah 2: rincian `/skills-tools/$kind/$name` (skill, plugin, tool, connector) dan halaman tambah `/skills-tools/add/$kind` (skill, plugin, tool).
- Langkah 3 (commit `59f5c7ff`): halaman tinjau `/skills-tools/review/$kind/$name` untuk `skill`, `catalog`, `tool`, `plugin`, dan `lesson` (`skills-tools-review.tsx`). Approve mati sampai rincian termuat; Approve plugin kini berkonfirmasi.
- `app-toolbar.test.tsx` disesuaikan dengan nama rute baru dan `<h1>` milik `skills-tools-shell.tsx`.
- Halaman rincian, tambah, dan tinjau **belum ditautkan** dari daftar; halaman daftar lama (bertab) masih utuh.

## Verifikasi (sesi 1b)
- `npm run typecheck` (apps/ui): lulus.
- `eslint --quiet` pada `components/knowledge`, `plugins-section.tsx`, rute tinjau: bersih. Lint penuh **tidak dijalankan**.
- Vitest `skills-tools.test.tsx`: 9 lulus, 15 gagal (daftar di bawah).
- Vitest terkait lain + `text-sweep` (`--maxWorkers=2`): 127 lulus, 2 gagal di `app-toolbar.test.tsx`; setelah diperbaiki berkas itu 18/18 lulus.
- `npm run build` (vite build): lulus.
- Electron, screenshot: tidak dijalankan (bukan cakupan sesi ini). CI akan merah selama 15 tes di bawah belum hijau.

## Tes yang masih merah (`skills-tools.test.tsx`, 15)
- Butir 2a:
  - "one search box for every group; a menu filters by type"
  - "skill: opens from the list, shows tampered warning, toggles, Delete last and confirmed"
  - "a waiting row only reviews or rejects; Approve lives on the review page"
- Butir 2a **dan** 3: "has no tabs: waiting on top..., five rows with Show all" (menunggu `label-allergens` dari Learning di kotak Waiting).
- Butir 2b: 10 tes alamat lama (`?tab=installed|waiting|catalog|catalog&item=github|sources`, `/knowledge?tab=skills[&view=waiting|sources]`, `/knowledge?tab=catalog&item=github`, `/settings?section=plugins`) dan "Catalog and Sources keep their cards, with a trail back".

## Sisa sesi 1 (urutan)
1. **Butir 2a, daftar** (`routes/skills-tools.index.tsx`, komponen daftar baru).
   - Urutan: "Waiting for your approval" (hanya bila berisi, jumlah di `badge` PaneCard), Skills, Plugins, Tools, Connectors, Deleted skills. 5 baris + "Show all N". Satu kotak cari "Search skills and tools", menu "Type". Baris Waiting hanya Review (`aria-label="Review <nama>"`) dan Reject; kotak Waiting hilang saat mencari; satu antrean gagal tidak menyembunyikan yang lain. Tanpa Approve.
   - Simpan cari, saringan, Show all, dan gulir per QueryClient (pola `memory-page.tsx`: `WeakMap<QueryClient, View>`, `PageShell` `scrollRef`/`onScroll`, `ListToolbar` `filter={{label:"Type", groups:[...]}}`). Fokus `?section=waiting`: pola `memory-suggestions.tsx`.
   - Baris tambah: "Add skill", "Add plugin", "New tool", "Manage connectors in Settings"; tautan "Add from catalog". Kosong: "No <type> installed yet.", "Nothing matches" + "Clear search" (mockup baris ~370–516).
   - Data tool: `skills-tools-data.ts` (`useToolItems`, `pluginsQuery`, `connectorOf`).
2. **Butir 2b, rute dan pembersihan.**
   - Rute `skills-tools.catalog.index/.catalog.$item/.catalog.sources` memakai `CatalogTab` + jejak (`SkillsToolsShell`); `RecommendedView` (catalog-tab ~406) membaca `item` dari search, ganti ke parameter rute. Catalog punya baris "Catalog sources".
   - `validateSearch` baru `{section?: "waiting"; type?}`, `beforeLoad` mengalihkan `?tab=&item=`; ubah juga `knowledge.tsx` dan `settings.tsx` (plugins menjadi `{type:"plugin"}`).
   - Hapus `search: { tab: "installed" }` sementara di `skills-tools-shell/detail/add/review.tsx`.
   - Hapus yang tak terpakai: `SkillsTab`, `WaitingTab`, daftar `ToolsCard` (pertahankan `CreateToolForm`), `ToolsSection` (pertahankan `WaitingCard`), `PluginsInstalled`, `useSkillsToolsCounts`. **Jangan hapus `PluginProposalRow`**: dipakai halaman tinjau.
   - Sesuaikan `tools-card.test.tsx`, `tabs-toolbar.test.tsx`, dan `catalog-tab.test.tsx` (satu tes "is empty when nothing is waiting" masih memakai `WaitingTab`; hapus atau pindahkan).
3. **Butir 3 (langkah 4):** usulan skill Learning (`learningApi.proposals`, `kind === "skill"`) masuk Waiting dan `useWaitingCount`; baris menuju `review/lesson/<id>` (halaman tinjaunya sudah jadi). `learning-card.tsx` tinggal pengaturan + satu tautan; ubah `learning-card.test.tsx` (baris ~57, ~131).
4. **Butir 4 (langkah 5):** `inbox-page.tsx` (skill/tool/plugin menunggu menuju `review/<kind>/<key>`; `pages.test.tsx:68`), `app-sidebar.tsx:224`, `inspector/git-row.tsx:149`, `settings/browser-section.tsx:114`, `lib/settings-index.ts`, `memory.test.tsx` (alamat lama ~278–302).
   - **Keputusan pemilik (24 Desember 2026):** di Inbox, tombol Approve langsung untuk tool dan plugin diganti menjadi Review yang membuka halaman tinjau. Kerjakan bersama tautan Inbox.
5. **Butir 5, gerbang:** Vitest terkait termasuk `text-sweep`, typecheck, lint penuh, `rtk npm run build` (`rtk vite build` gagal: `vite` tidak ada di PATH).

## Sesi 2
Rapikan isi Catalog dan Sources. "Installed from the catalog" masih di halaman Catalog (mockup memindahkannya ke rincian skill).

## Sesi 3
Electron, screenshot terang dan gelap, PR. Periksa skrip `apps/desktop/test/` yang memakai alamat lama.

## Fungsi lama yang belum punya tempat / celah
- Isian env untuk tool yang sudah aktif: API tidak menyediakan `env_set` (UI lama juga tidak).
- Connector yang tidak tersambung tidak muncul di daftar Connectors.
