# T-12: akar tes goyah chat-slash-hint

## Akar
`vite.config.ts` menyalakan `tanstackRouter({ autoCodeSplitting: true })`. Di vitest, komponen tiap rute lalu dimuat lewat import dinamis (`lazyRouteComponent`) saat render pertama. Tes pertama berkas (`/model`) menanggung import dinamis `chat.tsx` beserta seluruh pohon impornya di dalam tes: render menunggu (suspense `use()`), body kosong, dan `findByText("Hai")` habis 15 dtk di runner padat. Ini menjelaskan galat `use() to suspend in a previous render` dan `Error in route match`; "Not found" di log berasal dari tes lain (lihat laporan T-11). Tes 2-4 cepat karena chunk sudah termuat. Bukan balapan `initChat` (L5.2b) dan bukan state bocor.

## Bukti (lokal, mesin tidak dibebani)
Tes pertama sebelum perbaikan: 5784 ms; tes 2-4: 451-546 ms (selisih ±5 dtk = muat chunk). Satu kali lari dingin gagal persis seperti CI (`Unable to find an element with the text: Hai`, 17,8 dtk; 3 lulus). Sesudah perbaikan: tes pertama 1511 ms, tanpa kegagalan. `src/routes` (7 berkas, 49 tes, `--maxWorkers=2`) dan `design-tokens.test.ts` hijau.

## Perbaikan
`autoCodeSplitting: !process.env["VITEST"]`: di vitest komponen rute dimuat eager saat import berkas (fase import, tidak kena batas waktu tes). Build produksi tidak berubah. Tanpa menaikkan timeout, retry, atau skip.
