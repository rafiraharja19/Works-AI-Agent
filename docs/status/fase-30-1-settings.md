# Fase 30.1: Settings (B1, B3, B5, B7)

- Status: PR terbuka, menunggu persetujuan screenshot pemilik.
- B1: bar `PaneNav` (pane Access/Subagents) dihapus dari `routes/settings.tsx` (`LONG_PANES` ikut hilang). `PaneNav` di `pane-nav.tsx` dibiarkan (keputusan pemilik).
- B3: tidak diubah. Keputusan pemilik: `PaneCard` (`components/kit.tsx`; path rencana `components/settings/kit.tsx` tidak ada) sudah `border-hairline` = `--border` seperti mockup `docs/design/mockup-14b.html` (`.card{border:0.5px solid var(--border)}`) dan Fase 28.1.
- B5: judul "Settings" dan kolom Search settings sticky di nav kiri (`sticky top-0`, latar `bg-surface`); mockup diam soal sticky, tindakan sesuai rencana §3 B5.
- B7: `RemembersCard` dilepas dari `PersonalSection`; `remembers-card.tsx`, `remembers-card.test.tsx`, dan entri `remembers-card` di `lib/settings-index.ts` dihapus (keputusan pemilik). Uji baru di `personal-section.test.tsx`.
- Verifikasi: typecheck lulus; ESLint 0 error; Vitest `components/settings`, `lib`, `routes`, `design-tokens` 1077/1077. Electron (terang/gelap x 720/1280/1920, halaman Access + Personal, plus uji gulir pendek 1280x560): tanpa scroll horizontal, tanpa bar PaneNav, tanpa kartu "What Works remembers", kolom cari tidak bergeser saat nav digulir 274 px. Screenshot: `docs/design/screenshots/fase-30-1-settings/`.
