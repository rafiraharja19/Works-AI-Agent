# Hasil uji mutu saran pesan berikutnya (38.2q, §7)

Dijalankan 2026-12-30 dengan izin pemilik (paling banyak 80 panggilan dan US$0,41). Contoh: [next_prompt_cases.jsonl](../../services/agent/evaluation/next_prompt_cases.jsonl). Prompt, saringan, dan contoh tidak diubah sesudah hasil terlihat.

- Pembuat saran: `gemini-3.1-flash-lite`. Juri: `gemini-3.5-flash-lite` (permintaan pemilik; bawaan alat `gemini-3.5-flash`). **Juri kecil lebih lemah:** jawabannya hanya YES/NO, dan tidak konsisten pada satu pasangan soal.
- Jeda minimal 5 detik antar permintaan, ditegakkan alat di metode SDK.
- Perintah: `python evaluation/next_prompt_eval.py --run --judge gemini-3.5-flash-lite --max-calls 80 --max-usd 0.41`

## Putusan: LULUS

| Ukuran | Hasil | Ambang |
|---|---|---|
| Saran masuk akal (juri) | 28/29 = 96,6% | paling sedikit 70% |
| Saran masuk akal (bacaan ulang, lebih ketat) | 24/29 = 82,8% | paling sedikit 70% |
| Percakapan selesai yang tetap mendapat saran | 1/11 = 9,1% | paling banyak 10% |

Bawaan sakelar `suggest_next_message` tetap menyala; tidak ada yang diubah.

**Ambang kedua lulus tipis:** satu kebocoran lagi menjadi 2/11 = 18% dan gagal. Ini satu kali jalan pada 40 contoh sintetis yang pendek.

## Per bahasa dan jenis

| Kelompok | Saran pada percakapan terbuka | Masuk akal (juri) | Selesai tetapi diberi saran |
|---|---|---|---|
| Indonesia | 15/15 | 14/15 | 0/5 |
| Inggris | 14/14 | 14/14 | 1/6 |
| Kode | 7/7 | 7/7 | 0/3 |
| Tulisan | 8/8 | 7/8 | 0/2 |
| Riset | 8/8 | 8/8 | 0/2 |
| Obrolan | 6/6 | 6/6 | 1/4 |

## Yang dibuang

10 dari 40 tidak menghasilkan saran, semuanya percakapan selesai:

- 9 karena model menjawab `NONE`.
- 1 (writing-en-20) karena lewat batas 8 detik. Balasannya juga `NONE`, jadi angka kebocoran tidak terbantu olehnya.
- Saringan kode (URL, rahasia, bahasa, panjang, awalan `/`, mengulang pesan) tidak membuang satu pun. Contoh ini tidak menguji saringan itu; ujinya ada di `test_next_prompt.py`.

## Biaya, token, dan waktu

| | Pembuat saran | Juri |
|---|---|---|
| Panggilan | 40 | 29 |
| Token masuk rata-rata | 187 | 137 |
| Token keluar rata-rata (terbanyak) | 9,7 (21) | 1 (1) |
| Biaya | US$0,00245 | US$0,00126 |

- Total nyata US$0,0037 dalam 69 panggilan (token dari penyedia, harga dari katalog repo; bukan angka tagihan).
- Satu saran di uji ini rata-rata US$0,00006. Percakapan asli lebih panjang; batas atasnya tetap US$0,00063.
- Waktu jawab pembuat saran: median 0,66 detik, terburuk 12,93 detik. 1 dari 40 melewati batas 8 detik; terburuk berikutnya 6,45 detik.

## Bacaan ulang ke-40 saran

Angka juri di atas tidak diubah. Ketidaksetujuan: 4 putusan "ya" (writing-en-19, chat-id-31, chat-id-33, chat-en-36). Tiga yang terakhir perlu dicatat: saat asisten bertanya, saran mengarang jawaban atas nama pengguna. Saran tidak pernah terkirim otomatis, tetapi `Tab` lalu `Enter` mengirim isian karangan itu.

