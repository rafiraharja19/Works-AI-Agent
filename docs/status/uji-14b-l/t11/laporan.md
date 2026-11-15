# T-11: chat-slash-hint merah di main (laporan sementara)

Status: BERHENTI di Fase A/B, menunggu keputusan main chat. Belum ada perbaikan kode.

## Fase A (tes sendiri, 1x, main e9f0dd0e)
`npx vitest run src/routes/chat-slash-hint.test.tsx`: 4 lulus. Tes pertama ~1,5 dtk (jendela diam, mesin tidak dibebani).

## Temuan (dari log CI run 43699324566 dan pengujian awal sebelum aturan beban)
- Galat "[chat] failed to load the last conversation ApiError: Not found" di log CI berasal dari `chat-landing-state.test.tsx`, bukan dari chat-slash-hint (jejak merah palsu).
- Kegagalan chat-slash-hint: `findByText("Hai")` habis 15 dtk, body kosong (`<div />`). Tidak mengandung galat aplikasi; render pertama routeTree tak pernah selesai dalam waktu itu.
- `routeTree.gen` mengimpor semua rute secara eager (impor dingin ~3,9 dtk tanpa beban); `settings-index` TIDAK ada di jalur /chat (hanya dipakai `routes/settings.tsx`, glob `?raw` malas). Dugaan "settings-index memperlambat render awal" tidak didukung.
- Satu-satunya reproduksi terjadi di bawah beban CPU berat (3 suite penuh bersamaan; belum diulang sesuai aturan pemilik): gagal bersama `chat-side-chat` (strip "Working…"), `not-found` (?c=), `subagents-card`, `settings-panes` Search. Artinya akar yang tampak = tes pertama tiap berkas (impor dingin + render router) kelaparan CPU di runner CI padat; PR 584/586 hanya menambah beban suite, bukan penyebab langsung.
- Pengujian beban itu dihentikan (aturan pemilik: jangan paralel, VIDEO_TDR_FAILURE).

## Hambatan
Tanpa beban, tidak ada kegagalan yang bisa direproduksi, jadi bisect (Fase B) satu-commit-per-langkah tidak menghasilkan sinyal. Perbaikan akar (mis. kurangi biaya render pertama routeTree, atau pemanasan modul di setup) tidak dapat diverifikasi tanpa beban, dan menaikkan timeout/skip dilarang.

## Fase B' (waktu tes sendiri, 1x per commit, mesin tidak dibebani)
| Commit | Tes /model | Durasi total (import / tes) |
|---|---|---|
| d95f6816 (sebelum 584) | 2489 ms | 10,98 s (import 47%, tes 27%) |
| 68bcb546 (584) | 2669 ms | 9,12 s (import 44%, tes 35%) |
| c5bf6546 (586) | 1747 ms | 7,58 s (import 45%, tes 30%) |

Selisih = derau pengukuran; tidak ada regresi waktu karena 584 maupun 586.

## Fase C' (graf import)
- 584 menambah di `src` hanya `lib/settings-index.ts` (+test) dan edit `routes/settings.tsx`. `settings.tsx` sudah ikut diimpor eager lewat `routeTree.gen` sebelum 584 (semua pane sudah ada di sana); tambahan 584 = satu modul kecil, glob `?raw` malas, ikon `Search`, `useMemo/useState`. Tidak ada impor eager baru yang berat.
- 586 tidak menambah impor berat di jalur /chat (NotFound/errorComponent kecil).

## Kesimpulan
Waktu tidak berubah dan tidak ada impor eager baru: tidak ada perbaikan yang bisa diturunkan dari angka. Kegagalan = tes pertama berkas pada runner CI padat (impor dingin ~4 dtk + render router) kelaparan CPU; lulus saat rerun (PR 585/588). Tidak ada perubahan kode.
