# T3: halaman Tasks tanpa tab

Branch `t3-tasks` (dasar `main` 2b647ff7). Acuan: `docs/design/audit-navigasi-halaman.md` §7 baris T3 dan bagian Tasks di `docs/design/mockup-tasks-memory-skills-tanpa-tab.html`.

## Status (2026-12-24)

- Butir 1 selesai: tautan masuk diarahkan di `d42a152b`; `origin/main` sudah di-merge (`d814f9ef`).
- Butir 2 selesai; PR [#1119](https://github.com/rafiraharja19/Works-AI-Agent/pull/1119) ke `main`.
- Butir 3 selesai: perbaikan jarak `55a07ef2`, screenshot sudah dirakit.
- Butir 4 belum dikerjakan (lihat Serah terima). Compact pertama terjadi sebelum ada suntingan atau skrip yang dijalankan.
- Butir 5: `ci-ok` pada SHA terakhir dilaporkan lewat `worker_done`. JANGAN merge.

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

## Butir 3: screenshot Electron

Data contoh di `WORKS_DATA_DIR` sementara. 14 gambar: daftar, rincian jadwal, editor Workflow, tambah pengingat, Activity, Audit log (1280 px), dan daftar 720 px; gelap dan terang.

- Lembar (tidak di-commit): `C:/Users/user/AppData/Roaming/orca/chat-scratch/6adf9154cf29f5f6aac5c6881b928ada/tasks-gelap.png` dan `tasks-terang.png`.
- Pemeriksaan DOM: tidak ada tombol tab atau luapan horizontal; jarak kelompok daftar 40 px. Keempat belas gambar diperiksa dengan mata lewat kedua lembar: tidak ada teks terpotong.
- Diperbaiki: halaman rincian jadwal punya jarak 20 px sebelum "Edit ..." dan "Permissions", kini sama dengan yang lain (`55a07ef2`).
- Beda dengan mockup, tidak diubah: form punya tombol Cancel/Close dan kolom lebih banyak; halaman rincian tanpa h1 (hanya jejak).
- Sesudah perbaikan: Vitest `tasks.test.tsx`, `components/tasks`, `pages.test.tsx` 56 lulus; typecheck bersih; ESLint 0 galat, 1 peringatan; build berhasil. `text-sweep`, `primary-buttons`, `design-tokens` tidak diulang lokal (CI).

### Koreksi koordinator: garis kotak centang

Kotak centang kosong kini memakai `border-emphasis` (>= 3:1, sama dengan kotak isian) di `components/ui/checkbox.tsx`, berlaku untuk semua pemakai; pengingat sudah memakai komponen itu. Tes baru gagal dulu lalu lulus; Vitest `components/ui`, `components/tasks`, `tasks.test.tsx`, `design-tokens` 376 lulus; `text-sweep`, `primary-buttons`, `design-tokens` 203 lulus; typecheck, ESLint, build bersih. Kedua lembar diambil ulang dan diperiksa. `radio-group.tsx` masih memakai `border-border-strong` (di luar koreksi ini).

## Serah terima: butir 4

Sesuaikan skrip `apps/desktop/test` yang memakai alamat atau tab lama, jalankan satu per satu. Kegagalan yang juga terjadi di `main` dicatat saja. Alamat lama masih dialihkan, jadi yang pasti patah hanya pemeriksaan tombol tab, grup "Task sections", dan cari di halaman utama. Belum ada skrip yang dijalankan.

| Skrip (nomor baris) | Isi lama |
|---|---|
| `l4-7a-tasks-activity-interaksi.mjs` (57, 61, 73) | radio "Task sections" |
| `l4-7b-workflow-audit-interaksi.mjs` (76, 101), `l4-7c-activity-chip-cari-interaksi.mjs` (65) | tab lama |
| `l3-7c-cari-tasks-interaksi.mjs` (96, 111, 121) | cari di halaman utama (sudah dihapus, keputusan 1) |
| `p11-2t0-fondasi-interaksi.mjs` (96, 97, 131), `p11-2t1-tasks-interaksi.mjs` (82-86), `p11-2y-judul-kartu-interaksi.mjs` (88-90) | tab lama |
| `adopsi-17c-interaksi.mjs` (152, 187) | `openTab("#/tasks", "Reminders" / "Scheduled")` |
| `29-2-kontrol-pilihan-interaksi.mjs` (117) | `?tab=activity`, radiogroup "Filter activity" |
| `22u-checkbox-interaksi.mjs` (65), `full-access-31d2-interaksi.mjs` (244) | `?tab=scheduled`, lalu klik "New scheduled task" |
| `32-7-sapuan-teks-interaksi.mjs` (68), `desain-e1-interaksi.mjs` (171), `desain-e2-interaksi.mjs` (189), `e2e.mjs` (172) | `?tab=...` hanya untuk membuka layar |

`g2-menu`, `p27`, dan `ui-sweep-scenarios` memakai `#/tasks` polos.
