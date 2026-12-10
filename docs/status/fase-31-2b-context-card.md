# Fase 31.2b — ContextCard stacked bar (C5), UI

Branch `fase-31-2b-context-card-ui`. Sumber desain: `docs/design/mockup-context-card.html` (keadaan `normal`, `nolimit`, `low`, `over`, `zero`, `attach`, `tip`; 9 keputusan 31.2a: semua rekomendasi). Kontrak data: PR #921 (`GET /api/conversations/{id}/context`).

## Dikerjakan
- `apps/ui/src/lib/context-usage.ts`: tipe respons (breakdown opsional/null), `CONTEXT_CATEGORIES`, `visibleRows`, `contextView`, `formatK`, `percentOf`.
- `apps/ui/src/components/inspector/context-card.tsx`: bar `role="img"` + `aria-label` (used/limit, 3 terbesar), segmen `aria-hidden` + Tooltip Radix, daftar rincian (swatch bercincin `inset-ring-foreground/50`), sisa sebelum autocompact, peringatan sisa kecil/melebihi buffer, tombol Compact session (= `onCompact`, nonaktif saat giliran berjalan, primary bila melebihi buffer), limit null, respons lama tanpa breakdown (ringkasan lama + tombol). Ringkasan kecil di header InspectorCard tetap.
- Uji: `session-cards.test.tsx` (5 uji baru). Electron: `apps/desktop/test/31-2b-context-card-interaksi.mjs` (/context dimock lewat fetch; 59 cek lulus: terang/gelap x 720/1280/1920, 0 galat konsol, 0 scroll horizontal).
- Screenshot: `docs/design/screenshots/fase-31-2b-context-card/` (normal 720/1280/1920; low, over, nolimit, zero, attach, tooltip di 1280; terang+gelap).

## Catatan
- `System tools` memakai `bg-muted-foreground` (sama `--muted`; `bg-muted` dilarang linter).
- Swatch 14px (`icon-sm`), mockup 12px: linter hanya mengizinkan 14/16/20.
- Di rail sempit teks "N items" dapat terpotong (tooltip/title membawa detail).

## Sisa
Persetujuan pemilik atas screenshot, CI `ci-ok`, merge oleh koordinator.
