# T3: halaman Tasks tanpa tab

Branch `t3-tasks` (dasar `main` 2b647ff7). Acuan: `docs/design/audit-navigasi-halaman.md` §7 baris T3 dan bagian Tasks di `docs/design/mockup-tasks-memory-skills-tanpa-tab.html`.

## Status (2026-12-24)

- Butir 1 selesai: commit `34b3bbd0`. `origin/main` (`1bdb9ceb`) sudah di-merge (`c52fc86c`).
- Butir 2 selesai (commit sesudah merge itu).
- Butir 3 belum dikerjakan. Compact pertama terjadi di tengah butir 2, sehingga aturan berhenti diterapkan.
- Belum ada PR, CI, Electron, dan screenshot (sesi 2).

## Butir 2: yang ada sekarang

- `/tasks` (`components/tasks/tasks-list.tsx`): Scheduled, Reminders, Workflows, Activity, dan baris Audit log (Developer mode). 5 baris, "Show all N", baris "New ..." di akhir. "Show all" dan gulir tersimpan (`components/tasks/list-view.ts`).
- `/tasks/activity`: cari, saringan status dan tipe, "Mark all read", Stop, "Review changes", dan "Show steps" untuk run workflow. Cari, saringan, dan gulir tersimpan.
- `/tasks/audit` (Developer mode): saringan nama alat tersimpan; gulir tidak disimpan.
- Alamat lama: `?tab=activity` ke `/tasks/activity`, `audit` ke `/tasks/audit`, `notifications` ke `/inbox`, `scheduled|reminders|workflows` ke `/tasks?section=`. Parameter `section` tetap ada di URL.
- `JobsTab`, `RemindersTab`, dan `WorkflowsTab` dihapus. Berkas `*-tab.tsx` kini hanya berisi form dan komponen run; nama berkas tidak diubah.

## Keputusan koordinator (mockup menang atas tugas)

1. Halaman utama tanpa kotak cari dan saringan. Yang disimpan hanya "Show all" dan gulir.
2. "See all activity" membuka `/tasks/activity`; baris Audit log membuka `/tasks/audit`.
3. Run dari workflow yang sudah dihapus dijangkau lewat "Show steps" di Activity.
4. Centang cepat reminder tetap di daftar; Run now, Pause, History, dan input + Run cukup di halaman rincian.
5. Label tombol form mengikuti mockup, tombol simpan primer; simpan kembali ke bagiannya.
6. `cross-team-activity-popover.tsx` tidak diubah (PR #1083); `?tab=activity` lama tetap dialihkan.

## Fungsi yang hilang atau berpindah

- Cari dan saringan status di daftar job, reminder, dan run workflow dihapus (keputusan 1), berikut tesnya (`tasks-search.test.tsx`).
- Daftar "Runs" gabungan diganti run di halaman rincian workflow dan "Show steps" di Activity.
- Run now, Pause/Resume, History, input + Run, Edit, dan Delete hanya ada di halaman rincian.
- Form masih memiliki tombol Cancel/Close walaupun mockup tidak.

## Yang sudah ada (butir 1)

- Rute `/tasks/$kind/$id` (`routes/tasks.$kind.$id.tsx`), `kind` = `job`, `reminder`, atau `workflow`; `id` = `new` untuk tambah.
- `components/tasks/task-detail-page.tsx`: jejak Tasks, rincian, tambah, Delete paling bawah dengan konfirmasi.
- `JobForm`, `RunsList`, `ReminderForm`, `WorkflowEditor` (dulu `Editor`), dan `RunCard` kini diekspor. Tiga form memakai `useUnsavedPrompt`.
- `routes/tasks.tsx` menjadi `routes/tasks.index.tsx`.
- Tes: `routes/tasks.test.tsx` (7 tes halaman rincian).

## Verifikasi (butir 2)

| Perintah | Hasil |
|---|---|
| Tes baru sebelum implementasi | 13 gagal, 6 lulus (gagal sesuai harapan) |
| Vitest `routes/tasks.test.tsx`, `tabs-toolbar.test.tsx`, `components/tasks`, `components/pages.test.tsx` | 9 berkas, 58 tes lulus |
| Vitest `text-sweep`, `primary-buttons`, `design-tokens` | 3 berkas, 203 tes lulus |
| `npm run typecheck` (apps/ui) | tanpa galat |
| ESLint berkas yang diubah | 0 galat, 10 peringatan `react-refresh/only-export-components` |
| `npm run build -w @works/ui` | berhasil; hanya peringatan ukuran chunk |
| Suite penuh, CI, Electron, screenshot | tidak dijalankan |

## Sisa pekerjaan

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

Tautan di atas masih berfungsi karena alamat lama dialihkan. `search={{ tab: ... }}` masih lolos typecheck karena `tab` masih diterima rute `/tasks`.
