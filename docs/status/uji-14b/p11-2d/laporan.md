# 11.2d Fondasi kartu Settings: laporan

Branch `claude/fase-14b-p11-2d-fondasi-kartu-settings-991d6b`. Acuan: foto 3 (Appearance › General), nilai di [laporan 11.2a §3](../p11-2a/laporan.md).

## API komponen untuk 11.2e/11.2f
Semua di `apps/ui/src/components/kit.tsx`. `usage-section.tsx` dan `appearance-section.tsx` hanya me-re-ekspor `PaneCard`/`PaneRow` dan `PaneCard`/`Row` agar impor lama tetap jalan; pane baru impor dari `@/components/kit`.

| Komponen | Props | Hasil |
|---|---|---|
| `PaneHeading` | `children` | judul kelompok di luar kartu, 12/500, `muted-foreground` |
| `PaneCard` | `title?`, `note?`, `badge?`, `actions?`, `id?`, `children` | kartu tanpa latar tambahan (`bg-background`), radius 12, border 0,5 px. Tanpa `title`: hanya baris, margin bawah 12. Dengan `title`: header 13/500 (mockup `.ch`) + `note` / `badge` / `actions` di kanan; jarak bawah diatur induk |
| `Row` | `label`, `description?`, `htmlFor?`, `icon?`, `children?` | baris `px-3.5 py-[9px]`, garis atas 0,5 px (kecuali anak pertama), label 13/400, `description` 12/400 **di bawah** label, kontrol rata kanan |
| `PaneRow` | `label`, `hint?`, `icon?`, `children?` | alias `Row` (`hint` = `description`). Dipertahankan untuk pemakai lama |
| `FormRow` | `label`, `description?`, `htmlFor?`, `children` | varian P3: label + deskripsi di atas, `children` (input/textarea) di baris sendiri selebar kartu |

Contoh P3:
```tsx
<PaneCard>
  <FormRow label="Persona" description="How Works should sound." htmlFor="persona"><textarea id="persona" className={textareaClass} /></FormRow>
</PaneCard>
```
Pemakaian dalam pane: `<PaneHeading>General</PaneHeading><PaneCard><Row label="…" description="…">…</Row></PaneCard>`.

## Keputusan
- **`Card` lama: ditandai `@deprecated`, gaya tidak diubah.** `Card` juga dipakai Knowledge, Tasks, setup, dan `ChatBlock` (di chat); mengubah gayanya memengaruhi layar di luar Settings dan memecahkan `card.test.tsx`. 11.2e/11.2f mengganti pemakaian di pane Settings dengan `PaneCard`+`Row`/`FormRow`. Akibatnya kartu `Card` di pane yang belum dimigrasi (Usage › Usage/Compression/Background learning, Personal, dst.) masih berlatar `surface` (terlihat di PNG Usage) sampai 11.2e/11.2f.
- **`rounded-card`**: dihapus dari `usage-section` (kini `rounded-xl` lewat `PaneCard`) dan `chat-chapters.tsx:173` (`rounded-xl`). Tes pengunci baru di `design-tokens.test.ts` ("radius (11.2d)"): setiap `rounded-*` di `src` (selain `*.test.*`) harus ada di `--radius-*` atau `none`.
- **`SegmentedControl` varian `default`**: `truncate` + `min-w-0` dibuang, `shrink-0 px-2`; lebar mengikuti isi. Varian `pane` dan `inbox` tetap `truncate`. Tes lama "label panjang dibatasi ... ellipsis" (`segmented-control.test.tsx`) mengunci perilaku yang justru bug (foto 7), jadi diganti menjadi "label tampil penuh, tidak dipotong". Ini perubahan sengaja, bukan pelonggaran assert.
- `PaneRow`: `hint` kini di bawah label (dulu sebaris); garis 0,5 px dan padding 9×14 (dulu 1 px / `py-2`).
- Tidak dikerjakan (di luar batas): pane lain, code font, `remembers-card`/`tool-hooks-card` yang punya baris `border-t py-2` sendiri (11.2e/11.2f).

## Uji
- `vitest run` penuh: 177 berkas, 1342 tes, 0 gagal. (Setelah `npm ci`; sebelum itu `shiki` belum terpasang di worktree baru.)
- `npm run test:ui-sweep -- --scope kontrol-seragam` (semua rute Settings): 0 kegagalan baru.
- Electron nyata, skrip `apps/desktop/test/p11-2d-kartu-interaksi.mjs` (data seed sementara): 24/24 OK. Terukur: kartu radius 12, border 0,8 px (0,5 px CSS pada skala layar), baris 9px 14px, deskripsi 12 px, tidak ada `section` bergaris radius 0, tidak ada segmented terpotong, di terang + gelap, 1280 + 1712.
- PNG: `p11-2d-sesudah-{light,dark}-{appearance,usage,personal}-{1280,1712}.png` di folder ini. `tsc` tidak dijalankan bersih karena galat lama `shiki` hanya di checkout lama; sesudah `npm ci` bersih.
