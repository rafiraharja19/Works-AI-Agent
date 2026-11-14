# 11.2q — Semua tombol Settings ukuran kecil (P14)

Branch `fase-14b-p11-2q-tombol-settings`. Hanya `components/settings/**` + tes; `button.tsx`, `sources-card.tsx`, `ui/dialog.tsx` tidak disentuh.

## Perubahan
53 `<Button>` tanpa `size` (jatuh ke `md`: 32 px / 14 px) diberi `size="sm"` (28 px / 12 px), termasuk aksi utama form (Save, Test, submit, Cancel di dialog).
Tes pengunci baru: `size-buttons.test.ts` (statis, memindai semua `.tsx` di `components/settings`; gagal bila ada `<Button>` tanpa `size="sm"`/`"icon"`).

| Berkas | Tombol | Sebelum | Sesudah |
|---|---|---|---|
| access-section.tsx | 3 | md | sm |
| approvals-section.tsx | 3 | md | sm |
| browser-section.tsx | 1 | md | sm |
| data-section.tsx | 3 | md | sm |
| desktop-section.tsx | 6 | md | sm |
| developer-section.tsx | 2 | md | sm |
| diagnostics-section.tsx | 3 | md | sm |
| email-card.tsx | 2 | md | sm |
| keys-section.tsx | 4 | md | sm |
| personal-section.tsx | 2 | md | sm |
| plugins-section.tsx | 4 | md | sm |
| proactive-card.tsx | 2 | md | sm |
| providers-section.tsx (termasuk dialog provider) | 7 | md | sm |
| remote-section.tsx | 4 | md | sm |
| subagents-section.tsx | 5 | md | sm |
| tool-hooks-card.tsx | 1 | md | sm |
| webhooks-card.tsx | 1 | md | sm |
| **Total** | **53** | | |

## Ukur (Electron nyata, 1280×900, `ukur.json`)
Semua `<Button>` bertulisan di API keys, Desktop, Diagnostics, Plugins, Proactive, dan dialog provider = 28 px / 12 px (terang dan gelap).
Sisa 32 px bukan `<Button>`: pemicu `Select` ("Built-in default", "Take turns", "OpenAI-compatible…", "Before a tool runs") dan pemilih folder `Folder on this computer`; tidak diubah (di luar brief; tidak ada baris yang janggal pada PNG).
Input kunci API berada di baris sendiri di atas tombol Save/Test, jadi tidak ada pilihan visual baru.

PNG (terang+gelap, 1280): `api-keys-*`, `desktop-*`, `diagnostics-*`, `plugins-*`, `proactive-*`, `provider-dialog-*` (`*-light-1280.png` / `*-dark-1280.png`). Skrip: `potret.mjs`.

## Gerbang
- vitest `src/components/settings` + `src/routes`: 34 berkas, 252 tes hijau (termasuk tes baru dan `primary-buttons.test.ts`).
- `test:ui-sweep --tier quick --scope kontrol-seragam` (semua seksi Settings): 0 kegagalan baru.
- `gerbang:mockup --section settings` (diag-awal, dev-nyala, appearance-awal; 1280 terang+gelap): selesai, 6 foto mockup + 6 Works.
