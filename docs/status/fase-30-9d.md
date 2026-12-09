# Fase 30.9d — UI perbaikan audit Fase 30

Branch `fase-30-9d-ui-audit`. Keputusan pemilik (item 94, 2026-12-09): Side Chat ikut upload-limits; ChatCalc dark tetap hijau; logo Edge/Chrome/Claude Code/Codex dipasang; tile 32 px dan tombol X 20 px DITERIMA sebagai pengecualian target sentuh (tidak diubah); R7 (ukuran arbitrer) hanya dicatat.

## Selesai
- S4: `gateAttachFiles` di `lib/upload-limits.ts` (jumlah 20, ukuran per berkas, total 60 MB) dipakai Side Chat; `MAX_FILES = 3` dihapus; tes unit di `upload-limits.test.ts`.
- R2: gambar tile `alt=""` (nama dari span, satu nama aksesibel); tidak ada interaktif bersarang.
- R4: toggle ChatCalc berlabel tetap "Variables", hanya `aria-expanded` berubah. Skrip 30-7 diperbarui.
- R6: pemisah sidebar `aria-valuetext="245 pixels"` + `aria-controls="app-sidebar"` (`id` pada `<aside>`).
- R5: tes kontras di `design-tokens.test.ts` (hijau dark, biru terang, `--muted` terang/tasku di atas `--bg`).
- R9: penjaga SVG diperluas (`<use`, `<animate`/`<set`, `javascript:`, `url(http`, `<a`, `<iframe|embed|object`, `data:`), id unik (`notion-`/`supabase-` awalan), hash SHA-256 di `PROVENANCE.md` + tes hash.
- Logo inline: `style-dashboard.tsx` ("Not shown for" Claude Code/Codex) dan `settings/browser-section.tsx` (Edge/Chrome); aset sudah ada (tanpa logo baru, `THIRD_PARTY_NOTICES.md` tidak berubah); `cakupan-logo-penyedia.md` C13/C16 diperbarui.

## Verifikasi
- Vitest terkait lulus; `tsc --noEmit` bersih; ESLint `--quiet` bersih.
- Electron: `apps/desktop/test/30-9d-interaksi.mjs` 47/47 (terang/gelap x 720/1280/1920: sidebar, tile, Side Chat, halaman Browser); `30-7-chatcalc-interaksi.mjs` 49/49 (screenshot ChatCalc ikut di folder). Screenshot: `docs/design/screenshots/fase-30-9d/`.
- Catatan: baris "Not shown for ..." di style-dashboard butuh mesin CLI aktif; diuji unit, tanpa screenshot Electron.
- Menunggu persetujuan screenshot pemilik sebelum merge.
