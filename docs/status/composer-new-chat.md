# Status: composer New chat (38.2m–38.2p)

- **Tahap:** audit, mockup, dan draf rencana selesai 2026-12-30. **Disetujui pemilik** 2026-12-30 dan dimasukkan ke PLAN.
- **Rencana:** [rencana-composer-new-chat.md](../design/rencana-composer-new-chat.md)
- **Mockup:** [mockup-composer-new-chat.html](../design/mockup-composer-new-chat.html)
- **Langkah berikut:** 38.2n 🔒 oleh worker, lalu 38.2m. 38.2o dan 38.2p menunggu 38.2.

## 38.2n 🔒 (branch `folder-chat-baru`)

- Selesai: field `work_folder` pada `POST /api/chat/stream` (hanya percakapan baru, hanya desktop; diabaikan untuk incognito dan Bot) dan `GET /api/work-folders/recent`. PR menunggu persetujuan pemilik; jangan merge tanpa itu.
- Untuk 38.2m: folder di daftar terakhir yang hanya pernah dikonfirmasi lewat kartu Environment (tidak masuk Settings › Access) ditolak 403 `folder_confirmation_required`; UI menambahkannya lewat jalur Settings › Access yang ada lalu mengirim ulang.
- Uji: `services/agent/test_work_folder_new_chat.py`.
