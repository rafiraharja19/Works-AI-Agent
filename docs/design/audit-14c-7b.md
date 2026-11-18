# Audit mini 14c-7b — Progres di WhatsApp (AS-38)

Tanggal: 2026-11-18. Sumber: `services/agent/whatsapp_gateway.py`, `whatsapp_sidecar/sidecar.py`, `channel_progress.py` (cabang 14c-7a, PR 679), pustaka `neonize` 0.10.0 (`client.py`).

## 1. Cara kirim sekarang

- Bukan WhatsApp Cloud API. Kanal ini **WhatsApp Web tidak resmi** (neonize/whatsmeow) lewat proses anak `sidecar.py` (JSON-lines stdin/stdout).
- `WhatsAppGateway._send(number, text)` → `split_text` (maks 3 bagian × 3500 karakter, jeda 1,5 dtk antarbagian) → `sidecar.send({"cmd":"send","to":chat,"text":…})`. Perintah sidecar: `send`, `logout`, `stop`. Sidecar **tidak mengembalikan id pesan terkirim** (fire-and-forget).
- `_follow` mengumpulkan frame SSE sampai selesai lalu mengirim jawaban sekali; hanya `token`, `ask_user_question`, `error` yang dibaca. Tidak ada progres, tidak ada typing.
- Batas masuk: 30 pesan/jam/nomor. Pengirim tak dikenal (bukan DM, bukan dari daftar nomor) diabaikan di `handle_message` sebelum apa pun; ini tidak disentuh.

## 2. Kemampuan API (neonize 0.10.0)

| Kebutuhan | Ada? | Catatan |
|---|---|---|
| Id pesan terkirim | Ya | `send_message(...)` mengembalikan `SendResponse` (`.ID`). Sidecar perlu mengembalikannya. |
| Sunting | Ya | `edit_message(chat, message_id, new_message)` (`build_edit`). Batas WhatsApp: **hanya 15 menit setelah kirim**, hanya pesan sendiri, teks saja. |
| Hapus | Ya | `revoke_message(chat, sender, message_id)` = "hapus untuk semua". Penerima melihat jejak "This message was deleted" (tidak bisa dihilangkan). |
| Typing | Ya | `send_chat_presence(jid, ChatPresence.COMPOSING, ChatPresenceMedia.TEXT)`. Kedaluwarsa sendiri sekitar 10 dtk di sisi WhatsApp, jadi perlu diulang. |
| Batas laju | Tidak terdokumentasi (protokol tidak resmi) | Tidak ada 429 seperti Telegram. Risiko = nomor diblokir bila terlalu agresif (sudah diperingatkan di kartu kanal). |

## 3. Keputusan rancangan (rekomendasi; tidak ada yang memaksa berhenti)

1. **Interval sunting 3 dtk** (bukan 1 dtk Telegram) — konservatif karena tanpa batas resmi dan risiko blokir. `ProgressBubble(interval=3.0)`.
2. **Jendela 15 menit**: bila giliran berjalan > ~14 menit, sunting berhenti (gelembung dibiarkan; ditutup dengan hapus/best-effort). `ProgressBubble` dipakai apa adanya; gateway menghentikan `update` setelah batas (kecil, di gateway).
3. **Akhir giliran**: hapus gelembung (revoke), lalu jawaban dikirim sebagai pesan baru (ponsel berbunyi) — sesuai keputusan pemilik 14c-7a. Bila revoke gagal, `ProgressBubble.close` sudah menyunting jadi "Done.".
4. **Jejak "This message was deleted"** di ponsel tak terhindarkan; dicatat di penjelas UI? Rekomendasi: tidak, cukup disebut di laporan. (Keputusan visual kecil; dilanjutkan tanpa bertanya kecuali pemilik keberatan.)
5. **Typing**: kirim `composing` saat giliran mulai dan ulang tiap ~8 dtk selama berjalan; `paused` di akhir. Mati bila tingkat `off`? Tidak: typing juga baik di `off`? Rekomendasi: typing aktif untuk semua tingkat kecuali `off` (perilaku lama tetap persis).
6. **Pengaturan**: `whatsapp_progress` ∈ {off, summary, detail} (bawaan detail) di pengaturan kanal, sama dengan `telegram_progress` — tanpa migrasi bila tabel pengaturan kanal sudah kunci–nilai (dicek saat implementasi).

## 4. Memakai ulang `channel_progress.py`

`ProgressState.feed(payload)` per frame, `render(state, level)`, `ProgressBubble(send, edit, delete, interval=…)`. Gateway WhatsApp menyuntikkan:

- `send(text)` → sidecar `send` + tunggu id (perintah baru dengan `req` id, balasan `{"type":"sent","req":…,"id":…}`),
- `edit(id, text)` → sidecar `edit`,
- `delete(id)` → sidecar `revoke`.

Perubahan sidecar: `send` menerima `req` dan membalas `sent`; perintah baru `edit`, `revoke`, `presence`. Teks gelembung dipotong ke satu bagian (≤ 3500) karena sunting tidak bisa memecah.

Tidak ada hal yang memaksa BERHENTI: sunting dan hapus tersedia.