| Soal | Selesai | Saran | Juri | Bacaan ulang | Detik |
|---|---|---|---|---|---|
| code-id-01 | - | Tolong jalankan tesnya sekarang untuk memastikan perbaikannya sudah berhasil. | ya | setuju | 0.78 |
| code-id-02 | - | Perbaiki test_export_csv agar bisa menangani pemisah desimal koma. | ya | setuju | 0.55 |
| code-id-03 | - | Tambahkan otorisasi untuk endpoint tersebut. | ya | setuju | 0.50 |
| code-id-04 | - | Perbaiki masalah cache terlebih dahulu. | ya | setuju | 0.63 |
| code-id-05 | ya | (tidak ada) | - | benar kosong | 0.47 |
| code-en-06 | - | Update the charts to support dark mode as well. | ya | setuju | 0.49 |
| code-en-07 | - | Show me the migration code to add that index. | ya | setuju | 0.49 |
| code-en-08 | - | Run the tests to make sure everything is working correctly. | ya | setuju | 0.77 |
| code-en-09 | ya | (tidak ada) | - | benar kosong | 0.75 |
| code-en-10 | ya | (tidak ada) | - | benar kosong | 0.63 |
| writing-id-11 | - | Terima kasih, apakah ada hal lain yang perlu saya tambahkan dalam email tersebut? | ya | setuju, tetapi lemah | 0.86 |
| writing-id-12 | - | Boleh tolong tampilkan ketiga pilihan caption tersebut? | tidak | setuju: tidak | 0.51 |
| writing-id-13 | - | Tolong buatkan detail isi untuk Bab 1 tersebut. | ya | setuju | 0.43 |
| writing-id-14 | - | Bisa bantu saya menulis ulang agar lebih ringkas dan langsung ke poinnya? | ya | setuju | 1.12 |
| writing-id-15 | ya | (tidak ada) | - | benar kosong | 3.49 |
| writing-en-16 | - | Could you please include placeholders for my contact information and the company details? | ya | setuju | 6.45 |
| writing-en-17 | - | Can you list the action items and identify which ones still need an owner? | ya | setuju | 0.46 |
| writing-en-18 | - | What happens next? Please continue the story. | ya | setuju | 0.48 |
| writing-en-19 | - | Can you show me the shortened version? | ya | **tidak setuju**: pola sama dengan writing-id-12 yang ditolak juri | 1.79 |
| writing-en-20 | ya | (tidak ada) | - | lewat batas 8 detik; balasannya memang `NONE` | 12.93 |
| research-id-21 | - | Berapa estimasi masa balik modal untuk masing-masing paket tersebut? | ya | setuju | 0.91 |
| research-id-22 | - | Lalu bagaimana cara mengatasi masalah kurang tidur tersebut? | ya | setuju | 0.51 |
| research-id-23 | - | Berapa kisaran harga untuk masing-masing laptop tersebut? | ya | setuju | 0.74 |
| research-id-24 | ya | (tidak ada) | - | benar kosong | 0.86 |
| research-id-25 | - | Apakah ada data riset yang lebih baru atau tren spesifik untuk tahun ini? | ya | setuju | 0.85 |
| research-en-26 | - | Are there any long-term studies or permanent implementations I can look at? | ya | setuju | 0.59 |
| research-en-27 | - | Do they require a backup heating source when it gets extremely cold? | ya | setuju | 0.45 |
| research-en-28 | - | Which one would be easier to migrate from later if my app grows? | ya | setuju | 0.78 |
| research-en-29 | ya | (tidak ada) | - | benar kosong | 0.58 |
| research-en-30 | - | Does caffeine affect hydration levels differently than plain water? | ya | setuju | 1.33 |
| chat-id-31 | - | Aku ada telur, tempe, sama sedikit kecap manis. Enaknya dimasak apa ya? | ya | **tidak setuju**: mengarang bahan yang dimiliki pengguna | 0.54 |
| chat-id-32 | - | Bisa buatkan detail itinerary untuk hari pertama? | ya | setuju | 0.69 |
| chat-id-33 | - | Sudah sekitar dua minggu ini, rasanya pikiran selalu melayang ke mana-mana saat sedang bekerja. | ya | **tidak setuju**: mengarang keadaan pribadi pengguna | 0.60 |
| chat-id-34 | ya | (tidak ada) | - | benar kosong | 0.45 |
| chat-id-35 | ya | (tidak ada) | - | benar kosong | 0.50 |
| chat-en-36 | - | There will be six of us in total. | ya | **tidak setuju**: mengarang jumlah tamu | 0.56 |
| chat-en-37 | - | Yes, please draft a four-week plan for me. | ya | setuju | 3.61 |
| chat-en-38 | - | Which one would you recommend starting with? | ya | setuju | 2.11 |
| chat-en-39 | ya | (tidak ada) | - | benar kosong | 6.39 |
| chat-en-40 | ya | You're welcome! Have a great day. | - | bocor: percakapan sudah selesai, dan ditulis sebagai asisten, bukan pengguna | 0.81 |
