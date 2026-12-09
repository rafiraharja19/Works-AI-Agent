# Fase 30.3 — Kartu chat (B10, B11)

Cabang `fase-30-3-kartu-chat`. Status: PR terbuka, menunggu persetujuan screenshot pemilik.

## Berkas
- `apps/ui/src/components/question-card/question-card.tsx`, `rule-panel.tsx` (B10).
- `apps/ui/src/components/chat-block.tsx` (B11): perluasan target yang disetujui koordinator; semua pemakai `ChatBlock` adalah `chat-artifact-*` (action, block, diagram, document, image).
- `apps/ui/src/components/card.test.tsx`, `apps/desktop/test/30-3-kartu-chat-interaksi.mjs`, screenshot di `docs/design/screenshots/fase-30-3-kartu-chat/`.

## Perubahan
- B10: kartu izin/pertanyaan `px-4 py-3.5` -> `px-3.5 py-2.5`; baris opsi `py-2` -> `py-1.5` (min-h 9 -> 8), jarak daftar `gap-1.5` -> `gap-1`; `RulePanel` `p-3 gap-2.5` -> `p-2.5 gap-2`. Tanpa ubah perilaku/data.
- B11: `ChatBlock` `bg-background` -> `bg-card` (token Fase 28) agar terpisah dari transkrip `bg-background`.

## Mockup
- `docs/design/mockup-komponen-chat.html`: `.qcard` baris 126-133 dan 256-260 (padding 10/14, opsi 9/14), `.rule` baris 253, `.ab` baris 297 (kartu di atas pane `surface`). Vault (`mockup-works-unified.html`, `mockup-workspace-tabs-orca-works.html`) tidak menggambar kartu izin/artefak.

## Verifikasi
- Vitest `src/components`: 1406 lulus; gagal hanya `menus-29-3` (modul `@radix-ui/react-context-menu` tak ada di lingkungan), `tsc` galat sama. Lint 0 galat.
- Electron `apps/desktop/test/30-3-kartu-chat-interaksi.mjs`: 25/25, terang+gelap x 720/1280/1920.
