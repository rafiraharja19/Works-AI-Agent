# 14b-L L6.2 — Skeleton, keadaan kosong, banner offline

Branch `fase-14b-l6-2-skeleton-offline`. Uji: vitest per berkas (`states.test.tsx` 3, `chat-notice.test.tsx` 4, `sidebar-recents.test.tsx` 18, `not-found.test.tsx` 5, `chat-slash-hint.test.tsx` 4, `chat-store-{session-state,list,reattach}` 14, `design-tokens`+`motion` 123), `tsc` bersih, `npm run lint` 0 galat. Electron 1280×800 terang+gelap: `apps/desktop/test/l6-2-skeleton-interaksi.mjs` 18/18; `activity-interaksi.mjs` 100/100. PNG di folder ini.

## Yang diubah
- Store: `conversationsLoaded` (sidebar menampilkan skeleton sampai daftar pertama tiba, bukan "No conversations yet.") dan `openingConversationId` (diisi di `loadConversation`, dilepas di `finally`).
- `components/chat-skeletons.tsx`: `RecentsSkeleton` (5 bilah 70/85/55/78/62%) dan `OpeningChatSkeleton` (gelembung kanan + 2 blok teks), sesuai mockup `sk-riwayat` / `sk-chat`, memakai `Skeleton` L2.6.
- `routes/chat.tsx`: skeleton menggantikan landing/pesan selama percakapan dibuka.
- Banner offline: `offline` = peramban offline ATAU `/health` gagal (hook `useHealth` yang sudah ada, tanpa endpoint baru). `pickNotice` mendapat `turnActive`: giliran berjalan → hanya "Reconnecting…"; di luar giliran → hanya banner offline. Teks banner = teks mockup yang sudah ada.
- Landing tidak punya dock, maka banner offline ditampilkan di atas sapaan (`l6-2-*-4-banner-offline.png`).

## Keputusan/ catatan untuk pemilik
- "EmptyState di permukaan chat": percakapan kosong sudah memakai landing (sapaan + composer, mockup Landing); tidak ada teks EmptyState baru, jadi tidak ditambah komponen kedua.
- Penempatan banner offline di landing (atas sapaan, kartu merah yang sama dengan dock) adalah keputusan visual kecil di luar mockup: mockup hanya menggambar strip di atas composer.
- "Backend dimatikan" disimulasikan dengan menolak `/health` dari halaman; proses backend tidak dimatikan.
- Header toolbar masih menampilkan judul/lampu percakapan sebelumnya selama skeleton (di luar batas tugas).
- Spinner ganda: tidak ditemukan di jalur memuat riwayat/percakapan; tidak ada yang dihapus.
