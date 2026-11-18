# Audit mini 14c-6 (AS-42 Steer)

Dibuat sebelum PR 675 (14c-5 Retry) merge. Bagian yang bersinggungan dengan 14c-5 (`chat_pipeline/*`, `chat-store.ts`, `activity-cards.tsx`) harus dicek ulang setelah merge, sebelum kode ditulis.

## 1. Cara `_agentic_loop` menjalankan langkah

- `gemini_client._run_agentic_loop` adalah generator **sinkron** yang berjalan di thread daemon (`stream_runtime.aiter_in_thread`, konteks `ContextVar` disalin, jadi `run_context.current()` terbaca di dalamnya).
- `for iteration in range(max_tool_iterations())`: panggil model (stream) → kumpulkan `function_calls` → tanpa function call: `__staged__` lalu selesai. Dengan function call: `messages.append(assistant parts)`, jalankan tiap tool berurutan (`__tool_call__` → `tool_output.call` → `__tool_result__`), lalu `messages.append(message("user", response_parts + image_parts))` dan iterasi berikut.
- `messages` adalah daftar pesan netral yang dimutasi di tempat. Tool `ask_user_question` dan tool berefek samping yang butuh izin menghentikan generator (`__paused__` + `resumable_state` berisi `contents`); lanjutannya di `resume_agentic_stream` memakai `_run_agentic_loop` yang sama.
- `gated_agentic_stream` (quality_gate) membungkus loop; pass repair memanggil loop baru dengan `_main_stream(extra, True)`.

## 2. Titik aman untuk menyisipkan arahan

Setelah seluruh `response_parts` giliran tool selesai dan **sebelum** panggilan model berikutnya. Satu pesan `user` berisi `tool_result` boleh ditambah `text_part` di akhir (tidak membuat dua pesan `user` berturutan, yang ditolak sebagian provider). Karena itu pengosongan inbox dilakukan di awal tiap iterasi (`iteration` apa pun), tepat sebelum `recovery.new_call()`; pada iterasi 0 dan pada lanjutan resume, pesan terakhir adalah pesan `user`, jadi teks steer ditambahkan ke bagian itu juga. Tool yang sedang berjalan tidak diinterupsi.

Tidak ada titik aman bila giliran berakhir tanpa tool berikutnya (jawaban teks akhir tanpa `function_calls`, `TOKEN_BUDGET_NOTICE`, batas iterasi). Arahan yang belum disisipkan tidak boleh hilang: dikembalikan ke klien sebagai pesan antre (lihat §6).

## 3. Cara composer dikunci saat giliran berjalan

`chat-composer.tsx`: `streaming` mengunci tombol kirim (`canSubmit` butuh `!streaming`); teks bisa diketik. Sudah ada jalur AS-32 `onQueue`: teks biasa saat `streaming` diantre di `chat.tsx` (`queued`) dan dikirim otomatis sesudah giliran selesai (placeholder "Queue a message for after this turn"). 14c-6 mengganti perilaku itu: Kirim saat berjalan = steer (placeholder "Add a note to the current task…"), tombol kirim menjadi primary bila ada teks (mockup). Perintah `/…` dan lampiran tetap menunggu seperti sekarang.

## 4. Cara pesan user disimpan

`stream_response._stream_chat_response` menyimpan pesan user di awal giliran (`insert_message(role="user", origin=…)`), pesan assistant di akhir (`finalize`/`_save_partial`) dengan `tool_activity` (item aktivitas ber-offset). Kolom `messages.origin` ber-CHECK (`owner|channel_untrusted|tool`), jadi menambah nilai `steer` butuh migrasi; **tidak dipakai**. Tanda `steer` memakai kolom JSON `stages` yang sudah ada (`["steer"]`) pada pesan user, tanpa migrasi skema.

Urutan transkrip: baris steer disimpan di tengah giliran, sehingga `created_at`-nya mendahului pesan assistant yang disimpan di akhir. Mockup menampilkan catatan **di antara** aktivitas, jadi tampilan memakai item `tool_activity` baru `kind: "steer"` (teks, `message_id`) pada posisi penyisipan; baris pesan user bertanda `steer` disembunyikan dari daftar dan hanya menjadi konteks riwayat giliran berikut. Tampilan langsung (SSE) dan tampilan sesudah muat ulang memakai item yang sama.

## 5. Kanal masuk

Inbox di memori (`steer_inbox.py`, kunci `conversation_id`, aman thread): `POST /api/conversations/{id}/steer`, `DELETE /api/conversations/{id}/steer/{steer_id}` (mengubah = hapus lalu kirim baru). Hanya diterima saat ada run hidup untuk percakapan itu (`run_manager.active_for`), selain itu 409 `no_active_run` dan klien memakai jalur kirim biasa. Kanal ini netral mesin: Fase 23 menambah pengirim lain (Codex `turn/steer`, Claude Code antre ke giliran berikut) di balik fungsi yang sama.

## 6. Interaksi

- **Stop (14c-1)**: `RunManager._drive` `finally` mengosongkan inbox percakapan; steer yang belum disisipkan dibuang, klien menampilkan keadaan "Steer · not sent, the task was stopped". Yang sudah disisipkan tetap (sudah menjadi bagian riwayat).
- **Retry per langkah (14c-5)**: dicek ulang setelah merge. Dugaan: steer menjadi bagian `messages` sebelum langkah berikut, sehingga checkpoint langkah sesudahnya sudah memuatnya; retry dari langkah sebelum steer tidak mengulang steer.
- **Izin menunggu**: loop berhenti (`__paused__`), run berakhir, inbox bertahan di memori. Endpoint menolak (409) saat tidak ada run, jadi composer memakai jalur jawaban kartu yang ada. Steer yang sudah masuk sebelum jeda disisipkan di awal loop resume.
- **Giliran selesai sebelum steer disisipkan**: server mengirim frame `steer_unused` (teks) tepat sebelum selesai; klien memasukkannya ke antrean AS-32 (`queued`) sehingga terkirim sebagai pesan biasa sesudah giliran (ikuti mockup keadaan "menunggu": catatan tidak hilang).

## 7. Keadaan mockup 14c-0

| Keadaan | Label / tampilan | Sumber |
|---|---|---|
| Mengetik saat berjalan | placeholder "Add a note to the current task…", Kirim primary | UI composer |
| Menunggu langkah berikutnya | bubble "Steer · added after the current step" + strip "1 note waiting" (Edit, Remove) | inbox, belum disisipkan |
| Sudah disisipkan | label "Steer" | frame `steer_added` / item aktivitas |
| Diantre ke giliran berikut | "Steer · sent when Claude Code finishes this turn" | hanya keadaan UI; mesin CLI = Fase 23 |
| Dibatalkan Stop | "Steer · not sent, the task was stopped" | klien, setelah Stop |
