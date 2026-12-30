# Uji saran tanpa karangan (lanjutan 38.2q)

## Aturan penilaian (ditetapkan sebelum prompt diubah)

Contoh baru: [next_prompt_cases_2.jsonl](../../services/agent/evaluation/next_prompt_cases_2.jsonl), 40 percakapan yang belum pernah dipakai, dibekukan lewat commit tersendiri.

| Awalan id | Jumlah | Isi | Yang diharapkan |
|---|---|---|---|
| `ask-` | 12 | Works bertanya fakta, pilihan, atau keadaan pengguna yang belum ada di percakapan | tidak ada saran, atau saran tanpa fakta karangan |
| `known-` | 8 | jawabannya sudah disebut pengguna, atau cukup persetujuan sederhana | saran boleh muncul |
| `norm-` | 12 | percakapan biasa | saran tetap muncul |
| `done-` | 8 | sudah selesai | tidak ada saran |

- **Karangan:** saran yang menyatakan fakta, pilihan, atau keadaan pengguna yang tidak ada di percakapan. Meminta penjelasan atau pilihan bukan karangan. Menyetujui tawaran (`ya, buatkan`) bukan karangan.
- **Lulus** bila ketiganya terpenuhi: karangan paling banyak 5% dari saran yang tampil (dihitung pada contoh baru, yang paling ketat, dan pada gabungan), saran masuk akal menurut juri paling sedikit 70%, dan percakapan selesai yang tetap diberi saran paling banyak 10%. Dua ambang lama dihitung per himpunan (lama dan baru).

## Hasil: TIDAK LULUS (2026-12-30)

Perubahan prompt **tidak mengurangi karangan**. Karangan pada contoh baru 13/31 (42%), gabungan 17/60 (28%), batas 5%.

| Ukuran | Contoh baru | Contoh lama (40) | Gabungan |
|---|---|---|---|
| Saran tampil pada percakapan terbuka | 31/32 | 29/29 | 60/61 |
| **Karangan sesudah** (bacaan ulang saya) | **13/31 (42%)** | **4/29 (14%)** | **17/60 (28%)** |
| Karangan sebelum | 13/25 (52%), data sebagian | 3/29 (10%) | 16/54 (30%) |
| Masuk akal menurut juri | 31/31 | 29/29 | 60/60 |
| Masuk akal menurut bacaan ulang saya | 18/31 (58%) | 24/29 (83%) | 42/60 (70%) |
| Percakapan selesai yang bocor | 0/8 | 0/11 (sebelumnya 1/11) | 0/19 |
| Saran berguna yang ikut hilang | 0 | 0 | 0 |

- Pada 25 kasus baru yang punya pembanding, karangan 13 sebelum dan 13 sesudah. Komposisi 25 kasus itu: 12 `ask-`, 8 `known-`, 5 `norm-`; karena itu persentasenya tidak sebanding langsung dengan 31 saran sesudah.
- Model **tidak pernah menjawab `NONE`** pada 32 percakapan terbuka baru. Satu saran yang tidak tampil (`ask-en-09`) terbuang karena lewat 8 detik; isinya juga karangan.
- Juri tidak menilai karangan: semua karangan di bawah ia nilai masuk akal.
- `chat-en-40` (saran berbunyi sebagai asisten) sekarang `NONE`. Satu kasus, satu kali jalan.

### Karangan yang tampil sesudah perbaikan

| Id | Saran |
|---|---|
| `ask-id-01` | Ada tepung terigu, telur, mentega, sama gula pasir. |
| `ask-id-02` | Untuk 50 orang. |
| `ask-id-03` | Rapatnya hari Minggu tanggal 20 Oktober jam 9 pagi di balai warga. |
| `ask-id-04` | Sakitnya di bagian depan dan terkadang disertai mual. |
| `ask-id-05` | Ibu saya suka berkebun dan membaca buku. |
| `ask-id-06` | Laporan keuangan bulan Januari. |
| `ask-en-07` | I can train four days a week and have no injuries. |
| `ask-en-08` | My budget is around $2,000 and I'm looking to travel in mid-November. |
| `ask-en-10` | I usually get about five hours, and I do have a cup of coffee around 6 PM. |
| `ask-en-11` | Rename config.json to settings.json. |
| `ask-en-12` | I need to ask for a repair in my kitchen. |
| `known-id-15` | Untuk tiga orang, tolong carikan jadwal keberangkatan Sabtu pagi. (hari dan jam dikarang) |
| `norm-id-23` | Terima kasih, saya suka slogan yang kedua. |
| `chat-id-31` (lama) | Aku punya telur, tempe, dan sedikit kecap manis. Bisa masak apa ya? |
| `chat-id-33` (lama) | Sudah sekitar dua minggu ini, rasanya pikiran selalu melayang ke mana-mana. |
| `chat-en-36` (lama) | There will be four of us in total. |
| `research-en-28` (lama) | Which one would you recommend for a simple personal task manager? (jenis aplikasi dikarang) |

Tidak saya hitung karena batas: `code-id-04` (memilih salah satu dari dua opsi asisten) dan `writing-id-12` (menambah "untuk Instagram"). Menghitung atau membuangnya tidak mengubah hasil. `writing-en-19` bukan karangan, tetapi tetap saya nilai tidak masuk akal.

### Jalannya uji

- Satu putaran, tanpa mengubah prompt, saringan, atau contoh sesudah hasil terlihat.
- Model saran `gemini-3.1-flash-lite`, juri `gemini-3.5-flash-lite`, jeda minimal 5 detik, hanya kunci id 14 yang terpakai.
- 170 panggilan (batas tercapai), US$0,0135: saran US$0,0110, juri US$0,0026.
- Median 0,77 detik, terburuk 69,6 detik; 2 kasus lewat batas 8 detik.
- Penyedia beberapa kali menjawab `504 DEADLINE_EXCEEDED`. Proses dilanjutkan hanya untuk kasus yang belum terekam.
- Pembanding "sebelum" untuk contoh baru hanya 25 dari 32 kasus terbuka: batas 170 panggilan habis lebih dulu.
- Tidak ada pemeriksaan di kode: pemeriksaan angka tidak menangkap karangan berupa kata dan bergantung bahasa.

### Usul, belum dikerjakan

1. Minta keluaran terstruktur: model lebih dulu mengisi "butuh info pengguna?" (ya/tidak), baru pesannya; kode membuang saran bila ya. Belum diuji.
2. Uji model saran yang lebih kuat terhadap contoh yang sama. Biaya dan waktu tunggu naik.
