# Status: desain E2 (komponen kartu bersama)

Cabang `desain-e2-komponen-kartu`, dasar `1ae76d6c`. Sesi 2 (kode dan tes) selesai 2026-12-23; sesi 3 selesai: screenshot `after`, H2/H3, PR.

## Keadaan

- Rancangan butir 1-6 terpasang dan ter-push (4 commit: token+CSS, `PaneCard`+`PaneHeading`, baris, K2+jarak lama). Tes baru: `apps/ui/src/components/pane-card.test.tsx`.
- Lulus: Vitest 842/842 (pane-card, page-shell, design-tokens, settings, knowledge, tasks, bots, inspector), `lib/text-sweep` 4/4, typecheck, lint (0 galat, 86 peringatan), build.
- Ada: `apps/desktop/test/desain-e2-interaksi.mjs` dan 86 PNG "sebelum" di `docs/design/screenshots/desain-e2/before/` (dari kode asli, 0 galat skrip).
- Baru sebagian gambar "sebelum" yang dilihat (Settings terang 1280, 9 layar pertama). Gambar `after` dibuat di sesi 3.

### Penyimpangan dari rancangan

- `pane-nav.tsx` (dan `l3-14-navigasi-pane-interaksi.mjs`, tidak dijalankan) membaca `section > header h2`: kolom judul membuat `h2` bukan anak langsung `header`.
- `row-gap: 0` dan margin anak dibatasi ke `.settings-scale`/`.page-scale`.
- K2: tanpa cincin fokus (KC-1). `::before` milik tombol (bukan `.card-link`), jadi tepi 20 px ikut bisa diklik. Belum ada pemakai; diuji di Chromium pada sesi 3.

## Skrip screenshot

`node apps/desktop/test/desain-e2-interaksi.mjs <before|after>` (opsional `E2_ONLY=nama1,nama2`). Perlu `apps/ui/dist` yang baru dibangun. Data sementara di-seed sendiri.

Mode `after` memeriksa: tanpa gulir horizontal; `[data-card-body]` radius 14 dan garis 1 px; `.card-row` menjorok 21 px dari tepi (20 + garis) dan tinggi >= 44; `[data-card-head]`/`.pane-head` ke kartu 12 px; `.pane-group` yang punya saudara di atasnya berjarak 40 px. Jadi implementasi harus memakai kelas/atribut itu.

## Rancangan yang sudah diputuskan

Sumber: `works-design.md` §4.1 (K1, K2), dua mockup, baris H2/H3. Kartu rata (tanpa bayangan; works-design mengalahkan mockup).

1. `styles.css`: tambah `--radius-card: 14px` (kelas `rounded-card`; `design-tokens.test.ts` mewajibkan token untuk tiap `rounded-*`).
2. `PaneCard` (`components/kit.tsx`):
   - `<section id class="pane-card [pane-group bila berjudul] flex flex-col gap-3">`
   - `<header data-card-head class="flex items-end gap-3">`: kolom `flex-1` (ikon + `h2` + lencana di luar `h2`; `note` sebagai `<p>` 12,5 muted, tanpa titik tengah), aksi di kanan.
   - `h2` 15/600 (`text-(length:--pane-card-title,var(--text-headline))`), lh 1.4. **Pertahankan `section > header > h2`**: `settings/pane-nav.tsx` membacanya.
   - `<div data-card-body class="overflow-hidden isolate rounded-card border border-border bg-grouped-card empty:hidden">` (`notifications-section` punya kartu tanpa isi).
3. Baris (`Row`, `PaneRow`, `FormRow`): **tanpa `px-5` di badan kartu**, baris menjorok sendiri: `card-row mx-5 border-t border-border py-[9px] min-h-11 text-callout first:border-t-0`, label `font-medium`. `ROW` di `settings/pane-form.tsx` sama (`mx-5`, buang `px-3.5`). Alasan: isi tulisan tangan `px-3.5` (E3–E5) tidak jadi berpadding ganda.
4. `PaneHeading`: `<div class="pane-group pane-head mb-3 flex flex-col gap-1"><h2 ...>judul</h2>{note && <p class="text-footnote leading-[1.35] text-muted-foreground">}</div>`, tanpa `px-1`.
5. K2: `Row` menerima `onClick` opsional: pembungkus `card-row card-link`, tombol `UnstyledButton w-full`; sorotan `::before` melebar -20 px, `--fg` 5%; `.card-link:hover, .card-link:hover + * { border-top-color: transparent }`; fokus keyboard terlihat. Belum ada pemakai (baris K2 baru dikonversi di E3/E4).
6. Jarak 12/40 px di satu tempat (`styles.css`):

```css
/* tanpa layer, agar menang atas utilitas gap-* */
.flex-col:has(> .pane-group) { row-gap: 0; }
@layer components {
  :where(.flex-col:has(> .pane-group)) > :where(:not(.pane-head) + *) { margin-top: 0.75rem; }
  :where(.pane-card) + * { margin-top: 0.75rem; }
  * + .pane-group { margin-top: 2.5rem; }
}
```

   Hapus `!title && "mb-3"` lama dan `space-y-4` di `settings/developer-section.tsx` (~baris 257).

## Hasil sesi 3

- PR #1097 ke `main`, belum di-merge; tugas sisa hanya persetujuan pemilik.
- `after`: 0 kegagalan, 86 PNG di `docs/design/screenshots/desain-e2/after/`. Dua perbaikan di skrip: garis 0,8 px diterima (skala layar 125%), dan kelompok terbungkus ikut diperiksa jaraknya.
- Diperbaiki: jarak antar kelompok di Bot, Personal, Remote. K2 terbukti tergambar di Chromium.
- Lulus: typecheck, lint (0 galat), Vitest terfokus 529/529, H2/H3 ditandai.
- Tidak diperiksa: sebagian lembar gelap 1280, layar Artifacts, klik langsung anchor Settings.

## Cacat sisa yang sudah diketahui (E3-E5)

- `SCard`/`SRow` di `diagnostics-section.tsx` (dipakai juga `developer-section.tsx`) masih kartu lama.
- Isi tulisan tangan `px-3.5` di badan kartu menjorok 14 px, bukan 20 px.
- `jobs-tab.tsx` (wilayah 31d.2) memberi `PaneNote` `px-1`: teksnya menjorok 4 px di dalam `mx-5`.
- `p11-2y-judul-kartu-interaksi.mjs` (skrip sub-fase lama, bukan CI) masih mencari `h2 > span` dan `section.overflow-hidden`.
