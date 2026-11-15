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
