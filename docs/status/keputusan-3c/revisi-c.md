# Keputusan revisi 3c C (R1): Send to main chat mengisi composer

Sumber: tinjauan pemilik, `docs/design/rencana-revisi-3c.md` R1. Cabang `fase-14b-revisi-3c-c`.

| # | Keputusan | Alasan |
|---|---|---|
| 1 | Composer utama sudah berisi teks: teks baru **ditambahkan** setelah satu baris kosong, bukan menimpa. | Draf pengguna tidak boleh hilang diam-diam. Composer kosong: teks langsung terisi. |
| 2 | Tidak pernah terkirim otomatis. Pengguna menekan Send sendiri. | Sesuai perilaku "Send to main chat" di panel (L5.5). |
| 3 | Setelah meneruskan: tab kembali ke panel, jendela OS tertutup, jendela utama difokuskan, rute ke `/chat`, fokus ke composer. | Pengguna langsung bisa mengedit lalu mengirim. |
| 4 | Teks hanya berasal dari tombol yang diklik (teks pesan atau redirect question). Menutup jendela saja tidak meneruskan apa pun. | Tidak ada pengisian tak terduga. |
| 5 | IPC sempit: `side-chat:send-to-main` menerima satu argumen opsional. Main memvalidasi: string, ≤ 50.000 karakter, tanpa NUL, kosong/spasi diabaikan; selain itu menolak ("teks tidak valid") sebelum menutup jendela. Event `side-chat:returned-to-main` membawa teks sebagai argumen ke-2 opsional; preload hanya meneruskan bila string. | Batas kepercayaan renderer → main. |
| 6 | Penambahan lewat flag `append` sekali pakai di `chat-store` (`setChatPrefill(text, { append: true })`, `consumePrefillAppend`). Jalur prefill lain tidak berubah (tetap menimpa). | Perubahan terkecil. |
