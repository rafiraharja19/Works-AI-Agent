# Fase 27.3: sinkron Appearance di semua jendela

- Status: **siap PR ke `main` (menunggu CI hijau dan tinjauan pemilik)**
- Diperbarui: 2026-12-08 WIB (Works UI, `orca_session_id:68a6adfe-ad27-4f9b-b82e-5dd27f392653`)
- Branch / worktree: `fase-27-3-sinkron-appearance` di `D:\Works-AI-Agent\fase-27-3-sinkron-appearance`
- Item papan: 62
- Acuan: `docs/design/rencana-fase-27-36.md` (§3 butir A3, §5 irisan 27.3)

## Yang dikerjakan

- `apps/ui/src/lib/appearance.ts`: menambah `subscribeAppearanceStorage()` yang memasang satu listener `window` `storage` (berhitung pelanggan agar tidak menggandakan event) untuk menerapkan ulang `works.theme`, `works.uiSize`, dan `works.appearance` (termasuk `works.textSize` lama dan `key === null` saat `localStorage.clear()`), lalu mengirim `APPEARANCE_EVENT` agar hook React (`useMotionPreference`, `useCodeThemeChoice`, `useShowLineNumbers`) ikut menyegarkan state.
- `apps/ui/src/main.tsx`: mendaftarkan `subscribeAppearanceStorage()` saat inisialisasi dan melepasnya saat `pagehide`.
- `apps/ui/src/components/side-chat-window.tsx`: menerapkan tema, ukuran, dan preferensi Appearance terkini saat mount, berlangganan `subscribeAppearanceStorage()`, dan membersihkan listener saat unmount.
- Uji Vitest: `apps/ui/src/lib/appearance.test.ts` (uji sinkronisasi tema/ukuran/font, `clear()`, isolasi `sessionStorage`/kunci lain, cleanup, dan multi-pelanggan) serta `apps/ui/src/components/side-chat-window.test.tsx` (sinkron saat mount dan bersih saat unmount).

## Verifikasi

- `npm run typecheck -w @works/ui`: lulus (0 error).
- `npm run lint -w @works/ui`: lulus (0 error).
- Vitest (`appearance.test.ts`, `theme.test.ts`, `ui-size.test.ts`, `side-chat-window.test.tsx`, `--maxWorkers=2`): 64 lulus, 0 gagal.
- Uji Electron nyata dua jendela (Settings + jendela OS Side Chat lewat IPC `openSideChatWindow`) dengan `WORKS_DATA_DIR` terisolasi: 23/23 lulus — Light → Dark + Interface Large + Transcript Large + Interface font Serif langsung berlaku di jendela side chat tanpa reload (`rgb(255, 255, 255)` → `rgb(28, 28, 30)`), kembali ke Light bekerja, 0 horizontal scroll pada lebar 720 / 1280 / 1920.
- Screenshot: `docs/design/screenshots/fase-27-3-sinkron-appearance/{settings-light-1280,side-chat-light-720,settings-dark-1280,side-chat-dark-720}.png`.

## Langkah berikutnya

- Buka PR ke `main`, pantau `ci-ok` hijau, lalu tunggu tinjauan dan izin merge pemilik.
