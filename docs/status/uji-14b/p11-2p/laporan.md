# 11.2p — Kolom chat bergeser seperlunya saat Session Rail terbuka

Keputusan pemilik P11: kolom dipusatkan di lebar penuh area chat dan hanya bergeser sejauh perlu agar tepi kanannya + 24 px tidak melewati tepi kiri rail; bila ruang tidak cukup, kolom menyempit (tidak pernah menimpa rail). Komposer mengikuti kolom.

## Perubahan
- `session-rail.tsx`: konstanta `SESSION_RAIL_PUSH_CSS` = `min(276px, max(0px, 2·(258+18+24) + --chat-column-width − 100%))`.
- `chat.tsx`: area chat memberi `--railpush` (rumus itu bila rail docked, selain itu 0); padding kanan kolom gulir `calc(--railpush + 24px)`, padding kanan dock `--railpush`. `--insw` tetap dipakai TOC (`chat-chapters.tsx`, tidak berubah: TOC tetap di kiri rail) dan auto-tutup rail.
- `styles.css`: nilai dasar `--railpush: 0px`.
- Mockup `mockup-14b.html` `.area/.scroll/.foot` + `.noins/.ovl`: `--push` sama. `mockup-spec.mjs` tidak ada di repo dan gerbang tidak mengunci nilai ini.
- Tes `p5-8-area-chat-interaksi.mjs` diperbarui (padding = 24 + geser, jarak ≥ 24 px, pusat bila muat). Alat ukur baru `apps/desktop/test/p11-2p-ukur-kolom.mjs`.

## Hasil ukur (Electron nyata, viewport tinggi 800, data seed sementara)
*Geser = pergeseran pusat kolom ke kiri dari pusat area, sudah dikurangi 4 px offset bawaan scrollbar 8 px. Jarak kolom–rail termasuk 8 px scrollbar (24 px + 8).

Sebelum (11.2m butir 3): 141 px di semua lebar. Sesudah, sidebar hidden + rail terbuka: **1280 → 44 px**, **1488 → 0**, **1712 → 0** (terang dan gelap sama).

| tema | lebar | sidebar | rail | area | kolom kiri–kanan | geser (px)* | tepi kiri rail | jarak kolom–rail | scroll-x |
|---|---|---|---|---|---|---|---|---|---|
| light | 1280 | hidden | tutup | 1280 | 252–1020 | 0 | - | - | 0 |
| light | 1280 | hidden | buka | 1280 | 208–976 | 44 | 1004 | 28 | 0 |
| light | 1280 | rail | tutup | 1224 | 280–1048 | 0 | - | - | 0 |
| light | 1280 | rail | buka | 1224 | 208–976 | 72 | 1004 | 28 | 0 |
| light | 1280 | expanded | tutup | 1000 | 392–1160 | 0 | - | - | 0 |
| light | 1280 | expanded | buka | 1000 | 304–972 | 138 | 1004 | 32 | 0 |
| light | 1488 | hidden | tutup | 1488 | 356–1124 | 0 | - | - | 0 |
| light | 1488 | hidden | buka | 1488 | 356–1124 | 0 | 1212 | 88 | 0 |
| light | 1488 | rail | tutup | 1432 | 384–1152 | 0 | - | - | 0 |
| light | 1488 | rail | buka | 1432 | 384–1152 | 0 | 1212 | 60 | 0 |
| light | 1488 | expanded | tutup | 1208 | 496–1264 | 0 | - | - | 0 |
| light | 1488 | expanded | buka | 1208 | 416–1184 | 80 | 1212 | 28 | 0 |
| light | 1712 | hidden | tutup | 1712 | 468–1236 | 0 | - | - | 0 |
| light | 1712 | hidden | buka | 1712 | 468–1236 | 0 | 1436 | 200 | 0 |
| light | 1712 | rail | tutup | 1656 | 496–1264 | 0 | - | - | 0 |
| light | 1712 | rail | buka | 1656 | 496–1264 | 0 | 1436 | 172 | 0 |
| light | 1712 | expanded | tutup | 1432 | 608–1376 | 0 | - | - | 0 |
| light | 1712 | expanded | buka | 1432 | 608–1376 | 0 | 1436 | 60 | 0 |
| dark | 1280 | hidden | tutup | 1280 | 252–1020 | 0 | - | - | 0 |
| dark | 1280 | hidden | buka | 1280 | 208–976 | 44 | 1004 | 28 | 0 |
| dark | 1280 | rail | tutup | 1224 | 280–1048 | 0 | - | - | 0 |
| dark | 1280 | rail | buka | 1224 | 208–976 | 72 | 1004 | 28 | 0 |
| dark | 1280 | expanded | tutup | 1000 | 392–1160 | 0 | - | - | 0 |
| dark | 1280 | expanded | buka | 1000 | 304–972 | 138 | 1004 | 32 | 0 |
| dark | 1488 | hidden | tutup | 1488 | 356–1124 | 0 | - | - | 0 |
| dark | 1488 | hidden | buka | 1488 | 356–1124 | 0 | 1212 | 88 | 0 |
| dark | 1488 | rail | tutup | 1432 | 384–1152 | 0 | - | - | 0 |
| dark | 1488 | rail | buka | 1432 | 384–1152 | 0 | 1212 | 60 | 0 |
| dark | 1488 | expanded | tutup | 1208 | 496–1264 | 0 | - | - | 0 |
| dark | 1488 | expanded | buka | 1208 | 416–1184 | 80 | 1212 | 28 | 0 |
| dark | 1712 | hidden | tutup | 1712 | 468–1236 | 0 | - | - | 0 |
| dark | 1712 | hidden | buka | 1712 | 468–1236 | 0 | 1436 | 200 | 0 |
| dark | 1712 | rail | tutup | 1656 | 496–1264 | 0 | - | - | 0 |
| dark | 1712 | rail | buka | 1656 | 496–1264 | 0 | 1436 | 172 | 0 |
| dark | 1712 | expanded | tutup | 1432 | 608–1376 | 0 | - | - | 0 |
| dark | 1712 | expanded | buka | 1432 | 608–1376 | 0 | 1436 | 60 | 0 |

Sidebar expanded 1280 + rail: area 1000 px, kolom menyempit 668 px (304–972), jarak 32 ke rail; tidak menimpa. Tanpa scroll horizontal di semua baris.

PNG (terang dan gelap, 1280/1488/1712, sidebar hidden, rail terbuka/tertutup + expanded 1280 rail terbuka): folder ini. Data mentah: `ukur.json`.

## Gerbang
- vitest `@works/ui`: 179 berkas / 1351 tes hijau; typecheck dan lint 0 galat (warning lama).
- `p5-8-area-chat-interaksi.mjs`: 132/132.
- `test:ui-sweep --tier quick`: 0 kegagalan baru.
- `gerbang-mockup --section side-chat`: berjalan; 4 foto "belum ada data/UI" (bg-b2-sesudah) sudah ada sebelum perubahan ini.
