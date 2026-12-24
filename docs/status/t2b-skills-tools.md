# T2b sesi 1: halaman Skills & tools tanpa tab
- Status: **belum selesai**. Butir 2a dan 2b selesai (sesi 1c); butir 3, 4, 5 belum. Tidak ada PR.
- Diperbarui: 2026-12-24 (worker Orca task_b311a973960e, Sonnet 5.6)
- Branch / worktree: `t2b-skills-tools` di `D:\Works-AI-Agent\t2b-skills-tools`
- Acuan: `docs/design/mockup-memory-skills.html` (rinci), `docs/design/mockup-tasks-memory-skills-tanpa-tab.html` (gaya), "Sesi 2" di `docs/status/t2-memory-skills.md`

## Selesai
- Tes kontrak seluruh sesi 1 di `apps/ui/src/routes/skills-tools.test.tsx` (24 tes).
- Langkah 2: rincian `/skills-tools/$kind/$name` (skill, plugin, tool, connector) dan halaman tambah `/skills-tools/add/$kind` (skill, plugin, tool).
- Langkah 3 (commit `59f5c7ff`): halaman tinjau `/skills-tools/review/$kind/$name` untuk `skill`, `catalog`, `tool`, `plugin`, dan `lesson` (`skills-tools-review.tsx`). Approve mati sampai rincian termuat; Approve plugin kini berkonfirmasi.
- `app-toolbar.test.tsx` disesuaikan dengan nama rute baru dan `<h1>` milik `skills-tools-shell.tsx`.
- Halaman rincian, tambah, dan tinjau **belum ditautkan** dari daftar; halaman daftar lama (bertab) masih utuh.

- Butir 2a (`4bc9e821`, perbaikan tipe `64eb5b8a`): daftar satu halaman `components/knowledge/skills-tools-list.tsx` (Waiting, Skills, Plugins, Tools, Connectors, Deleted skills, cari, menu Type, tautan rincian/tambah/tinjau). `4bc9e821` sendiri gagal typecheck; `64eb5b8a` memperbaikinya.
- Butir 2b (`530396f8`): rute `/skills-tools/catalog`, `/catalog/$item`, `/catalog/sources`; alamat lama `?tab=` / `?item=` dialihkan; `WaitingTab`, `SkillsTab`, daftar tools lama, `ToolsSection`, `PluginsInstalled`, `useSkillsToolsCounts` dihapus. `knowledge.tsx` tidak diubah (pengalihannya berantai lewat rute daftar; tes lulus).
- Sebagian butir 4 ikut selesai di 2b: tautan `app-sidebar.tsx`, `git-row.tsx`, `browser-section.tsx`, `inbox-page.tsx` (tab waiting menjadi `?section=waiting`), `memory.test.tsx`.

## Verifikasi (sesi 1c)
- `tsc --noEmit` (apps/ui): lulus.
- `eslint` pada berkas yang diubah: 1 galat di `skills-tools.catalog.$item.tsx` (rules-of-hooks), diperbaiki, berkas itu lalu bersih. Lint penuh tidak dijalankan.
- `npm run build` (apps/ui): lulus. Dijalankan sebelum perbaikan lint di atas; sesudahnya hanya tsc, eslint berkas itu, dan `skills-tools.test.tsx` yang diulang.
- Vitest (`--maxWorkers=2`): `skills-tools.test.tsx` 23 lulus, 1 gagal. Jalan terakhir `skills-tools`, `components/knowledge`, `pages`, `inbox-decisions`, `design-tokens`: 242 lulus, 1 gagal (tes yang sama). `memory`, `tabs-toolbar`, `git-row`, `app-toolbar`, `app-sidebar`, `text-sweep` lulus pada jalan sebelumnya.
- Electron, screenshot: tidak dijalankan. CI akan merah selama tes di bawah belum hijau.

## Tes yang masih merah (`skills-tools.test.tsx`, 1)
- "has no tabs: waiting on top, then Skills, Plugins, Tools, Connectors; five rows with Show all": menunggu `label-allergens` (usulan skill Learning, butir 3).

## Sisa sesi 1 (urutan)
3. **Butir 3 (langkah 4):** usulan skill Learning (`learningApi.proposals`, `kind === "skill"`) masuk Waiting dan `useWaitingCount`; baris menuju `review/lesson/<id>` (halaman tinjaunya sudah jadi). `learning-card.tsx` tinggal pengaturan + satu tautan; ubah `learning-card.test.tsx` (baris ~57, ~131).
4. **Butir 4 (langkah 5):** di `inbox-page.tsx`, skill/tool/plugin yang menunggu menuju `review/<kind>/<key>` (sesuaikan href di `pages.test.tsx` dan `inbox-decisions.test.tsx`). `lib/settings-index.ts` masih lewat `/settings?section=plugins` yang dialihkan ke `?type=plugin`; periksa saja.
   - **Keputusan pemilik (24 Desember 2026):** di Inbox, tombol Approve langsung untuk tool dan plugin diganti menjadi Review yang membuka halaman tinjau. Kerjakan bersama tautan Inbox.
5. **Butir 5, gerbang:** Vitest terkait termasuk `text-sweep`, typecheck, lint penuh, `rtk npm run build` (`rtk vite build` gagal: `vite` tidak ada di PATH).

## Sesi 2
Rapikan isi Catalog dan Sources. "Installed from the catalog" masih di halaman Catalog (mockup memindahkannya ke rincian skill).

## Sesi 3
Electron, screenshot terang dan gelap, PR. Skrip `apps/desktop/test/` masih memakai alamat dan label lama (`?tab=waiting|catalog|sources`, `tab=catalog` di hash, antara lain `l4-4a`, `l4-4b`, `p6-2-git`, `p9-9b`, `22u`, `l3-13b`, `adopsi-17c`); sesuaikan.

## Fungsi lama yang belum punya tempat / celah
- Isian env untuk tool yang sudah aktif: API tidak menyediakan `env_set` (UI lama juga tidak).
- Connector yang tidak tersambung tidak muncul di daftar Connectors.
