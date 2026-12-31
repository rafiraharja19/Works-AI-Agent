# Status: composer New chat (38.2m–38.2p)

- Status: 38.2m dan 38.2n merge (PR #1244, #1239); 38.2o, 38.2p belum

- **Tahap:** audit, mockup, dan draf rencana selesai 2026-12-30. **Disetujui pemilik** 2026-12-30 dan dimasukkan ke PLAN.
- **Rencana:** [rencana-composer-new-chat.md](../design/rencana-composer-new-chat.md)
- **Mockup:** [mockup-composer-new-chat.html](../design/mockup-composer-new-chat.html)
- **Langkah berikut:** 38.2n 🔒 oleh worker, lalu 38.2m. 38.2o dan 38.2p menunggu 38.2.

## 38.2m (UI)

- **Branch:** `composer-new-chat`. 38.2n (#1239) sudah digabung; diuji dengan backend sungguhan.
- **Isi:** bentuk composer (radius 28, kontrol 36 px), New chat selalu terbuka, `composer-project-picker.tsx`, `pendingWorkFolder` per pane, `work_folder` pada giliran pertama.
- **Bukti:** Vitest terfokus, lint, typecheck, build lulus. Skrip `apps/desktop/test/38-2m-composer-interaksi.mjs`.
- **Folder Recent di luar Settings › Access:** saat dipilih, UI bertanya ke `folders/prepare`; bila perlu konfirmasi, folder ditambahkan lewat dialog Windows yang sama.
- **Langkah berikut:** persetujuan gambar oleh pemilik, lalu merge PR.

## 38.2n 🔒 (branch `folder-chat-baru`)

- Selesai: field `work_folder` pada `POST /api/chat/stream` (hanya percakapan baru, hanya desktop; diabaikan untuk incognito dan Bot) dan `GET /api/work-folders/recent`. PR menunggu persetujuan pemilik; jangan merge tanpa itu.
- Untuk 38.2m: folder di daftar terakhir yang hanya pernah dikonfirmasi lewat kartu Environment (tidak masuk Settings › Access) ditolak 403 `folder_confirmation_required`; UI menambahkannya lewat jalur Settings › Access yang ada lalu mengirim ulang.
- Uji: `services/agent/test_work_folder_new_chat.py`.
