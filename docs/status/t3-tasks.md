# T3: halaman Tasks tanpa tab

Branch `t3-tasks` (dasar `main` 2b647ff7). Acuan: `docs/design/audit-navigasi-halaman.md` §7 baris T3 dan bagian Tasks di `docs/design/mockup-tasks-memory-skills-tanpa-tab.html`.

## Status (2026-12-24)

- Butir 1 selesai: commit `34b3bbd0`, sudah di-push.
- Butir 2 dan 3 belum dikerjakan (tidak ada perubahan kode). Compact pertama terjadi tepat setelah butir 2 baru dibuka dengan satu pencarian tautan (hanya membaca), sehingga aturan berhenti diterapkan. Hasil pencarian itu ada di bagian "Tautan masuk".
- Belum ada PR, Electron, dan screenshot (sesi 2).

## Yang sudah ada (butir 1)

- Rute `/tasks/$kind/$id` (`routes/tasks.$kind.$id.tsx`), `kind` = `job`, `reminder`, atau `workflow`; `id` = `new` untuk tambah.
- `components/tasks/task-detail-page.tsx`: jejak Tasks, rincian, tambah, Delete paling bawah dengan konfirmasi.
- `JobForm`, `RunsList`, `ReminderForm`, `WorkflowEditor` (dulu `Editor`), dan `RunCard` kini diekspor. Tiga form memakai `useUnsavedPrompt`.
- `routes/tasks.tsx` menjadi `routes/tasks.index.tsx`, isinya masih bertab. Daftar lama utuh, dan belum ada yang menautkan ke halaman rincian.
- Tes: `routes/tasks.test.tsx` (7 tes halaman rincian).

## Verifikasi (pada `34b3bbd0`)

| Perintah | Hasil |
|---|---|
| Vitest `routes/tasks.test.tsx`, `tabs-toolbar.test.tsx`, `components/tasks`, `pages.test.tsx` | 10 berkas, 60 tes lulus |
| Vitest `text-sweep`, `primary-buttons`, `design-tokens` | 3 berkas, 203 tes lulus |
| `npm run typecheck` (apps/ui) | tanpa galat |
| ESLint berkas yang diubah | tanpa temuan |
| `npm run build -w @works/ui` | berhasil; hanya peringatan ukuran chunk (`npm run build` di akar tidak ada) |
| Suite penuh, CI, Electron, screenshot | tidak dijalankan |

`origin/main` sudah bergerak satu commit (`1bdb9ceb`, #1114) dan belum di-merge ke branch ini.

## Sisa pekerjaan

### Butir 2: satu halaman Tasks

- Pola: `components/knowledge/skills-tools-list.tsx` (`WeakMap<QueryClient, View>` untuk cari, saringan, gulir; `LIMIT = 5`; "Show all N"; baris "New ..." di akhir) dan `routes/skills-tools.index.tsx` (`beforeLoad` untuk alamat lama).
- Alamat lama: `?tab=scheduled|reminders|workflows|activity|audit` ke bagiannya; `tab=notifications` tetap ke `/inbox`; `audit` hanya Developer mode.
- Hapus `search: { tab: "scheduled" }` di tiga navigasi `task-detail-page.tsx` (sementara, karena rute lama mewajibkannya). Sekarang simpan reminder atau workflow kembali ke tab Scheduled.
- Label tombol form masih label lama ("Add reminder", "Save", "Create workflow", "Close"). Mockup memakai "Create reminder", "Save changes", "Create workflow", dan tombol simpan primer; sekarang `secondary`.
- Tulis ulang tes "Tasks page" dan tes sumber `toContain("SegmentedControl")` di `routes/tabs-toolbar.test.tsx`.

### Butir 3: tautan masuk (hasil pencarian)

| Berkas | Isi sekarang |
|---|---|
| `apps/ui/src/components/app-sidebar.tsx:229` | `search={{ tab: "scheduled" }}` |
| `apps/ui/src/lib/desktop-commands.ts:43` | `tab: "scheduled"` |
| `apps/ui/src/components/inbox-page.tsx:33` | `link.tab ?? "scheduled"` |
| `apps/ui/src/components/inspector/subagents-card.tsx:118` | `#/tasks` |
| `apps/ui/src/components/bots/cross-team-activity-popover.tsx:144,329` | `tab: "activity"` (wilayah PR #1083) |
| `apps/desktop/src/main.mjs:639` | `#/tasks?tab=notifications` (diuji `units.test.mjs:250`) |
| `apps/desktop/src/main.mjs:822` | `#/tasks?tab=activity` |

Indeks Settings, Search, dan kartu chat belum diperiksa tersendiri; pencarian hanya mencakup pola alamat `/tasks`.

Skrip Electron di `apps/desktop/test/` masih memakai `?tab=` dan grup "Task sections" (antara lain `l4-7a`, `l4-7b`, `l4-7c`, `l3-7c`, `p11-2t1`, `adopsi-17c`); sesi 2 perlu menyesuaikannya.

## Hal yang perlu diputuskan atau dijaga

- **Run dari workflow yang sudah dihapus.** Halaman rincian hanya menampilkan run milik workflow itu. Bila daftar "Runs" lama dibuang, run yatim tidak terjangkau. Usul: di baris Activity dengan `source === "workflow_run"`, tambahkan "Show steps" yang merender `RunCard` (id entri Activity sama dengan id run, lihat `run_status.py:104`).
- **Mockup lawan tugas.** Mockup tidak punya kotak cari di halaman utama dan Activity memakai "See all activity" (`/tasks/activity`, dengan cari, saringan status, "Mark all read"). Tugas meminta satu kotak cari dan saringan lewat menu. Usul: ikuti tugas untuk halaman utama, ikuti mockup untuk halaman Activity dan baris Audit log (`/tasks/audit`). Rute statis menang atas `$kind.$id`.
- **Fungsi lama yang tidak punya tempat di mockup:** centang cepat di baris reminder; Run now, Pause, dan History di baris job (sudah ada di rincian); input + Run di baris workflow (sudah ada di rincian); saringan kategori Activity, "Stop", dan "Review changes"; saringan nama alat di Audit log.
