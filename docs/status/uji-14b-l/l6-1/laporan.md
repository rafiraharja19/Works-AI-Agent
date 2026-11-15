# L6.1 NotFound + errorComponent per route

Branch `fase-14b-l6-1-notfound`. Tanpa teks baru: semua kalimat dipakai ulang dari fallback 14b.5b ("Page not found", "There is nothing at this address.", "Go to Chat", "Something went wrong", "This page could not be shown. Your conversations are safe.", "Reload Works").

## Perubahan
- `components/route-pages.tsx`: `NotFoundPage` (EmptyState: ikon Compass, judul, satu kalimat, tombol Go to Chat) dan `RouteError` (EmptyState + Reload Works). Tampil di dalam shell, sidebar tetap hidup.
- `routes/__root.tsx`: `notFoundComponent` memakai `NotFoundPage` (fallback lama dihapus). Root `errorComponent` tidak berubah (root tak punya shell).
- `routes/{chat,inbox,knowledge,tasks,settings}.tsx`: `errorComponent: RouteError`.
- `routes/chat.tsx` (hanya penanganan `c`): `getConversation(c)` bernilai null (404) -> `navigate` ke `/chat` dengan `c` dihapus dan `replace`; galat jaringan tetap lewat `loadConversation` (toast lama).
- Deep link Electron (`apps/desktop/src/notifications.mjs`, pola `#/chat?c=...`) tidak berubah; `c` valid dimuat seperti biasa.

## Bukti
- vitest `routes/not-found.test.tsx` (4): rute acak -> NotFound + Go to Chat; `c` acak -> `c` hilang, path /chat; errorComponent menangkap galat render; semua route memasang `RouteError`.
- Seluruh vitest apps/ui: 1547 tes; `chat-slash-hint` /model kadang gagal saat dijalankan penuh bersamaan (batas waktu 1 s, beban); lulus saat dijalankan terpisah dan ulang (flaky lama, bukan dari perubahan ini). typecheck bersih; lint 0 error.
- Electron nyata `apps/desktop/test/l6-1-notfound-interaksi.mjs`, terang + gelap 1280: 16/16 lulus. PNG: `l6-1-{light,dark}-{rute-acak,c-acak}.png`.
