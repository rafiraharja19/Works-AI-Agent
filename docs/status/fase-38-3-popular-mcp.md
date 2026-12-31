# Fase 38.3: Popular MCPs

- Status: merge (PR #1240)

Branch `popular-mcp`. Baris 38.3 di `docs/design/rencana-fase-25-34.md`.

## Selesai

- Bagian "Popular MCPs" di halaman Catalog (`apps/ui/src/components/knowledge/popular-mcps.tsx`).
- Keputusan pemilik 2026-12-30: 3 kolom tetap, 1 kolom di bawah 768 px.
- Bukti: Vitest, lint, typecheck, build, dan `apps/desktop/test/38-3-popular-mcp-interaksi.mjs` (35/35, pemasang tiruan, data sementara).
- Screenshot: `docs/design/screenshots/fase-38-3-popular-mcp/` (`sekarang-*` = sebelum perubahan).

## Menunggu

- Persetujuan pemilik atas screenshot, lalu merge (worker tidak merge).

## Di luar cakupan (perilaku lama)

- Halaman tinjauan butir MCP masih berjudul "Skill" / "Approve skill?".
