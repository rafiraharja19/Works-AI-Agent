# Audit 14c-7a: AS-38 Progres di Telegram

Sumber: [rencana-fase-22.md](rencana-fase-22.md) §5 (14c-7a/b), KI-4, §4 GC7. Dibuat 2026-11-18. WhatsApp (14c-7b) bukan bagian irisan ini, tetapi mekanisme progres dibuat netral kanal agar dipakai ulang WhatsApp dan 23-f.

## 1. Keadaan sekarang di `telegram_gateway.py`

- **Jawaban dikirim sekali di akhir.** `_follow` sudah berlangganan stream (`layer.subscribe`), tetapi hanya mengumpulkan frame `token` ke satu string, lalu setelah stream habis mengirim `split_text(text)` (maks 3 pesan × 3800 karakter). Selama giliran berjalan chat Telegram sunyi. Pengecualian: pertanyaan izin (`ask_user_question`) dan aksi staged dikirim setelah stream berhenti.
- **`typing` dikirim sekali** (`sendChatAction` di `_chat_claimed`, sebelum `receive_message`; juga di `_media_claimed`). Telegram menghapus indikator ketik sesudah ±5 detik, jadi pada giliran panjang indikator hilang dan chat tampak mati.
- **Pengirim tak dikenal** dibuang sebelum apa pun (`_handle_message`/`_handle_callback`); tidak berubah.
- Pesan masuk saat giliran berjalan dijawab "Still working on the previous message" (`active`/`_starting`); `/stop` memanggil `layer.stop(run.id)`.

## 2. Batas laju Telegram dan cara menghormatinya

- `editMessageText`: praktiknya 1 edit per detik per pesan (jauh di atas itu dibalas 429 "Too Many Requests: retry after N"). Batas lain: ±1 pesan/dtk per chat, 20 pesan/menit per grup (tidak relevan, hanya chat pribadi).
- Edit dengan teks identik ditolak ("message is not modified"): tidak boleh dikirim.
- Cara menghormati (modul baru `channel_progress.py`, netral kanal):
  1. Satu `ProgressBubble` per giliran; pembaruan hanya menyimpan teks terbaru ("gabung"), satu *flusher* yang mengirim.
  2. Pembaruan pertama langsung `sendMessage`; edit berikutnya paling cepat 1,0 dtk setelah pengiriman/edit sebelumnya. Pembaruan yang datang lebih cepat menimpa teks tertunda, hanya yang terbaru dikirim.
  3. Teks sama dengan yang sudah tampil tidak dikirim.
  4. 429: baca `retry after N`, tunda sebanyak itu; galat lain: jeda 5 dtk; 3 kegagalan beruntun = gelembung berhenti (jawaban akhir tidak terpengaruh).
  5. Jam dan `sleep` dapat disuntikkan, supaya test deterministik tanpa menunggu.

## 3. Event pipeline yang menjadi progres

| Frame (SSE) | Asal | Dipakai sebagai |
|---|---|---|
| `tool_activity` (`id`, `summary`, `status` running/waiting_approval/ok/error/cancelled, `duration_ms`) | `tool_activity.py` | Satu baris langkah; status → ikon. Ringkas: langkah berjalan + jumlah selesai. Rinci: daftar 6 langkah terakhir. |
| `tool_output` (14c-2: `id`, `stream`, `text`) | `tool_output.py` | Rinci saja: baris terakhir keluaran langkah yang berjalan (maks 100 karakter). |
| `status` stage `retrying` / `generating` | `stream_response.py` | Kepala gelembung "Retrying…" / "Thinking…". |
| `tool_activity` `kind: steer` (14c-6) | `steer_inbox` | Rinci: baris "↪ Note added". Tidak dihitung sebagai langkah. |
| `token` | model | Tidak memicu pembaruan (menghemat edit); teks hanya muncul di jawaban akhir. |
| `ask_user_question` / izin menunggu | pipeline | Stream berakhir: gelembung ditutup, kartu tombol dikirim seperti sekarang. |
| `task_status` cancelled/interrupted/failed/budget_exceeded (Stop 14c-1, galat) | `run_manager.py` | Gelembung ditutup, pesan status dikirim seperti sekarang. |
| `steer_unused` | pipeline | Diabaikan (steer dari Telegram belum ada; keluar dari lingkup). |

Izin kedaluwarsa (14c-4): pesan "Expired. The action was not run." dikirim lewat **antrean notifikasi** (`deliver_notifications`, judul "Approval expired"), bukan lewat stream giliran. Jalurnya terpisah dari gelembung: giliran sudah berakhir saat izin menunggu, jadi tidak ada gelembung yang tersisa. Tidak diubah.

## 4. Bagaimana gelembung berakhir (keputusan desain)

Menyunting gelembung menjadi jawaban **tidak membunyikan notifikasi** di ponsel (hanya pesan baru yang berbunyi), padahal inti kanal ini adalah pemilik yang jauh dari komputer. Maka: **gelembung dihapus (`deleteMessage`) lalu jawaban dikirim sebagai pesan baru** persis seperti sekarang. Bila hapus gagal, gelembung disunting menjadi "Done." Hasil: satu gelembung per giliran, nol sisa, jalur jawaban/pertanyaan/aksi/suara tidak berubah.

`typing` diperbarui tiap 4 dtk selama giliran berjalan (tugas latar dalam `_follow`, dihentikan di `finally`).

## 5. Tingkat detail per kanal (KI-4) — usulan

Disimpan di `app_settings` (kunci `telegram_progress`, tanpa migrasi), diatur di kartu kanal Telegram di pane Remote.

| Nilai | Label (usulan) | Perilaku |
|---|---|---|
| `off` | Off | Perilaku lama persis: tanpa gelembung, `typing` sekali. |
| `summary` | Summary | Satu gelembung: langkah yang sedang berjalan + jumlah langkah selesai.  |
| `detail` | Detailed | Gelembung berisi 6 langkah terakhir dengan ikon/durasi + baris terakhir keluaran langkah berjalan. |

**Keputusan pemilik (2026-11-18): bawaan `detail`**, kontrol segmented Off / Summary / Detailed, gelembung dihapus saat jawaban tiba. Karena bawaan berlaku untuk semua, **pengguna Telegram yang sudah ada ikut melihat gelembung Detailed** begitu memperbarui; `off` mengembalikan perilaku lama. Teks kontrol: judul "Progress updates", penjelas "One message that updates while Works works. Removed when the answer arrives."

## 6. Lingkup dan batas

- Backend: `channel_progress.py` (baru, netral kanal: `ProgressState`, `render`, `ProgressBubble`), `telegram_gateway.py`, `store/remote.py` (+`telegram_progress`), `routers/telegram.py` (+`progress` di GET/PUT). Tanpa migrasi.
- Tidak dibangun: WhatsApp (14c-7b), run CLI kanal (23-f), steer dari Telegram.
- UI `remote-section.tsx` menunggu persetujuan mockup.
