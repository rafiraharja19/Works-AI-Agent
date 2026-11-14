# 11.2t0 Fondasi halaman Tasks/Knowledge: laporan

Branch `fase-14b-p11-2t0-fondasi-halaman`. Keputusan: P12 (skala teks), P13 (komponen), P19 (tombol 30/13), P20 (input 32/14) di [rencana-p11-2-perbaikan.md](../../../design/rencana-p11-2-perbaikan.md).

## Yang dibangun
| Berkas | Isi |
|---|---|
| `styles.css` | Satu sumber skala halaman: alias `--page-text-row/meta/badge` di `:root` (= body/callout/footnote, jadi ikut Interface text size), dan kelas `.page-scale` yang memetakan ulang `--text-callout`→14, `--text-footnote`→13, `--text-caption`→12 di dalam halaman |
| `components/page-shell.tsx` | `PageShell`: area gulir + kolom 768 (`max-w-3xl`) + kelas `page-scale`. Dipakai `routes/tasks.tsx` dan `routes/knowledge.tsx` |
| `routes/tasks.tsx`, `routes/knowledge.tsx` | Memakai `PageShell`; tab toolbar `SegmentedControl variant="pane"` + `className="page-scale …"` (label 13) |
| `ui/button.tsx` | Ukuran baru `size="page"`: `h-[30px] px-3 text-footnote` (13 di dalam `.page-scale`). `sm` Settings tidak berubah |
| `kit.tsx` | `pageInput` / `pageTextarea` (32 px, `text-body` 14). `Select` md dan `DateTimeField` sudah 32/14 |
| `tasks/reminders-tab.tsx` | Contoh penuh (pola di bawah) |
| `page-shell.test.tsx` | Tes: pembungkus, tombol/input halaman, peta skala hanya di `.page-scale`, `PaneCard`/`Row` dan `paneInput`/`sm` Settings tidak berubah |

`PaneCard`, `Row`, `FormRow`, `paneInput`, tombol `sm`, dan segmented varian lain tidak diubah, jadi Settings tidak berubah (dibuktikan di bagian uji).

## Pola pemetaan untuk 11.2t1/11.2t2
Tab tidak perlu membungkus diri: isi tab sudah di dalam `PageShell` (jangan `mx-auto max-w-3xl` sendiri lagi).

| Sebelum | Sesudah |
|---|---|
| `<Card title description actions>` | **Judul di luar kartu** (revisi pemilik, P13): `<PaneHeading>Judul <span className="font-normal">· note pendek</span></PaneHeading>` lalu `<PaneCard>` TANPA `title` (hanya baris; kartu tanpa latar, 0,5 px; jarak bawah 12 dari `PaneCard`). Pembungkus tab `<div>` biasa, tanpa `gap`. `description` panjang → `PaneNote` di dalam kartu. `actions` kartu → `Row`/`PaneBlock` di dalam kartu |
| `<Field label><input className={inputClass}>` | `<FormRow label htmlFor><input id className={pageInput}></FormRow>` (label + input di baris sendiri selebar kartu; `id` dari `useId`) |
| Field pendek (select, tanggal, angka) berdampingan di grid | Satu `<Row label>` per kontrol, kontrol rata kanan: `<Select className="w-40">`, `<DateTimeField className="w-56">`; nilai pendek |
| Tombol simpan/batal di akhir form | `<PaneBlock className="flex flex-wrap justify-end gap-2">` berisi tombol `size="page"`; Batal sebelum aksi utama |
| `<ul className="divide-y"><li flex …>` | tiap item satu `<Row icon label description>` + tombol `size="page"` sebagai children (kanan). Teks isi dalam `label` (14), metadata/badge dalam `description` (13/12) |
| Form edit di dalam item daftar | Form (barisan `FormRow`/`Row` + `PaneBlock`) dirender menggantikan `Row` item di kartu yang sama |
| `QueryState` dalam `Card` | `PaneQuery` (`settings/pane-form`) |
| Keadaan kosong | `PaneBlock` berisi `EmptyState` |
| `Button` (md/sm) | `size="page"` untuk semua tombol di halaman |
| Jarak antarkartu | dari `PaneCard` tanpa judul (`mb-3`); tanpa `gap` di pembungkus |

Catatan: teks `text-body`/`text-callout`/`text-footnote`/`text-caption` di tab yang belum dipetakan sudah ikut skala halaman (callout 14, footnote 13, caption 12) karena `.page-scale` di `PageShell`; ini membuat teks tab lain sedikit lebih besar sebelum dipetakan. `Select`/`Combobox` `size="sm"` memakai `text-footnote` (13) dan tinggi 28: di halaman pakai `size` default (md, 32/14).

## Uji (hasil)
- vitest UI: `src/components` + `src/routes` 126 berkas, 907 + 5 tes baru lulus.
- `npm run test:ui-sweep` (quick): 0 kegagalan baru.
- Electron nyata (`apps/desktop/test/p11-2t0-fondasi-interaksi.mjs`, `WORKS_DATA_DIR` sementara, 3 pengingat via API): 28/28 cek lulus pada Reminders dan tab lain, terang+gelap, 1280 dan 1712.
  - Reminders sesudah: tombol 30 px/13 px, input/select 32 px/14 px, teks terkecil 13 px, tab 13 px (tinggi 28), isi 768, tanpa gulir mendatar. Sebelum: tombol 28/32 px dan 12/14 px, input 32 dan 40 px, tab 11 px.
  - Tasks/Scheduled dan Knowledge/Memory: tab 13 px, isi 768, tanpa gulir mendatar, tampil benar.
  - Settings/Appearance: metrik sebelum dan sesudah identik pada 4 kombinasi (`metrik-sebelum.json` vs `metrik-sesudah.json`).
- PNG `p11-2t0-{sebelum,sesudah}-{reminders,reminders-edit,tasks-scheduled,knowledge-memory,settings-appearance}-{1280,1712}-{terang,gelap}.png`.

## Keputusan kecil (poin 2 dan 3 disetujui pemilik; poin 1 direvisi)
1. (Direvisi pemilik) Judul kelompok di luar kartu lewat `PaneHeading`, note pendek di sampingnya; kartu hanya berisi baris.
2. Aksi utama form: baris tombol rata kanan di `PaneBlock` paling bawah, Batal di kiri Simpan/Add.
3. Field pendek (Due, Priority, Repeat) menjadi `Row` kontrol-kanan (lebar tetap 160/224 px); Title dan Notes `FormRow`.

## Belum/Tidak dicek
- Tab lain belum dipetakan (11.2t1/11.2t2); hanya dicek tidak rusak di Scheduled dan Memory (tab Tasks/Knowledge lain tidak difoto).
- Lebar <900 px dan ukuran Interface text size small/large belum difoto (alias mengikuti token, hanya dibuktikan lewat tes CSS).
- `shiki` tidak terpasang di `node_modules` bersama; saya menjalankan `npm install --no-save shiki@4.6.0` di checkout utama agar vitest/vite berjalan (tidak mengubah `package.json`/lockfile).
