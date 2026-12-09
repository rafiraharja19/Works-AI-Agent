# Fase 29.3 Menu, ContextMenu, popover, tooltip

Status: PR terbuka (menunggu persetujuan screenshot pemilik). Cabang `fase-29-3-menu-popover`, papan 77.

## Hasil
- `components/ui/menu-styles.ts` (baru): gaya baris/permukaan bersama + `MenuDensity` (`default` | `compact` | `comfortable`).
- `dropdown-menu.tsx`: prop `density` pada Content/SubContent/Item/CheckboxItem/RadioItem/SubTrigger (baris menang atas menu). `default` = tampilan lama (tidak berubah).
- `context-menu.tsx` (baru, `@radix-ui/react-context-menu` ^2.4.4 ditambahkan): API sejajar DropdownMenu, gaya dan kepadatan sama.
- `popover.tsx`: prop `tone` = `default` (lama) | `inverted` | `menu` | `panel`.
- `tooltip.tsx`: terbalik, `bg-foreground` + `text-background` (sebelumnya `bg-primary`: biru di terang).
- Migrasi: `select.tsx` dan `settings/font-autocomplete.tsx` → `tone="menu"`; `style-dashboard.tsx` → `tone="panel"`.
- `works-design.md` §9: Switch 38×22 → 32×18 (keputusan pemilik 2026-12-10, mockup/A4).

## Sumber ukuran dan perilaku
- Mockup/PLAN/works-design tidak mendefinisikan tiga kepadatan, empat nada popover, maupun tooltip terbalik → sumber kedua Orca (`menu-item.ts`, `popover.tsx`, `tooltip.tsx`, `context-menu.tsx`), dicatat di komentar kode.
- Kepadatan: `compact` py-1 (24px), `comfortable` h-[30px] (Orca); `default` = baris Works lama (py-[5px]).
- Nada popover: nama dan peran dari Orca; warna/radius ke token Works (tanpa hex baru). `panel` Orca memakai hex lokal; di sini `bg-pop` + `border-hairline-strong`.
- Tooltip terbalik: pola Orca (`bg-foreground text-background`). Panah Orca tidak diadopsi.
- Keyboard: perilaku Radix (panah, Home/End, Enter/Space, Esc, type-ahead). Fokus KC-1 tidak diubah.

## Sengaja dibiarkan
- `chat-explain-markers.tsx` (kartu `bg-surface-2`, `shadow-none`) dan `date-time-field.tsx` (`w-auto p-3`) tetap nada `default` dengan override: gaya khusus yang bukan salah satu nada.
- `files-card.tsx`: klik kanan membuka DropdownMenu berjangkar di tombol ⋯; tidak dipindah ke ContextMenu (akan mengubah posisi/perilaku). ContextMenu belum punya pemakai.
- Tidak ada pemakai `density` non-default; tersedia untuk irisan berikut.
- Typecheck: 4 galat `findLast` di `routes/chat.tsx` sudah ada sebelum irisan ini (tidak disentuh).

## Verifikasi
- Vitest `menus-29-3.test.tsx` (kepadatan, ContextMenu + keyboard, empat nada, Esc, tooltip) + `dropdown-menu.test.tsx` lulus; `src/components` 181 berkas / 1555 tes lulus.
- Lint 0 galat. Electron (`apps/desktop/test/29-3-menu-popover-interaksi.mjs`): 45 pemeriksaan OK, terang+gelap, 720/1280/1920. Screenshot: `docs/design/screenshots/fase-29-3-menu-popover/`.
