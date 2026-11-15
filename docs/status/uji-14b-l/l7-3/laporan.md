# 14b-L L7.3 — Virtualisasi thread

Branch `fase-14b-l7-3-virtualisasi`. Keputusan: [keputusan-3c/l7-3.md](../../keputusan-3c/l7-3.md).

## Diubah
- `apps/ui/src/components/chat-message-viewport.tsx`: virtualisasi per pesan (lihat keputusan); `routes/chat.tsx` mengoper `messageId` dan `virtualize` (> 40 pesan).

## Uji (bertahap, satu jendela)
- vitest `chat-message-viewport.test.tsx` 3; `chat-viewport`, `chat-chapters`, `chat-explain-markers` 24; design-tokens + motion 123; tsc bersih; lint 0 galat.
- Electron build produksi terang + gelap 1280×800: `apps/desktop/test/l7-3-virtualisasi-interaksi.mjs` 16/16.

| Metrik | Baseline | Sesudah |
|---|---|---|
| Node DOM diam (long-300) | 14.099 | 1.073 (< 5.000) |
| Node DOM maks saat gulir | 14.099 | 1.433 |
| Tinggi gulir sebelum → sesudah menyapu | 249.306 → 101.422 (tidak stabil) | 89.487 → 89.487 |
| Frame p95 gulir kasar (40 loncatan) | 27,9 ms | 20–28 ms |
| Frame p95 gulir halus | — | ≈ 20 ms |

PNG: `l7-3-{light,dark}-{1-bawah,2-atas,3-tengah}.png`.

## Belum diuji
Skenario accordion activity terbuka di thread > 40 pesan tidak punya seed; tingginya terukur lewat ResizeObserver yang sama (pesan aktif tidak dilepas), tapi tidak ada uji Electron khusus.
