# 11.2s Hapus toggle sidebar di toolbar halaman

Keputusan pemilik P16. Berkas kode: `apps/ui/src/components/app-toolbar.tsx` (`bare || docked ? null : <IconButton "Toggle sidebar">`). `docked` = `DOCK_MIN_WIDTH_PX` 900 dari `lib/app-shell.tsx`; tanpa angka baru. Judul `h1` sudah `flex-1` sehingga tetap rata kiri; wilayah drag `.app-toolbar` tidak berubah.

## Hasil
| Cek | Hasil |
|---|---|
| vitest `app-toolbar.test.tsx` | 18/18 hijau. Tes lebar diganti: tanpa tombol saat docked; tombol ada <900 px dan tidak ada di toolbar `bare`; jalur rail/hidden diuji lewat `RailButton` (`toggleRail`) |
| Inbox/Tasks/Knowledge 1280 (muat baru, DOM) | 0 tombol "Toggle sidebar" di toolbar halaman |
| Resize 800 → 1280 hidup | tombol hilang kembali (0) |
| Inbox/Tasks/Knowledge 800 (DOM) | 1 tombol per halaman |
| Klik tombol di 800 | overlay sidebar terbuka (`tasks-800-overlay-gelap.jpg`) |
| lint `@works/ui` | 0 galat (36 peringatan lama) |
| typecheck | galat lama `shiki/*` saja (tidak terkait; `npm install` di worktree menyelesaikan modulnya untuk dev server) |

## Uji Electron nyata (CDP, demo seed `WORKS_DATA_DIR` sementara, UI dari `npm run build`)
- **Baru:** `apps/desktop/test/p11-2s-toggle-interaksi.mjs`: **36/36 lulus**. Inbox/Tasks/Knowledge × 1280/800 × terang/gelap (Emulation viewport): tombol toolbar 0 di 1280 dan 1 di 800; toolbar tetap 48 px; di 800 sidebar tertutup sebelum klik dan klik membuka overlay (256 px).
- `p4-2-icon-button-interaksi.mjs`: tombol yang dicari diganti "Collapse sidebar" (tombol sidebar docked); **6/6 lulus**.
- `p4-1-token-interaksi.mjs`: label diganti yang sama; **3/5**, dua kegagalan tidak terkait 11.2s: (1) klik mouse mendarat di `body` karena halaman `#/settings` kini modal yang menutup sidebar; (2) skrip mencari tombol "Add provider" di Settings yang sudah pindah (galat `setAttribute` pada elemen undefined). Skrip fase 4 itu perlu ditulis ulang terhadap modal Settings 14b.4; bukan bagian PR ini. Cek cincin fokus Tab (2px offset 2 `--accent`) lulus.
- `p5-6-toolbar-chat-interaksi.mjs`: toolbar chat `bare`, tidak menyentuh tombol; tidak dijalankan ulang.

## Gambar (PNG Electron nyata)
`docs/status/uji-14b/p11-2s/p11-2s-<halaman>-<lebar>-<tema>.png` untuk inbox/tasks/knowledge × 1280/800 × terang/gelap, plus `p11-2s-tasks-800-<tema>-overlay.png` (overlay terbuka). Menggantikan JPG pane browser sebelumnya.

## Verifikasi lain
- vitest penuh `@works/ui`: 179 berkas / 1353 tes, 0 gagal (setelah `tabs-toolbar.test.tsx` diperbarui: docked `h1, tabs, button`; <900 px `button, h1, tabs, button`); `app-toolbar.test.tsx` 18/18; lint `@works/ui` 0 galat; typecheck hanya galat lama `shiki/*` di lingkungan ini (bukan dari perubahan ini).
