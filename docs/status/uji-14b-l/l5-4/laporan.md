# L5.4 Menu tata letak side chat

Branch `fase-14b-l5-4-menu-side-chat`. Acuan: rencana §5 L5.4, L0.6, mockup seksi `side-chat-tata-letak` (`.menu` 250 px).

## Perbandingan mockup vs hasil
| Aspek | Mockup | Sebelum | Sesudah |
|---|---|---|---|
| Lebar menu | 250 px | min 192 px (lebar mengikuti isi, 238-240 px) | 250 px (`DropdownMenuContent wide`) |
| Penanda pilihan | centang di kanan, hanya pada item aktif | titik radio di kiri | `Check` di kanan; titik bawaan disembunyikan |
| Ikon item | kiri, warna sekunder | kiri, warna teks | kiri, `text-muted-foreground` |
| Judul grup ("Move", "Fill and arrange") | 11 px, muted | `text-footnote` | `text-caption`, muted |
| "Open in window" | item terakhir | tidak ada | **tidak ditambah** (milik L5.5, butuh teks + IPC baru) |

Perilaku (pilihan posisi/Fill/Split/Float, penyimpanan) tidak berubah. Hanya `side-chat-layout-menu.tsx` yang diubah; `side-chat-layout.tsx`, `chat-side-chat.tsx`, `routes/chat.tsx` tidak disentuh.

## Hasil uji
- `side-chat-layout.test.tsx` 7/7 (assertion tidak diubah); `design-tokens` + `motion` 123/123; `npm run lint` 0 galat.
- Electron nyata 1280x800, terang + gelap: `apps/desktop/test/l5-4-menu-side-chat-interaksi.mjs` 40/40 (menu 250 px, centang kanan, tiap pilihan Left/Top/Bottom/Right/Fill/Split/Float mengubah mode dan tercentang). PNG `l5-4-{light,dark}-{menu,left,top,bottom,right,fill,split,float}.png`.

## Catatan
- Item "Open in window" ada di mockup tetapi ditunda ke L5.5 (jendela OS).
