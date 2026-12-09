# Fase 29.1: primitif tombol (skala 24/28/32/36)

- Status: **kode + uji selesai; menunggu CI di PR**
- Branch / worktree: `fase-29-1-tombol` di `D:\Works-AI-Agent\fase-29-1-tombol`
- Item papan: 75

## Selesai
- `Button` (`components/ui/button.tsx`): `size` = `24 | 28 | 32 | 36` (bawaan 32), `square` (persegi berikon), `loading` (disabled + `aria-busy`), `pressed` (`aria-pressed`). Tabel skala `controlSizeClasses` dipakai bersama.
- `IconButton` (`label` wajib), `ToolbarButton` (`label` wajib, kini tipe memaksa), `ButtonGroup` baru (`components/ui/button-group.tsx`, `aria-label` wajib).
- Pemetaan (keputusan pemilik: mockup/PLAN sumber pertama): Button `sm`→24, `page`→28, `md`/bawaan→32, `icon`→32 `square`; IconButton `sm`→28, `md`→32; ToolbarButton 28. 36 hanya eksplisit. Alias lama dihapus; semua pemakai dimigrasi.
- Uji Electron `apps/desktop/test/29-1-tombol-interaksi.mjs`: inbox, settings, chat + sidebar, terang/gelap, 720/1280/1920; screenshot di `docs/design/screenshots/fase-29-1-tombol/`.

## Sengaja dibiarkan
- `<button>` mentah hanya di `components/icon-button.tsx`, `toolbar-button.tsx` (dikecualikan lint) dan berkas uji.
- `IconButton`/`ToolbarButton` tetap di `components/` (bukan `components/ui/`) agar 42 impor tidak berubah.
- Layar ≤720 px: aturan sentuh 40 px di `styles.css:1301` tetap.
- `fonts.test.ts` gagal di worktree karena modul `@fontsource-variable/geist` tak terpasang (tidak terkait irisan ini).
