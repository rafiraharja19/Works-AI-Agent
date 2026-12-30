# Status: composer New chat (38.2m–38.2p)

- **Tahap:** audit, mockup, dan draf rencana selesai 2026-12-30. **Disetujui pemilik** 2026-12-30 dan dimasukkan ke PLAN.
- **Rencana:** [rencana-composer-new-chat.md](../design/rencana-composer-new-chat.md)
- **Mockup:** [mockup-composer-new-chat.html](../design/mockup-composer-new-chat.html)
- **Langkah berikut:** 38.2n 🔒 oleh worker, lalu 38.2m. 38.2o dan 38.2p menunggu 38.2.

## 38.2m (UI)

- **Branch:** `composer-new-chat`. Kode selesai; menunggu 38.2n (#1239) digabung untuk uji Electron backend sungguhan.
- **Isi:** bentuk composer (radius 28, kontrol 36 px), New chat selalu terbuka, `composer-project-picker.tsx`, `pendingWorkFolder` per pane, `work_folder` pada giliran pertama.
- **Bukti:** Vitest terfokus, lint, typecheck, build lulus. Skrip `apps/desktop/test/38-2m-composer-interaksi.mjs`.
- **Langkah berikut:** merge `origin/main`, jalankan skrip Electron, persetujuan gambar oleh pemilik, PR.
